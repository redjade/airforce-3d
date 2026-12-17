"""
Convert FlightGear FGMEMBERS/B-52F (AC3D + SGI .rgb) into a Three.js-ready
right-handed binary glTF 2.0 (.glb) asset at public/models/b52.glb.
"""

from __future__ import annotations

import io
import json
import math
import struct
import urllib.request
from pathlib import Path
from PIL import Image

AC_URL = "https://raw.githubusercontent.com/FGMEMBERS/B-52F/master/Models/B-52F-002-027e.ac"
TEX_URL = "https://raw.githubusercontent.com/FGMEMBERS/B-52F/master/Models/B-52F-02.rgb"

OUT_GLB = Path(__file__).resolve().parent.parent / "public" / "models" / "b52.glb"

# FlightGear B-52F-model.xml hinge pivots (AC3D -> Three.js right-handed coords)
# Transform: x = -z_ac, y = y_ac + 3.01, z = x_ac - 24.0
HINGE_PIVOTS_THREE = {
    "Rudder": (0.0, 2.50 + 3.01, 44.08 - 24.0),       # [0.0, 5.51, 20.08]
    "LTailPlane": (0.0, 1.06 + 3.01, 41.24 - 24.0),   # [0.0, 4.07, 17.24]
    "RTailPlane": (0.0, 1.06 + 3.01, 41.24 - 24.0),   # [0.0, 4.07, 17.24]
}


def ac_to_three(pt: tuple[float, float, float]) -> tuple[float, float, float]:
    x_ac, y_ac, z_ac = pt
    return (-z_ac, y_ac + 3.01, x_ac - 24.0)


def normalize(v: tuple[float, float, float]) -> tuple[float, float, float]:
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if l < 1e-12:
        return (0.0, 1.0, 0.0)
    return (v[0] / l, v[1] / l, v[2] / l)


def cross(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def sub(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def dot(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def parse_material_line(line: str) -> dict:
    # MATERIAL "ac3dmat0" rgb 0 0 0 amb 0 0 0 emis 0 0 0 spec 0.5 0.5 0.5 shi 10 trans 0
    tokens = line.split()
    name = tokens[1].strip('"')
    def read_vec(key: str, default=(0.5, 0.5, 0.5)):
        if key in tokens:
            idx = tokens.index(key)
            return (float(tokens[idx + 1]), float(tokens[idx + 2]), float(tokens[idx + 3]))
        return default
    def read_scalar(key: str, default=0.0):
        if key in tokens:
            return float(tokens[tokens.index(key) + 1])
        return default
    return {
        "name": name,
        "rgb": read_vec("rgb"),
        "emis": read_vec("emis", (0.0, 0.0, 0.0)),
        "spec": read_vec("spec", (0.5, 0.5, 0.5)),
        "shi": read_scalar("shi", 10.0),
        "trans": read_scalar("trans", 0.0),
    }


def parse_ac3d(text: str):
    lines = text.splitlines()
    materials = []
    idx = 0
    if not lines[0].startswith("AC3D"):
        raise ValueError("Not an AC3D file")
    idx = 1

    while idx < len(lines) and lines[idx].strip().startswith("MATERIAL"):
        materials.append(parse_material_line(lines[idx].strip()))
        idx += 1

    objects = []

    def parse_object(parent_loc: tuple[float, float, float]):
        nonlocal idx
        if idx >= len(lines):
            return
        header = lines[idx].strip()
        if not header.startswith("OBJECT "):
            raise ValueError(f"Expected OBJECT at line {idx}: {header}")
        obj_type = header.split()[1]
        idx += 1

        name = f"obj_{len(objects)}"
        loc = (0.0, 0.0, 0.0)
        texture = None
        crease = 45.0
        verts: list[tuple[float, float, float]] = []
        surfs: list[dict] = []
        kids = 0

        while idx < len(lines):
            raw = lines[idx]
            line = raw.strip()
            idx += 1
            if not line:
                continue
            if line.startswith("name "):
                name = line.split('"')[1]
            elif line.startswith("data "):
                data_len = int(line.split()[1])
                consumed = 0
                while idx < len(lines) and consumed < data_len:
                    consumed += len(lines[idx]) + 1
                    idx += 1
            elif line.startswith("loc "):
                parts = line.split()
                loc = (float(parts[1]), float(parts[2]), float(parts[3]))
            elif line.startswith("texture "):
                texture = line.split('"')[1]
            elif line.startswith("crease "):
                crease = float(line.split()[1])
            elif line.startswith("numvert "):
                nv = int(line.split()[1])
                for _ in range(nv):
                    vx, vy, vz = map(float, lines[idx].strip().split()[:3])
                    idx += 1
                    verts.append((vx, vy, vz))
            elif line.startswith("numsurf "):
                ns = int(line.split()[1])
                for _ in range(ns):
                    flag = 0x10
                    mat_idx = 0
                    refs: list[tuple[int, float, float]] = []
                    while idx < len(lines):
                        sline = lines[idx].strip()
                        idx += 1
                        if sline.startswith("SURF "):
                            flag = int(sline.split()[1], 16)
                        elif sline.startswith("mat "):
                            mat_idx = int(sline.split()[1])
                        elif sline.startswith("refs "):
                            nref = int(sline.split()[1])
                            for _ in range(nref):
                                rparts = lines[idx].strip().split()
                                idx += 1
                                refs.append((int(rparts[0]), float(rparts[1]), float(rparts[2])))
                            break
                    surfs.append({"flag": flag, "mat_idx": mat_idx, "refs": refs})
            elif line.startswith("kids "):
                kids = int(line.split()[1])
                break

        world_loc = (
            parent_loc[0] + loc[0],
            parent_loc[1] + loc[1],
            parent_loc[2] + loc[2],
        )

        if obj_type == "poly" and verts and surfs:
            world_verts = [
                ac_to_three((vx + world_loc[0], vy + world_loc[1], vz + world_loc[2]))
                for (vx, vy, vz) in verts
            ]
            objects.append({
                "name": name,
                "texture": texture,
                "crease": crease,
                "verts": world_verts,
                "surfs": surfs,
            })

        for _ in range(kids):
            parse_object(world_loc)

    while idx < len(lines):
        if lines[idx].strip().startswith("OBJECT "):
            parse_object((0.0, 0.0, 0.0))
        else:
            idx += 1

    return materials, objects


def build_mesh_geometry(obj: dict):
    verts = obj["verts"]
    pivot = HINGE_PIVOTS_THREE.get(obj["name"])
    if pivot:
        verts = [(v[0] - pivot[0], v[1] - pivot[1], v[2] - pivot[2]) for v in verts]

    cos_crease = math.cos(math.radians(min(70.0, max(20.0, obj["crease"]))))

    # Triangulate polygons (skip non-polygons: flag & 0x0F != 0)
    tris_by_group: dict[tuple[int, bool], list[dict]] = {}
    vert_to_tris: dict[int, list[dict]] = {i: [] for i in range(len(verts))}

    for surf in obj["surfs"]:
        flag = surf["flag"]
        if (flag & 0x0F) != 0:
            continue
        refs = surf["refs"]
        if len(refs) < 3:
            continue
        is_smooth = bool(flag & 0x10)
        is_two_sided = bool(flag & 0x20)
        mat_idx = surf["mat_idx"]

        r0 = refs[0]
        for k in range(1, len(refs) - 1):
            r1 = refs[k]
            r2 = refs[k + 1]
            p0, p1, p2 = verts[r0[0]], verts[r1[0]], verts[r2[0]]
            raw_cross = cross(sub(p1, p0), sub(p2, p0))
            area2 = math.sqrt(dot(raw_cross, raw_cross))
            if area2 < 1e-10:
                continue
            unit_n = (raw_cross[0] / area2, raw_cross[1] / area2, raw_cross[2] / area2)
            tri = {
                "r": (r0, r1, r2),
                "raw_n": raw_cross,
                "unit_n": unit_n,
                "is_smooth": is_smooth,
            }
            key = (mat_idx, is_two_sided)
            tris_by_group.setdefault(key, []).append(tri)
            for ri in (r0[0], r1[0], r2[0]):
                vert_to_tris[ri].append(tri)

    primitives = []
    for (mat_idx, is_two_sided), tris in tris_by_group.items():
        positions: list[float] = []
        normals: list[float] = []
        uvs: list[float] = []
        indices: list[int] = []
        dedupe: dict[tuple, int] = {}

        for tri in tris:
            n0 = tri["unit_n"]
            for (vi, u_ac, v_ac) in tri["r"]:
                if tri["is_smooth"]:
                    sx, sy, sz = tri["raw_n"]
                    for nb in vert_to_tris[vi]:
                        if nb is tri or not nb["is_smooth"]:
                            continue
                        if dot(n0, nb["unit_n"]) >= cos_crease:
                            sx += nb["raw_n"][0]
                            sy += nb["raw_n"][1]
                            sz += nb["raw_n"][2]
                    nv = normalize((sx, sy, sz))
                else:
                    nv = n0

                # AC3D v=0 is image bottom; glTF v=0 is image top
                v_gltf = 1.0 - v_ac
                key = (
                    vi,
                    round(nv[0], 4),
                    round(nv[1], 4),
                    round(nv[2], 4),
                    round(u_ac, 5),
                    round(v_gltf, 5),
                )
                out_i = dedupe.get(key)
                if out_i is None:
                    out_i = len(positions) // 3
                    dedupe[key] = out_i
                    p = verts[vi]
                    positions.extend((p[0], p[1], p[2]))
                    normals.extend(nv)
                    uvs.extend((u_ac, v_gltf))
                indices.append(out_i)

        if indices:
            primitives.append({
                "mat_idx": mat_idx,
                "two_sided": is_two_sided,
                "positions": positions,
                "normals": normals,
                "uvs": uvs,
                "indices": indices,
            })

    return pivot, primitives


def main():
    print(f"Downloading AC3D geometry from {AC_URL} ...")
    ac_text = urllib.request.urlopen(AC_URL).read().decode("latin1")
    materials_ac, objects_ac = parse_ac3d(ac_text)
    print(f"Parsed {len(materials_ac)} AC3D materials, {len(objects_ac)} poly objects.")

    print(f"Downloading livery texture from {TEX_URL} ...")
    tex_raw = urllib.request.urlopen(TEX_URL).read()
    img = Image.open(io.BytesIO(tex_raw)).resize((1024, 1024), Image.Resampling.LANCZOS)
    alpha_min, _ = img.getchannel("A").getextrema() if "A" in img.getbands() else (255, 255)
    tex_buf = io.BytesIO()
    if alpha_min < 250:
        img.convert("RGBA").save(tex_buf, format="PNG", optimize=True)
        tex_mime = "image/png"
    else:
        img.convert("RGB").save(tex_buf, format="JPEG", quality=88, optimize=True)
        tex_mime = "image/jpeg"
    tex_bytes = tex_buf.getvalue()
    print(f"Converted livery texture ({tex_mime}, {len(tex_bytes)/1024:.1f} KB, alpha_min={alpha_min}).")

    bin_blob = bytearray()
    buffer_views = []
    accessors = []

    def add_buffer_view(data: bytes, target: int | None = None) -> int:
        while len(bin_blob) % 4 != 0:
            bin_blob.append(0)
        offset = len(bin_blob)
        bin_blob.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def add_accessor(bv_idx: int, comp_type: int, count: int, acc_type: str, vmin=None, vmax=None) -> int:
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if vmin is not None and vmax is not None:
            acc["min"] = vmin
            acc["max"] = vmax
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # Image 0: livery texture
    tex_bv = add_buffer_view(tex_bytes)
    images = [{"bufferView": tex_bv, "mimeType": tex_mime, "name": "B52F_Livery"}]
    samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    textures = [{"sampler": 0, "source": 0}]

    # Material cache
    gltf_materials = []
    mat_cache: dict[tuple, int] = {}

    def get_gltf_material(obj_name: str, has_tex: bool, ac_mat_idx: int, two_sided: bool) -> int:
        m = materials_ac[ac_mat_idx] if ac_mat_idx < len(materials_ac) else materials_ac[0]
        lname = obj_name.lower()

        if obj_name == "Glass":
            kind = "glass"
        elif "tyre" in lname:
            kind = "tyre"
        elif "strut" in lname or "hub" in lname:
            kind = "gear_metal"
        elif "liner" in lname:
            kind = "intake_liner"
        elif has_tex:
            kind = "textured_skin"
        else:
            kind = f"ac_{ac_mat_idx}"

        key = (kind, two_sided)
        if key in mat_cache:
            return mat_cache[key]

        if kind == "glass":
            mat_def = {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.34],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            }
        elif kind == "tyre":
            mat_def = {
                "name": "RubberTyre",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.09, 0.10, 0.11, 1.0],
                    "metallicFactor": 0.05,
                    "roughnessFactor": 0.88,
                },
                "doubleSided": two_sided,
            }
        elif kind == "gear_metal":
            mat_def = {
                "name": "GearMetal",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.72, 0.76, 0.80, 1.0],
                    "metallicFactor": 0.82,
                    "roughnessFactor": 0.25,
                },
                "doubleSided": two_sided,
            }
        elif kind == "intake_liner":
            mat_def = {
                "name": "IntakeLiner",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.14, 0.16, 0.18, 1.0],
                    "metallicFactor": 0.65,
                    "roughnessFactor": 0.42,
                },
                "doubleSided": two_sided,
            }
        elif kind == "textured_skin":
            mat_def = {
                "name": "B52LiverySkin",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.34,
                    "roughnessFactor": 0.46,
                },
                "doubleSided": two_sided or ("door" in lname or "flap" in lname or "spoiler" in lname or "well" in lname),
            }
        else:
            r, g, b = m["rgb"]
            alpha = max(0.05, 1.0 - m["trans"])
            mat_def = {
                "name": m["name"] or kind,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [r, g, b, alpha],
                    "metallicFactor": 0.28,
                    "roughnessFactor": 0.55,
                },
                "doubleSided": two_sided or alpha < 0.99,
            }
            if alpha < 0.99:
                mat_def["alphaMode"] = "BLEND"

        mid = len(gltf_materials)
        gltf_materials.append(mat_def)
        mat_cache[key] = mid
        return mid

    meshes = []
    nodes = []
    child_indices = []
    total_tris = 0

    for obj in objects_ac:
        name = obj["name"]
        if name == "parachute":
            continue

        pivot, prims = build_mesh_geometry(obj)
        if not prims:
            continue

        has_tex = bool(obj["texture"] and "rgb" in obj["texture"].lower())
        gltf_prims = []

        for pr in prims:
            pos = pr["positions"]
            nrm = pr["normals"]
            uv = pr["uvs"]
            ind = pr["indices"]
            vcount = len(pos) // 3
            total_tris += len(ind) // 3

            xs = pos[0::3]
            ys = pos[1::3]
            zs = pos[2::3]
            vmin = [min(xs), min(ys), min(zs)]
            vmax = [max(xs), max(ys), max(zs)]

            pos_bytes = struct.pack(f"<{len(pos)}f", *pos)
            nrm_bytes = struct.pack(f"<{len(nrm)}f", *nrm)
            uv_bytes = struct.pack(f"<{len(uv)}f", *uv)

            if vcount <= 65535:
                ind_bytes = struct.pack(f"<{len(ind)}H", *ind)
                ind_comp = 5123  # UNSIGNED_SHORT
            else:
                ind_bytes = struct.pack(f"<{len(ind)}I", *ind)
                ind_comp = 5125  # UNSIGNED_INT

            pos_acc = add_accessor(add_buffer_view(pos_bytes, 34962), 5126, vcount, "VEC3", vmin, vmax)
            nrm_acc = add_accessor(add_buffer_view(nrm_bytes, 34962), 5126, vcount, "VEC3")
            uv_acc = add_accessor(add_buffer_view(uv_bytes, 34962), 5126, vcount, "VEC2")
            ind_acc = add_accessor(add_buffer_view(ind_bytes, 34963), ind_comp, len(ind), "SCALAR")

            mat_id = get_gltf_material(name, has_tex, pr["mat_idx"], pr["two_sided"])
            gltf_prims.append({
                "attributes": {
                    "POSITION": pos_acc,
                    "NORMAL": nrm_acc,
                    "TEXCOORD_0": uv_acc,
                },
                "indices": ind_acc,
                "material": mat_id,
            })

        mesh_idx = len(meshes)
        meshes.append({"name": name, "primitives": gltf_prims})

        node_def: dict = {"name": name, "mesh": mesh_idx}
        if pivot:
            node_def["translation"] = list(pivot)
        node_idx = len(nodes)
        nodes.append(node_def)
        child_indices.append(node_idx)

    root_idx = len(nodes)
    nodes.append({"name": "B52_Root", "children": child_indices})

    while len(bin_blob) % 4 != 0:
        bin_blob.append(0)

    gltf_json = {
        "asset": {
            "version": "2.0",
            "generator": "airforce-3d build_b52_glb.py (source: FGMEMBERS/B-52F GPL-2.0)",
        },
        "scene": 0,
        "scenes": [{"name": "B52Scene", "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": gltf_materials,
        "textures": textures,
        "images": images,
        "samplers": samplers,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)

    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_GLB, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)

    print(
        f"Wrote {OUT_GLB} ({OUT_GLB.stat().st_size / 1024:.1f} KB, "
        f"{len(meshes)} meshes, {total_tris} triangles)."
    )


if __name__ == "__main__":
    main()
