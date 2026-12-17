"""
Convert FlightGear FGMEMBERS AC3D models (.ac + .png/.rgb) into optimized
Three.js-ready right-handed binary glTF 2.0 (.glb) assets:
  - public/models/c130.glb  (FGMEMBERS/C130, GPL-2.0)
  - public/models/sr71.glb  (FGMEMBERS/Lockheed-SR71, GPL-2.0)
  - public/models/ju88.glb  (FGMEMBERS/Ju-88, GPL-2.0)
  - public/models/f80.glb   (FGMEMBERS/F80C, GPL-2.0)
  - public/models/b25.glb   (FGMEMBERS/B-25, GPL-2.0)
  - public/models/b17.glb   (FGMEMBERS/B-17, GPL-2.0)

Run with:
  uv run --python 3.13 --with pillow python scripts/build_aircraft_glbs.py [--only b25 b17]
"""

from __future__ import annotations

import argparse
import io
import json
import math
import struct
import urllib.request
from pathlib import Path
from typing import Callable
from PIL import Image

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "models"


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "airforce-3d-glb-builder/1.0"})
    return urllib.request.urlopen(req, timeout=60).read()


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
    tokens = line.split()
    name = tokens[1].strip('"') if len(tokens) > 1 else "mat"

    def read_vec(key: str, default=(0.5, 0.5, 0.5)):
        if key in tokens:
            i = tokens.index(key)
            return (float(tokens[i + 1]), float(tokens[i + 2]), float(tokens[i + 3]))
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


def parse_ac3d(
    text: str,
    transform_fn: Callable[[tuple[float, float, float]], tuple[float, float, float]],
    per_obj_transform: Callable[[str, list[tuple[float, float, float]]], list[tuple[float, float, float]]] | None = None,
) -> tuple[list[dict], list[dict]]:
    lines = text.splitlines()
    if not lines or not lines[0].startswith("AC3D"):
        raise ValueError("Not an AC3D file")

    materials: list[dict] = []
    idx = 1
    while idx < len(lines) and lines[idx].strip().startswith("MATERIAL"):
        materials.append(parse_material_line(lines[idx].strip()))
        idx += 1

    objects: list[dict] = []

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
        texture: str | None = None
        texrep = (1.0, 1.0)
        texoff = (0.0, 0.0)
        crease = 45.0
        verts: list[tuple[float, float, float]] = []
        surfs: list[dict] = []
        kids = 0

        while idx < len(lines):
            line = lines[idx].strip()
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
            elif line.startswith("texrep "):
                parts = line.split()
                texrep = (float(parts[1]), float(parts[2]))
            elif line.startswith("texoff "):
                parts = line.split()
                texoff = (float(parts[1]), float(parts[2]))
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
                                u = float(rparts[1]) * texrep[0] + texoff[0]
                                v = float(rparts[2]) * texrep[1] + texoff[1]
                                refs.append((int(rparts[0]), u, v))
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
            three_verts = [
                transform_fn((vx + world_loc[0], vy + world_loc[1], vz + world_loc[2]))
                for (vx, vy, vz) in verts
            ]
            if per_obj_transform is not None:
                three_verts = per_obj_transform(name, three_verts)
            objects.append({
                "name": name,
                "texture": texture,
                "crease": crease,
                "verts": three_verts,
                "surfs": surfs,
                "materials_ac": materials,
            })

        for _ in range(kids):
            parse_object(world_loc)

    while idx < len(lines):
        if lines[idx].strip().startswith("OBJECT "):
            parse_object((0.0, 0.0, 0.0))
        else:
            idx += 1

    return materials, objects


def compute_object_primitives(obj: dict) -> list[dict]:
    verts = obj["verts"]
    cos_crease = math.cos(math.radians(min(70.0, max(20.0, obj["crease"]))))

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
            ac_mats = obj["materials_ac"]
            ac_mat = ac_mats[mat_idx] if mat_idx < len(ac_mats) else ac_mats[0]
            primitives.append({
                "ac_mat": ac_mat,
                "mat_idx": mat_idx,
                "two_sided": is_two_sided,
                "positions": positions,
                "normals": normals,
                "uvs": uvs,
                "indices": indices,
                "obj_name": obj["name"],
                "tex_name": obj["texture"],
            })
    return primitives


class GlbBuilder:
    def __init__(self, generator: str, scene_name: str, root_name: str):
        self.generator = generator
        self.scene_name = scene_name
        self.root_name = root_name
        self.bin_blob = bytearray()
        self.buffer_views: list[dict] = []
        self.accessors: list[dict] = []
        self.images: list[dict] = []
        self.textures: list[dict] = []
        self.samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
        self.materials: list[dict] = []
        self.mat_cache: dict[tuple, int] = {}
        self.meshes: list[dict] = []
        self.nodes: list[dict] = []
        self.root_children: list[int] = []
        self.tex_index_by_key: dict[str, int] = {}
        self.total_tris = 0

    def add_buffer_view(self, data: bytes, target: int | None = None) -> int:
        while len(self.bin_blob) % 4 != 0:
            self.bin_blob.append(0)
        offset = len(self.bin_blob)
        self.bin_blob.extend(data)
        bv: dict = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(self.buffer_views)
        self.buffer_views.append(bv)
        return idx

    def add_accessor(
        self, bv_idx: int, comp_type: int, count: int, acc_type: str, vmin=None, vmax=None
    ) -> int:
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if vmin is not None and vmax is not None:
            acc["min"] = vmin
            acc["max"] = vmax
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx

    def add_image_texture(self, key_lower: str, url: str, max_dim: int, label: str) -> int:
        raw = fetch_bytes(url)
        img = Image.open(io.BytesIO(raw))
        if max(img.size) > max_dim:
            img = img.resize((max_dim, max_dim), Image.Resampling.LANCZOS)
        elif img.width != img.height and max(img.size) <= max_dim:
            pass
        alpha_min, _ = img.getchannel("A").getextrema() if "A" in img.getbands() else (255, 255)
        buf = io.BytesIO()
        if alpha_min < 250:
            img.convert("RGBA").save(buf, format="PNG", optimize=True)
            mime = "image/png"
        else:
            img.convert("RGB").save(buf, format="JPEG", quality=88, optimize=True)
            mime = "image/jpeg"
        img_bytes = buf.getvalue()
        bv = self.add_buffer_view(img_bytes)
        img_idx = len(self.images)
        self.images.append({"bufferView": bv, "mimeType": mime, "name": label})
        tex_idx = len(self.textures)
        self.textures.append({"sampler": 0, "source": img_idx})
        self.tex_index_by_key[key_lower] = tex_idx
        print(f"    Texture {label} ({img.size[0]}x{img.size[1]}, {mime}, {len(img_bytes)/1024:.1f} KB)")
        return tex_idx

    def register_material(self, cache_key: tuple, mat_def: dict) -> int:
        if cache_key in self.mat_cache:
            return self.mat_cache[cache_key]
        mid = len(self.materials)
        self.materials.append(mat_def)
        self.mat_cache[cache_key] = mid
        return mid

    def build_mesh_from_buckets(
        self,
        mesh_name: str,
        buckets: dict[int, dict],
        pivot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> int:
        px, py, pz = pivot
        gltf_prims = []
        for mat_id, data in buckets.items():
            pos = data["positions"]
            nrm = data["normals"]
            uv = data["uvs"]
            ind = data["indices"]
            if not ind:
                continue

            if px != 0.0 or py != 0.0 or pz != 0.0:
                shifted = [0.0] * len(pos)
                for i in range(0, len(pos), 3):
                    shifted[i] = pos[i] - px
                    shifted[i + 1] = pos[i + 1] - py
                    shifted[i + 2] = pos[i + 2] - pz
                pos = shifted

            vcount = len(pos) // 3
            self.total_tris += len(ind) // 3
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
                ind_comp = 5123
            else:
                ind_bytes = struct.pack(f"<{len(ind)}I", *ind)
                ind_comp = 5125

            pos_acc = self.add_accessor(self.add_buffer_view(pos_bytes, 34962), 5126, vcount, "VEC3", vmin, vmax)
            nrm_acc = self.add_accessor(self.add_buffer_view(nrm_bytes, 34962), 5126, vcount, "VEC3")
            uv_acc = self.add_accessor(self.add_buffer_view(uv_bytes, 34962), 5126, vcount, "VEC2")
            ind_acc = self.add_accessor(self.add_buffer_view(ind_bytes, 34963), ind_comp, len(ind), "SCALAR")

            gltf_prims.append({
                "attributes": {"POSITION": pos_acc, "NORMAL": nrm_acc, "TEXCOORD_0": uv_acc},
                "indices": ind_acc,
                "material": mat_id,
            })

        mesh_idx = len(self.meshes)
        self.meshes.append({"name": mesh_name, "primitives": gltf_prims})
        return mesh_idx

    def add_node(self, node_name: str, mesh_idx: int, translation: tuple[float, float, float] | None = None) -> int:
        node_def: dict = {"name": node_name, "mesh": mesh_idx}
        if translation and any(abs(v) > 1e-6 for v in translation):
            node_def["translation"] = [translation[0], translation[1], translation[2]]
        nidx = len(self.nodes)
        self.nodes.append(node_def)
        self.root_children.append(nidx)
        return nidx

    def write(self, out_path: Path) -> None:
        root_idx = len(self.nodes)
        self.nodes.append({"name": self.root_name, "children": self.root_children})
        while len(self.bin_blob) % 4 != 0:
            self.bin_blob.append(0)

        gltf_json = {
            "asset": {"version": "2.0", "generator": self.generator},
            "scene": 0,
            "scenes": [{"name": self.scene_name, "nodes": [root_idx]}],
            "nodes": self.nodes,
            "meshes": self.meshes,
            "materials": self.materials,
            "textures": self.textures,
            "images": self.images,
            "samplers": self.samplers,
            "accessors": self.accessors,
            "bufferViews": self.buffer_views,
            "buffers": [{"byteLength": len(self.bin_blob)}],
        }

        json_bytes = json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4 != 0:
            json_bytes += b" "

        total_len = 12 + 8 + len(json_bytes) + 8 + len(self.bin_blob)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total_len))
            f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
            f.write(json_bytes)
            f.write(struct.pack("<II", len(self.bin_blob), 0x004E4942))
            f.write(self.bin_blob)

        total_prims = sum(len(m["primitives"]) for m in self.meshes)
        print(
            f"  Wrote {out_path.name}: {out_path.stat().st_size / 1024:.1f} KB | "
            f"{len(self.nodes)-1} nodes, {len(self.meshes)} meshes, "
            f"{total_prims} draw-calls(prims), {self.total_tris} tris"
        )


def append_prim_to_buckets(buckets: dict[int, dict], mat_id: int, pr: dict) -> None:
    b = buckets.setdefault(
        mat_id,
        {"positions": [], "normals": [], "uvs": [], "indices": []},
    )
    v_offset = len(b["positions"]) // 3
    b["positions"].extend(pr["positions"])
    b["normals"].extend(pr["normals"])
    b["uvs"].extend(pr["uvs"])
    b["indices"].extend(i + v_offset for i in pr["indices"])


def assemble_grouped_nodes(
    builder: GlbBuilder,
    objects: list[dict],
    skip_names: set[str],
    group_defs: list[tuple[str, set[str], tuple[float, float, float]]],
    material_resolver: Callable[[GlbBuilder, dict], int],
    static_node_name: str = "StaticAirframe",
) -> None:
    # Map each object name -> (group_name, pivot)
    obj_to_group: dict[str, tuple[str, tuple[float, float, float]]] = {}
    for gname, names, pivot in group_defs:
        for nm in names:
            obj_to_group[nm] = (gname, pivot)

    grouped_buckets: dict[str, tuple[tuple[float, float, float], dict[int, dict]]] = {
        gname: (pivot, {}) for gname, _, pivot in group_defs
    }
    static_buckets: dict[int, dict] = {}

    for obj in objects:
        nm = obj["name"]
        if nm in skip_names:
            continue
        prims = compute_object_primitives(obj)
        if not prims:
            continue

        if nm in obj_to_group:
            gname, _ = obj_to_group[nm]
            target_buckets = grouped_buckets[gname][1]
        else:
            target_buckets = static_buckets

        for pr in prims:
            mat_id = material_resolver(builder, pr)
            append_prim_to_buckets(target_buckets, mat_id, pr)

    if static_buckets:
        midx = builder.build_mesh_from_buckets(static_node_name, static_buckets, (0.0, 0.0, 0.0))
        builder.add_node(static_node_name, midx, None)

    for gname, _, _ in group_defs:
        pivot, buckets = grouped_buckets[gname]
        if buckets:
            midx = builder.build_mesh_from_buckets(gname, buckets, pivot)
            builder.add_node(gname, midx, pivot)


# ---------------------------------------------------------------------------
# 1. C-130H Hercules
# ---------------------------------------------------------------------------
def build_c130():
    print("\n[1/4] Building c130.glb (FGMEMBERS/C130)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/C130/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/C130 GPL-2.0)", "C130Scene", "C130_Root")
    b.add_image_texture("texture.png", f"{base}/texture.png", 1024, "C130_Exterior")
    b.add_image_texture("interior.png", f"{base}/Interior/interior.png", 512, "C130_Interior")
    b.add_image_texture("propeller.png", f"{base}/Propellers/propeller.png", 512, "C130_Propeller")

    def xform(pt):
        return (-pt[2], pt[1] + 5.96, pt[0])

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/c130.ac").decode("latin1"), xform)
    _, int_objs = parse_ac3d(fetch_bytes(f"{base}/Interior/interior.ac").decode("latin1"), xform)

    glass_names = {"vitres", "intvitres", "hublotBD", "hublotBG", "inthublotBD", "inthublotBG"}
    double_names = {
        "baieB", "baieH", "intbaieB", "intbaieH",
        "porteA", "porteA1", "porteA2", "porteBD", "porteBG",
        "porteroueD1", "porteroueD2", "porteroueG1", "porteroueG2",
        "intporteA", "intporteBD", "intporteBG", "interieur",
        "cables", "trous",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"] or (nm in double_names) or nm.startswith("int")
        if nm in glass_names:
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if tex_l == "interior.png":
            tid = builder.tex_index_by_key["interior.png"]
            return builder.register_material(("interior", dbl), {
                "name": "C130Interior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.78,
                },
                "doubleSided": True,
            })
        if tex_l == "propeller.png":
            tid = builder.tex_index_by_key["propeller.png"]
            return builder.register_material(("propeller", dbl), {
                "name": "C130Propeller",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.35,
                    "roughnessFactor": 0.42,
                },
                "doubleSided": dbl,
            })
        if tex_l == "texture.png":
            tid = builder.tex_index_by_key["texture.png"]
            return builder.register_material(("ext_tex", dbl), {
                "name": "C130Exterior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.28,
                    "roughnessFactor": 0.54,
                },
                "doubleSided": dbl,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.25,
                "roughnessFactor": 0.6,
            },
            "doubleSided": dbl,
        })

    group_defs = [
        ("CargoRampLower", {"baieB", "intbaieB"}, (0.0, 0.727, 2.469)),
        ("CargoRampUpper", {"baieH", "intbaieH"}, (0.0, 3.826, 9.007)),
        ("Rudder", {"direction"}, (0.0, 5.20, 11.81)),
        ("Elevator", {"profondeur"}, (0.0, 4.994, 11.913)),
        ("AileronL", {"aileronG"}, (-16.94, 5.02, -0.075)),
        ("AileronR", {"aileronD"}, (16.94, 5.02, -0.075)),
        ("GearGroup", {
            "roue1D", "roue1G", "roue2D", "roue2G", "roueAD", "roueAG",
            "tempAB", "tempAH", "tempD", "tempG", "tempHD", "tempHG",
            "articule01", "articule02", "rotationH",
        }, (0.0, 0.0, 0.0)),
        ("GearDoors", {
            "porteA1", "porteA2", "porteroueD1", "porteroueD2", "porteroueG1", "porteroueG2",
        }, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs + int_objs,
        skip_names=set(),
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )

    # Single shared PropellerMesh instanced at 4 wing stations
    _, prop_objs = parse_ac3d(
        fetch_bytes(f"{base}/Propellers/propeller.ac").decode("latin1"),
        lambda pt: (-pt[2], pt[1], pt[0]),
    )
    prop_buckets: dict[int, dict] = {}
    for po in prop_objs:
        if po["name"] not in {"bol", "pal1", "pal2", "pal3", "pal4"}:
            continue
        for pr in compute_object_primitives(po):
            mid = resolve_mat(b, pr)
            append_prim_to_buckets(prop_buckets, mid, pr)

    prop_mesh_idx = b.build_mesh_from_buckets("PropellerMesh", prop_buckets, (0.0, 0.0, 0.0))
    prop_positions = [
        ("Prop1", (-9.821, 4.531, -5.348)),
        ("Prop2", (-4.926, 4.531, -5.348)),
        ("Prop3", (4.926, 4.531, -5.348)),
        ("Prop4", (9.821, 4.531, -5.348)),
    ]
    for pname, pos in prop_positions:
        b.add_node(pname, prop_mesh_idx, pos)

    b.write(OUT_DIR / "c130.glb")


# ---------------------------------------------------------------------------
# 2. Lockheed SR-71A Blackbird
# ---------------------------------------------------------------------------
def build_sr71():
    print("\n[2/4] Building sr71.glb (FGMEMBERS/Lockheed-SR71)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/Lockheed-SR71/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/Lockheed-SR71 GPL-2.0)", "SR71Scene", "SR71_Root")
    b.add_image_texture("texture.png", f"{base}/texture.png", 1024, "SR71_Exterior")
    b.add_image_texture("colors.png", f"{base}/Interior/colors.png", 512, "SR71_Interior")

    def xform(pt):
        return (-pt[2], pt[1] + 3.03, pt[0])

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/sr71.ac").decode("latin1"), xform)
    _, int_objs = parse_ac3d(fetch_bytes(f"{base}/Interior/interior.ac").decode("latin1"), xform)

    glass_names = {"vitres", "intvitres", "vitre0", "intvitre0"}
    double_names = {
        "porteAD", "porteAG", "porteAR", "porteD1", "porteD2", "porteG1", "porteG2",
        "porteparaD", "porteparaG", "trous", "interieur",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"] or (nm in double_names) or nm.startswith("int")
        if nm in glass_names:
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if tex_l == "colors.png":
            tid = builder.tex_index_by_key["colors.png"]
            return builder.register_material(("interior_colors", dbl), {
                "name": "SR71Interior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.25,
                    "roughnessFactor": 0.65,
                },
                "doubleSided": True,
            })
        if tex_l == "texture.png":
            tid = builder.tex_index_by_key["texture.png"]
            return builder.register_material(("sr71_tex", dbl), {
                "name": "SR71Titanium",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.42,
                    "roughnessFactor": 0.46,
                },
                "doubleSided": dbl,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.35,
                "roughnessFactor": 0.55,
            },
            "doubleSided": dbl,
        })

    group_defs = [
        ("CanopyFront", {"cockpit", "intcockpit"}, (0.0, 3.199, -9.616)),
        ("CanopyFrontGlass", {"vitre0", "intvitre0"}, (0.0, 3.199, -9.616)),
        ("CanopyRear", {"cockpit2", "intcockpit2"}, (0.0, 3.27, -8.19)),
        ("Glass", {"vitres", "intvitres"}, (0.0, 0.0, 0.0)),
        ("ShockCones", {"Cone"}, (0.0, 0.0, 0.0)),
        ("RudderL", {"directionG"}, (-3.72, 4.80, 12.14)),
        ("RudderR", {"directionD"}, (3.72, 4.80, 12.14)),
        ("ElevonL", {"aileronG", "profondeurG"}, (-4.50, 2.30, 13.20)),
        ("ElevonR", {"aileronD", "profondeurD"}, (4.50, 2.30, 13.20)),
        ("GearGroup", {
            "roueA", "roueD", "roueG",
            "axeA", "axeD", "axeG",
            "verrinA", "verrinD", "verrinG",
            "barrebasA", "barrebasD", "barrebasG",
            "barrehautA", "barrehautD", "barrehautG",
            "accrocheD", "accrocheG",
        }, (0.0, 0.0, 0.0)),
        ("GearDoors", {"porteAD", "porteAG", "porteAR", "porteD1", "porteD2", "porteG1", "porteG2"}, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs + int_objs,
        skip_names={"parachute"},
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "sr71.glb")


# ---------------------------------------------------------------------------
# 3. Junkers Ju 88A-4
# ---------------------------------------------------------------------------
def build_ju88():
    print("\n[3/4] Building ju88.glb (FGMEMBERS/Ju-88)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/Ju-88/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/Ju-88 GPL-2.0)", "Ju88Scene", "Ju88_Root")
    b.add_image_texture("ju88-1.png", f"{base}/ju88-1.png", 1024, "Ju88_Livery")

    def xform(pt):
        return (-pt[2], pt[1] + 2.72, pt[0] - 6.8)

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/ju88a4.ac").decode("latin1"), xform)

    gear_doors = {
        "l_geardoor.L", "l_geardoor.L.001", "r_geardoor.L", "r_geardoor.L.001",
        "rl_geardoor.L", "rl_geardoor.L.001", "rr_geardoor.L", "rr_geardoor.L.001",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"] or (nm in gear_doors)
        if nm == "fuselage.002_0":
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if nm == "fuselage.003" or tex_l == "interiour-ao.png":
            return builder.register_material(("rlm66_interior",), {
                "name": "Ju88InteriorRLM66",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.24, 0.27, 0.29, 1.0],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.85,
                },
                "doubleSided": True,
            })
        if nm in {"wheel.L", "wheel.R", "tailwheel"}:
            return builder.register_material(("rubber_tyre",), {
                "name": "RubberTyre",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.10, 0.11, 0.12, 1.0],
                    "metallicFactor": 0.05,
                    "roughnessFactor": 0.88,
                },
                "doubleSided": False,
            })
        if nm in {"Prop.L", "Prop.R"}:
            return builder.register_material(("rlm70_prop",), {
                "name": "Ju88PropRLM70",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.11, 0.15, 0.12, 1.0],
                    "metallicFactor": 0.18,
                    "roughnessFactor": 0.42,
                },
                "doubleSided": False,
            })
        if tex_l == "ju88-1.png":
            tid = builder.tex_index_by_key["ju88-1.png"]
            is_canopy = nm in {"cabin", "nose"}
            return builder.register_material(("ju88_tex", is_canopy, dbl), {
                "name": "Ju88Canopy" if is_canopy else "Ju88Camo",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.25 if is_canopy else 0.18,
                    "roughnessFactor": 0.25 if is_canopy else 0.62,
                },
                "doubleSided": dbl,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.25,
                "roughnessFactor": 0.58,
            },
            "doubleSided": dbl,
        })

    # Note: in ju88a4.ac, flap.L.001 is on +Z_ac (left wing) and aileron.L is on -Z_ac (right wing).
    group_defs = [
        ("PropL", {"Prop.L", "prophub"}, (-2.77, 2.53, -6.13)),
        ("PropR", {"Prop.R", "prophub.001"}, (2.77, 2.53, -6.13)),
        ("Rudder", {"rudder"}, (0.0, 3.48, 6.06)),
        ("Elevator", {"horstab.L.001", "horstab.L.002"}, (0.0, 3.15, 5.49)),
        ("AileronL", {"flap.L.001"}, (-7.44, 3.22, -1.35)),
        ("AileronR", {"aileron.L"}, (7.44, 3.22, -1.35)),
        ("GearGroup", {
            "wheel.L", "wheel.R", "gearstrut.L", "gearstrut.R",
            "gearstrut1.L", "gearstrut1.R", "gearstrut2.L", "tailwheel", "Cube",
        }, (0.0, 0.0, 0.0)),
        ("GearDoors", gear_doors, (0.0, 0.0, 0.0)),
        ("Glass", {"fuselage.002_0"}, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs,
        skip_names={"cabin.001", "nose.001"},
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "ju88.glb")


# ---------------------------------------------------------------------------
# 4. Lockheed F-80C Shooting Star
# ---------------------------------------------------------------------------
def build_f80():
    print("\n[4/4] Building f80.glb (FGMEMBERS/F80C)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/F80C/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/F80C GPL-2.0)", "F80Scene", "F80_Root")
    b.add_image_texture("p80fuse.rgb", f"{base}/P80fuse.rgb", 1024, "F80_Fuselage")
    b.add_image_texture("p80wlt.rgb", f"{base}/P80WLT.rgb", 512, "F80_WingL")
    b.add_image_texture("p80wrt.rgb", f"{base}/p80WRT.rgb", 512, "F80_WingR")
    b.add_image_texture("p80tank.rgb", f"{base}/p80tank.rgb", 512, "F80_TipTanks")

    def xform(pt):
        return (-pt[2], pt[1] + 1.71, pt[0] - 0.72)

    def fix_nose_gear(obj_name: str, verts: list[tuple[float, float, float]]):
        # Nose gear is un-compressed in AC3D (-1.85m vs main gear -1.71m): raise +0.14m so all 3 wheels rest at y=0.00
        if obj_name in {"NGear", "NGearBrace"}:
            return [(vx, vy + 0.14, vz) for (vx, vy, vz) in verts]
        return verts

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/f80.ac").decode("latin1"), xform, fix_nose_gear)

    windscreen_glass = {
        "noshadow.FwdWindscreen",
        "noshadow.LeftFrontWindscreen",
        "noshadow.RightFrontWindscreen",
    }
    gear_doors = {
        "NGearLDoor", "NGearRDoor",
        "LMainStrutDoor", "LMainWheelDoor", "RMainStrutDoor", "RMainWheelDoor",
        "LMainInnerDoor", "RMainInnerDoor",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"] or (nm in gear_doors)
        if nm == "noshadow.CanopyGlass" or nm in windscreen_glass:
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if tex_l in builder.tex_index_by_key:
            tid = builder.tex_index_by_key[tex_l]
            return builder.register_material(("f80_tex", tex_l, dbl), {
                "name": f"F80_{tex_l}",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.52,
                    "roughnessFactor": 0.34,
                },
                "doubleSided": dbl,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        is_cockpit = nm in {"Seat", "floor", "Dash", "InstrumentPanel", "RSidePanel", "LSidePanel", "RearCockpitDeck", "Stick"}
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), is_cockpit, dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.15 if is_cockpit else 0.45,
                "roughnessFactor": 0.75 if is_cockpit else 0.42,
            },
            "doubleSided": dbl,
        })

    group_defs = [
        ("Canopy", {"CanopyFrame"}, (0.0, 0.0, 0.0)),
        ("CanopyGlass", {"noshadow.CanopyGlass"}, (0.0, 0.0, 0.0)),
        ("Glass", windscreen_glass, (0.0, 0.0, 0.0)),
        ("Rudder", {"Rudder"}, (0.0, 3.10, 4.93)),
        ("ElevatorL", {"LElevator"}, (-1.16, 2.15, 4.75)),
        ("ElevatorR", {"RElevator"}, (1.16, 2.15, 4.75)),
        ("AileronL", {"LAileron"}, (-4.39, 1.48, 0.34)),
        ("AileronR", {"RAileron"}, (4.39, 1.48, 0.34)),
        ("GearGroup", {
            "NGear", "NGearBrace", "LMainGear", "RMainGear", "LMainStrutBrace", "RMainStrutBrace",
        }, (0.0, 0.0, 0.0)),
        ("GearDoors", gear_doors, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs,
        skip_names=set(),
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "f80.glb")


# ---------------------------------------------------------------------------
# 5. North American B-25J Mitchell
# ---------------------------------------------------------------------------
def build_b25():
    print("\n[5/6] Building b25.glb (FGMEMBERS/B-25 B-25J variant)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/B-25/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/B-25 GPL-2.0)", "B25Scene", "B25_Root")
    b.add_image_texture("texture.png", f"{base}/texture.png", 1024, "B25_Exterior")
    b.add_image_texture("interior.png", f"{base}/Interior/interior.png", 512, "B25_Interior")

    def xform(pt):
        return (-pt[2], pt[1] + 2.28, pt[0])

    def fix_nose_gear(obj_name: str, verts: list[tuple[float, float, float]]):
        # Nose wheel hangs 0.10m below main gear (-2.38 vs -2.28); raise it +0.10m so all 3 wheels sit at y=0.00
        if obj_name in {"roueA", "axeAB", "axeAH"}:
            return [(vx, vy + 0.10, vz) for (vx, vy, vz) in verts]
        return verts

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/b25.ac").decode("latin1"), xform, fix_nose_gear)
    _, int_objs = parse_ac3d(fetch_bytes(f"{base}/Interior/interior.ac").decode("latin1"), xform)

    glass_names = {"vitres", "intvitres", "vitreL", "vitreR", "WindowsVitreL", "WindowsVitreR", "vitreJ"}
    double_sided_names = {
        "Bombsdoorright", "Bombsdoorleft",
        "porteA1", "porteA2", "porteDE2", "porteDI1", "porteDI2",
        "porteGE2", "porteGI1", "porteGI2",
    }
    skip_names = {
        # B-25A-only turrets, solid tail cap (rearcache), and wires (detailsB25A)
        "tourelle", "soustour", "rearcache", "vitretourelle", "vitresoustour",
        "intsoustour", "intvitresoustour", "intrearcache", "inttour1", "inttour2",
        # Prop blur/disc billboards
        "propblurD", "propblurG", "propdiscD", "propdiscG",
        # Tiny interior crank/spring sub-objects with high triangle count
        "Handle1L", "Handle1R", "Handle2L", "Handle2R", "SpringL", "SpringR", "CopperTube",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"] or (nm in double_sided_names)
        if nm in glass_names:
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if tex_l == "texture.png":
            tid = builder.tex_index_by_key["texture.png"]
            return builder.register_material(("b25_ext", dbl), {
                "name": "B25_Exterior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.42,
                    "roughnessFactor": 0.40,
                },
                "doubleSided": dbl,
            })
        if tex_l == "interior.png":
            tid = builder.tex_index_by_key["interior.png"]
            return builder.register_material(("b25_int", True), {
                "name": "B25_Interior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.78,
                },
                "doubleSided": True,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.25,
                "roughnessFactor": 0.58,
            },
            "doubleSided": dbl,
        })

    # Note: Bombsdoorright sits at Z_ac >= 0 (Three.js -X = Left door) and Bombsdoorleft sits at Z_ac <= 0 (Three.js +X = Right door).
    group_defs = [
        ("PropL", {"heliceG", "bolG"}, (-2.891, 2.174, -4.063)),
        ("PropR", {"heliceD", "bolD"}, (2.891, 2.174, -4.063)),
        ("RudderL", {"directionG"}, (-3.362, 3.336, 6.79)),
        ("RudderR", {"directionD"}, (3.362, 3.336, 6.79)),
        ("Elevator", {"profondeur"}, (0.0, 2.765, 6.795)),
        ("AileronL", {"aileronG"}, (-7.89, 2.67, -0.33)),
        ("AileronR", {"aileronD"}, (7.89, 2.67, -0.33)),
        ("BombDoorL", {"Bombsdoorright"}, (-0.49, 1.30, -1.05)),
        ("BombDoorR", {"Bombsdoorleft"}, (0.49, 1.30, -1.05)),
        ("GearGroup", {
            "roueA", "roueD", "roueG",
            "axeAB", "axeAH", "axeDB", "axeDH", "axeGB", "axeGH",
        }, (0.0, 0.0, 0.0)),
        ("GearDoors", {
            "porteA1", "porteA2",
            "porteDE2", "porteDI1", "porteDI2",
            "porteGE2", "porteGI1", "porteGI2",
        }, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs + int_objs,
        skip_names=skip_names,
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "b25.glb")


# ---------------------------------------------------------------------------
# 6. Boeing B-17G Flying Fortress
# ---------------------------------------------------------------------------
def build_b17():
    print("\n[6/6] Building b17.glb (FGMEMBERS/B-17 with nose/dorsal/ball turrets)...")
    base = "https://raw.githubusercontent.com/FGMEMBERS/B-17/master/Models"
    b = GlbBuilder("airforce-3d build_aircraft_glbs.py (FGMEMBERS/B-17 GPL-2.0)", "B17Scene", "B17_Root")
    b.add_image_texture("texture.png", f"{base}/texture.png", 1024, "B17_Exterior")
    b.add_image_texture("interior.png", f"{base}/Interior/interior.png", 512, "B17_Interior")

    def xform(pt):
        return (-pt[2], pt[1] + 3.13, pt[0])

    _, ext_objs = parse_ac3d(fetch_bytes(f"{base}/b17.ac").decode("latin1"), xform)
    _, int_objs = parse_ac3d(fetch_bytes(f"{base}/Interior/interior.ac").decode("latin1"), xform)

    # Chin Bendix turret, Dorsal turret, and ventral Sperry ball turret (offsets from b17.xml)
    _, nose_turret = parse_ac3d(
        fetch_bytes(f"{base}/turretnoze.ac").decode("latin1"),
        lambda pt: (-pt[2], pt[1] - 1.36947 + 3.13, pt[0] - 10.07524),
    )
    _, dorsal_turret = parse_ac3d(
        fetch_bytes(f"{base}/turretup.ac").decode("latin1"),
        lambda pt: (-pt[2], pt[1] + 1.27594 + 3.13, pt[0] - 6.02222),
    )
    _, ball_turret = parse_ac3d(
        fetch_bytes(f"{base}/turretdown.ac").decode("latin1"),
        lambda pt: (-pt[2], pt[1] - 1.08884 + 3.13, pt[0] - 0.16461),
    )

    glass_names = {
        "verriere", "intverriere",
        "verretourellemobile", "intverretourelle1",
        "verretourelle2", "intverretourelle2",
    }
    skip_names = {
        "propblurDE", "propblurDI", "propblurGE", "propblurGI",
        "propdiscDE", "propdiscDI", "propdiscGE", "propdiscGI",
    }

    def resolve_mat(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        tex_l = (pr["tex_name"] or "").lower()
        dbl = pr["two_sided"]
        if nm in glass_names:
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.55, 0.78, 0.94, 0.32],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })
        if tex_l == "texture.png":
            tid = builder.tex_index_by_key["texture.png"]
            return builder.register_material(("b17_ext", dbl), {
                "name": "B17_Exterior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.45,
                    "roughnessFactor": 0.38,
                },
                "doubleSided": dbl,
            })
        if tex_l == "interior.png":
            tid = builder.tex_index_by_key["interior.png"]
            return builder.register_material(("b17_int", True), {
                "name": "B17_Interior",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.78,
                },
                "doubleSided": True,
            })
        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        return builder.register_material(("rgb", round(r, 3), round(g, 3), round(bcol, 3), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": 0.25,
                "roughnessFactor": 0.58,
            },
            "doubleSided": dbl,
        })

    group_defs = [
        ("Prop1", {"heliceGE", "bolGE"}, (-6.505, 2.946, -7.839)),
        ("Prop2", {"heliceGI", "bolGI"}, (-3.021, 2.545, -8.420)),
        ("Prop3", {"heliceDI", "bolDI"}, (3.021, 2.545, -8.420)),
        ("Prop4", {"heliceDE", "bolDE"}, (6.505, 2.946, -7.839)),
        ("Rudder", {"direction"}, (0.0, 5.40, 8.79)),
        ("Elevator", {"profondeur"}, (0.0, 3.487, 7.998)),
        ("AileronL", {"aileronG"}, (-11.76, 3.38, -1.96)),
        ("AileronR", {"aileronD"}, (11.76, 3.38, -1.96)),
        ("GearGroup", {
            "roueA", "roueD", "roueG",
            "axeA", "axeD", "axeD2", "axeD3", "axeG", "axeG2", "axeG3",
        }, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]

    assemble_grouped_nodes(
        b,
        ext_objs + int_objs + nose_turret + dorsal_turret + ball_turret,
        skip_names=skip_names,
        group_defs=group_defs,
        material_resolver=resolve_mat,
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "b17.glb")


def main():
    builders = {
        "c130": build_c130,
        "sr71": build_sr71,
        "ju88": build_ju88,
        "f80": build_f80,
        "b25": build_b25,
        "b17": build_b17,
    }
    parser = argparse.ArgumentParser(description="Build FGMEMBERS aircraft GLB assets")
    parser.add_argument(
        "--only",
        nargs="+",
        choices=list(builders.keys()),
        help="Optional list of aircraft IDs to build",
    )
    args = parser.parse_args()
    targets = args.only or list(builders.keys())
    for key in targets:
        builders[key]()


if __name__ == "__main__":
    main()
