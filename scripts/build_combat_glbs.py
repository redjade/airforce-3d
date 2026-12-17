"""
Convert 15 FlightGear FGMEMBERS AC3D aircraft models into optimized binary glTF 2.0 (.glb)
assets for the 4 playable friendly escorts and 11 enemy AI combat aircraft:

Playable Friendly Escorts & Special Strike Aircraft (grounded at y=0, GearGroup, Glass):
  - public/models/p51d.glb  (FGMEMBERS/p51d, GPL-2.0)
  - public/models/f86.glb   (FGMEMBERS/F-86, GPL-2.0)
  - public/models/f16.glb   (FGMEMBERS/f16, GPL-2.0)
  - public/models/f15.glb   (FGMEMBERS/F-15, GPL-2.0)
  - public/models/f22.glb   (FGMEMBERS/Lockheed-Martin-FA-22A-Raptor, GPL-2.0)
  - public/models/a10.glb   (FGMEMBERS/A-10, GPL-2.0)
  - public/models/b2.glb    (FGMEMBERS/B-2, GPL-2.0)

Airborne Enemy AI Squadron (centered at origin, nose -Z, gear retracted):
  - public/models/bf109.glb (FGMEMBERS/bf109, GPL-2.0)
  - public/models/fw190.glb (FGMEMBERS/fw190, GPL-2.0)
  - public/models/a6m2.glb  (FGMEMBERS/A6M2, GPL-2.0)
  - public/models/he111.glb (FGMEMBERS/Heinkel-He-111, GPL-2.0)
  - public/models/me262.glb (FGMEMBERS/ME-262, GPL-2.0)
  - public/models/mig15.glb (FGMEMBERS/MiG-15, GPL-2.0)
  - public/models/mig21.glb (FGMEMBERS/MiG-21bis, GPL-3.0)
  - public/models/mig31.glb (FGMEMBERS/mig31-foxhound, GPL-2.0)
  - public/models/tu95.glb  (FGMEMBERS/TU-95, GPL-2.0)
  - public/models/su25.glb  (FGMEMBERS/Su-25, GPL-3.0)
  - public/models/su27.glb  (FGMEMBERS/SU-27, GPL-2.0)
  - public/models/su47.glb  (FGMEMBERS/SU-47, GPL-2.0)
  - public/models/mig29.glb (FGMEMBERS/MiG-29, GPL-2.0)
  - public/models/il2.glb   (FGMEMBERS/IL-2, GPL-2.0)

Run with:
  uv run --python 3.13 --with pillow python scripts/build_combat_glbs.py [--only p51d f16 ...]
"""

from __future__ import annotations

import argparse
import io
import math
import sys
import urllib.parse
from pathlib import Path
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_aircraft_glbs import (  # noqa: E402
    OUT_DIR,
    GlbBuilder,
    assemble_grouped_nodes,
    fetch_bytes,
    parse_material_line,
)

TINY_TRINKET_TOKENS = (
    "fastener",
    "mirror",
    "screw",
    "bolt",
    "switch",
    "knob",
    "needle",
    "handle",
    "placard",
    "spring",
    "lever",
    "refuelreadylight",
    "lockshootlight",
    "eyebolt",
    "canopywire",
)

PROP_BLUR_TOKENS = ("propblur", "propdisc", "blur", "disc")


def mat3_mul(a: list[list[float]], b: list[list[float]]) -> list[list[float]]:
    return [
        [
            a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c]
            for c in range(3)
        ]
        for r in range(3)
    ]


def mat3_vec(m: list[list[float]], v: tuple[float, float, float]) -> tuple[float, float, float]:
    return (
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    )


def parse_ac3d_tolerant(text: str, transform_fn) -> tuple[list[dict], list[dict]]:
    """Parse AC3D supporting nested loc/rot transforms and tolerant of duplicate kids lines."""
    lines = text.splitlines()
    if not lines or not lines[0].startswith("AC3D"):
        raise ValueError("Not an AC3D file")

    materials: list[dict] = []
    idx = 1
    while idx < len(lines) and lines[idx].strip().startswith("MATERIAL"):
        materials.append(parse_material_line(lines[idx].strip()))
        idx += 1

    objects: list[dict] = []
    ident = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]

    def parse_object(parent_rot: list[list[float]], parent_loc: tuple[float, float, float]):
        nonlocal idx
        while idx < len(lines) and not lines[idx].strip().startswith("OBJECT "):
            idx += 1
        if idx >= len(lines):
            return
        header = lines[idx].strip()
        obj_type = header.split()[1]
        idx += 1

        name = f"obj_{len(objects)}"
        loc = (0.0, 0.0, 0.0)
        rot = ident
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
            if line.startswith("OBJECT "):
                idx -= 1
                break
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
            elif line.startswith("rot "):
                p = [float(x) for x in line.split()[1:10]]
                if len(p) == 9:
                    # AC3D rot stores transpose/row basis vectors
                    rot = [[p[0], p[3], p[6]], [p[1], p[4], p[7]], [p[2], p[5], p[8]]]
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

        rloc = mat3_vec(parent_rot, loc)
        world_loc = (parent_loc[0] + rloc[0], parent_loc[1] + rloc[1], parent_loc[2] + rloc[2])
        world_rot = mat3_mul(parent_rot, rot)

        if obj_type == "poly" and verts and surfs:
            three_verts = []
            for v in verts:
                if max(abs(v[0]), abs(v[1]), abs(v[2])) > 45.0:
                    three_verts = []
                    break
                rv = mat3_vec(world_rot, v)
                three_verts.append(transform_fn((rv[0] + world_loc[0], rv[1] + world_loc[1], rv[2] + world_loc[2])))
            if three_verts:
                objects.append({
                    "name": name,
                    "texture": texture,
                    "crease": crease,
                    "verts": three_verts,
                    "surfs": surfs,
                    "materials_ac": materials,
                })

        for _ in range(kids):
            parse_object(world_rot, world_loc)

    while idx < len(lines):
        if lines[idx].strip().startswith("OBJECT "):
            parse_object(ident, (0.0, 0.0, 0.0))
        else:
            idx += 1

    return materials, objects


def filter_clean_objects(
    objs: list[dict],
    extra_skip: set[str] | None = None,
    skip_small_trinkets: bool = True,
    max_coord_abs: float = 45.0,
) -> list[dict]:
    """Remove corrupted outlier objects (>45m) and ultra-tiny high-poly cockpit trinkets."""
    cleaned: list[dict] = []
    skip_set = {s.lower() for s in (extra_skip or set())}
    for o in objs:
        nm = o["name"]
        nl = nm.lower()
        if nl in skip_set:
            continue
        verts = o["verts"]
        if not verts:
            continue
        xs = [v[0] for v in verts]
        ys = [v[1] for v in verts]
        zs = [v[2] for v in verts]
        if max(abs(min(xs)), abs(max(xs)), abs(min(ys)), abs(max(ys)), abs(min(zs)), abs(max(zs))) > max_coord_abs:
            print(f"    [skip outlier] {nm} ({len(verts)} verts)")
            continue
        if skip_small_trinkets:
            if any(tok in nl for tok in TINY_TRINKET_TOKENS):
                continue
            span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
            if span < 0.35 and len(o["surfs"]) > 220:
                continue
        cleaned.append(o)
    return cleaned


def compute_bbox(objs: list[dict], names: set[str] | None = None) -> tuple[list[float], list[float]]:
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for o in objs:
        if names is not None and o["name"] not in names:
            continue
        for vx, vy, vz in o["verts"]:
            xs.append(vx)
            ys.append(vy)
            zs.append(vz)
    if not xs:
        return ([0.0, 0.0, 0.0], [0.0, 0.0, 0.0])
    return ([min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])


def shift_objects(objs: list[dict], dx: float, dy: float, dz: float, only_names: set[str] | None = None) -> None:
    for o in objs:
        if only_names is not None and o["name"] not in only_names:
            continue
        o["verts"] = [(vx + dx, vy + dy, vz + dz) for (vx, vy, vz) in o["verts"]]


def try_add_texture(
    builder: GlbBuilder,
    repo: str,
    branch: str,
    rel_tex: str,
    max_dim: int,
    label: str,
) -> bool:
    key = rel_tex.lower()
    if key in builder.tex_index_by_key:
        return True
    base_name = rel_tex.split("/")[-1]
    candidates = [
        f"Models/{rel_tex}",
        rel_tex,
        f"Models/{base_name}",
        f"Models/Liveries/{base_name}",
    ]
    raw = None
    for cand in candidates:
        url = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/{branch}/{urllib.parse.quote(cand)}"
        try:
            raw = fetch_bytes(url)
            if raw:
                break
        except Exception:
            continue
    if raw is None:
        return False

    try:
        img = Image.open(io.BytesIO(raw))
        if max(img.size) > max_dim:
            ratio = max_dim / max(img.size)
            img = img.resize(
                (max(16, int(img.width * ratio)), max(16, int(img.height * ratio))),
                Image.Resampling.LANCZOS,
            )
        alpha_min = img.getchannel("A").getextrema()[0] if "A" in img.getbands() else 255
        buf = io.BytesIO()
        if alpha_min < 250:
            img.convert("RGBA").save(buf, format="PNG", optimize=True)
            mime = "image/png"
        else:
            img.convert("RGB").save(buf, format="JPEG", quality=85, optimize=True)
            mime = "image/jpeg"
        img_bytes = buf.getvalue()
        bv = builder.add_buffer_view(img_bytes)
        img_idx = len(builder.images)
        builder.images.append({"bufferView": bv, "mimeType": mime, "name": label})
        tex_idx = len(builder.textures)
        builder.textures.append({"sampler": 0, "source": img_idx})
        builder.tex_index_by_key[key] = tex_idx
        print(f"    Texture {label} <- {rel_tex} ({img.size[0]}x{img.size[1]}, {len(img_bytes)/1024:.1f} KB)")
        return True
    except Exception as ex:
        print(f"    [warn tex decode] {rel_tex}: {ex}")
        return False


def preload_used_textures(
    builder: GlbBuilder,
    repo: str,
    branch: str,
    objs: list[dict],
    max_dim: int,
    fallback_texs: list[str] | None = None,
    skip_tex_tokens: tuple[str, ...] = ("shadow", "prop", "flame", "puff"),
) -> None:
    seen: set[str] = set()
    for o in objs:
        tex = o["texture"]
        if not tex:
            continue
        tl = tex.lower()
        if any(tok in tl for tok in skip_tex_tokens):
            continue
        if tl not in seen:
            seen.add(tl)
            try_add_texture(builder, repo, branch, tex, max_dim, o["name"][:24] or "Tex")
    for ft in fallback_texs or []:
        if ft.lower() not in builder.tex_index_by_key:
            try_add_texture(builder, repo, branch, ft, max_dim, "PrimaryLivery")


def make_material_resolver(
    glass_names: set[str],
    metallic_default: float = 0.45,
    roughness_default: float = 0.40,
    fallback_rgb: tuple[float, float, float] = (0.58, 0.62, 0.66),
    primary_tex_key: str | None = None,
    double_sided_all: bool = False,
):
    glass_l = {g.lower() for g in glass_names}

    def resolve(builder: GlbBuilder, pr: dict) -> int:
        nm = pr["obj_name"]
        nl = nm.lower()
        tex_l = (pr["tex_name"] or "").lower()
        dbl = double_sided_all or pr["two_sided"]

        if nl in glass_l or (
            "glass" in nl and "frame" not in nl and "mirror" not in nl
        ) or ("canopy" in nl and not tex_l and "frame" not in nl and "arch" not in nl):
            return builder.register_material(("glass",), {
                "name": "CanopyGlass",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.54, 0.78, 0.94, 0.34],
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.08,
                },
                "alphaMode": "BLEND",
                "doubleSided": True,
            })

        tid = builder.tex_index_by_key.get(tex_l)
        if tid is not None:
            return builder.register_material(("tex", tid, dbl), {
                "name": f"Tex_{tid}",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": tid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": metallic_default,
                    "roughnessFactor": roughness_default,
                },
                "doubleSided": dbl,
            })

        m = pr["ac_mat"]
        r, g, bcol = m["rgb"]
        # Use fallback tint if AC material is pure grey/white untextured body when a primary texture failed
        if primary_tex_key and primary_tex_key in builder.tex_index_by_key and "fuse" in nl:
            ptid = builder.tex_index_by_key[primary_tex_key]
            return builder.register_material(("tex", ptid, dbl), {
                "name": "PrimaryTex",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": ptid},
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": metallic_default,
                    "roughnessFactor": roughness_default,
                },
                "doubleSided": dbl,
            })

        if abs(r - g) < 0.05 and abs(g - bcol) < 0.05 and r > 0.75 and "wheel" not in nl and "tyre" not in nl:
            r, g, bcol = fallback_rgb
        return builder.register_material(("rgb", round(r, 2), round(g, 2), round(bcol, 2), dbl), {
            "name": m["name"] or "Untextured",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, bcol, 1.0],
                "metallicFactor": metallic_default,
                "roughnessFactor": roughness_default,
            },
            "doubleSided": dbl,
        })

    return resolve


def build_prop_node(objs: list[dict], prop_names: set[str], node_name: str = "Prop") -> list[tuple[str, set[str], tuple[float, float, float]]]:
    matched = {o["name"] for o in objs if o["name"] in prop_names}
    if not matched:
        return []
    bmin, bmax = compute_bbox(objs, matched)
    px = (bmin[0] + bmax[0]) * 0.5
    py = (bmin[1] + bmax[1]) * 0.5
    pz = (bmin[2] + bmax[2]) * 0.5
    return [(node_name, matched, (px, py, pz))]


def is_gear_name(name: str) -> bool:
    nl = name.lower()
    gear_tokens = (
        "wheel", "roue", "tyre", "tire", "strut", "gear", "uc_", "axe",
        "shock", "pivit", "oleo", "well", "chock", "brake",
    )
    return any(tok in nl for tok in gear_tokens)


def is_light_or_billboard_name(name: str) -> bool:
    nl = name.lower()
    return (
        any(tok in nl for tok in PROP_BLUR_TOKENS)
        or "shadow" in nl
        or "light" in nl
        or "strobe" in nl
        or "beacon" in nl
        or "chock" in nl
        or nl.startswith("flame")
    )


# ---------------------------------------------------------------------------
# 4 Friendly Escort Fighters (grounded at y=0.00m, GearGroup, Glass, Prop)
# ---------------------------------------------------------------------------

def build_p51d():
    print("\n[Friendly 1/4] Building p51d.glb (FGMEMBERS/p51d)...")
    repo = "p51d"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/p51d GPL-2.0)", "P51DScene", "P51D_Root")

    def xform(pt):
        return (-pt[2], pt[1], pt[0])

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/P-51D-25NA.ac").decode("latin1"), xform)
    _, prop_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/prop.ac").decode("latin1"), xform)

    # Fix 2 corrupted spike vertices (>1.68m) inside P-51D rudder mesh
    for o in ext_objs:
        if o["name"] == "rudder":
            o["verts"] = [(vx, min(vy, 1.65), vz) for (vx, vy, vz) in o["verts"]]

    p51_skip_tokens = (
        "wingfillet", "propdisk", "propblur", "fugelageinside", "wheelwell",
        "instrumentshroud", "baffle", "actuator", "linkage", "hydraulic", "hydralic",
        "piston", "knuckle", "scissors", "eyebolt", "releasecable", "warningradar",
        "trimtab", "tube", "rod", "doorlink",
    )
    objs = filter_clean_objects(ext_objs + prop_objs, skip_small_trinkets=True)
    objs = [
        o for o in objs
        if not is_light_or_billboard_name(o["name"])
        and not any(tok in o["name"].lower() for tok in p51_skip_tokens)
        and "bomb" not in o["name"].lower()
        and "tank" not in o["name"].lower()
        and "rocket" not in o["name"].lower()
    ]

    # Main wheels rest at y=0.00; z centered around wing/fuselage midpoint
    m_min, m_max = compute_bbox(objs, {"mainWheelLeft", "mainWheelRight"})
    a_min, a_max = compute_bbox(objs)
    z_center = (a_min[2] + a_max[2]) * 0.5
    dy = -m_min[1]
    shift_objects(objs, 0.0, dy, -z_center)
    f_min, f_max = compute_bbox(objs)
    t_min, _ = compute_bbox(objs, {"tailWheel"})
    m_min2, m_max2 = compute_bbox(objs, {"mainWheelLeft", "mainWheelRight"})
    main_z = (m_min2[2] + m_max2[2]) * 0.5
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}] mainZ={main_z:.2f} tailY={t_min[1]:.2f}")

    preload_used_textures(
        b, repo, "master", objs, 1024,
        fallback_texs=["fus-texture.png", "wing-texture.png", "p51d-jw-01.png"],
        skip_tex_tokens=("shadow", "propdisk", "hotspot", "placard"),
    )

    gear_names = {o["name"] for o in objs if is_gear_name(o["name"]) and "well" not in o["name"].lower()}
    glass_names = {o["name"] for o in objs if "glass" in o["name"].lower() or "canopyglass" in o["name"].lower() or "windshieldglass" in o["name"].lower()}
    prop_names = {"propBlade1", "propBlade2", "propBlade3", "propBlade4", "spinner"}

    group_defs = [
        *build_prop_node(objs, prop_names, "Prop"),
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.58, roughness_default=0.28, fallback_rgb=(0.76, 0.79, 0.82)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "p51d.glb")


def build_f86():
    print("\n[Friendly 2/4] Building f86.glb (FGMEMBERS/F-86)...")
    repo = "F-86"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/F-86 GPL-2.0)", "F86Scene", "F86_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/f86f.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [o for o in objs if not is_light_or_billboard_name(o["name"])]

    # Ground main & nose gear evenly
    m_min, _ = compute_bbox(objs, {"wheel.L", "wheel.R"})
    n_min, _ = compute_bbox(objs, {"nosewheel"})
    dy = -m_min[1]
    nose_adjust = m_min[1] - n_min[1]
    if abs(nose_adjust) > 0.01:
        shift_objects(objs, 0.0, nose_adjust, 0.0, {"nosewheel", "nosewheel1", "nosegear", "nosegear1", "nosegear2"})
    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(b, repo, "master", objs, 1024, fallback_texs=["Liveries/F-86f/39FIS.jpg"])
    gear_names = {o["name"] for o in objs if is_gear_name(o["name"])}
    glass_names = {o["name"] for o in objs if "glass" in o["name"].lower()}
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.68, roughness_default=0.25, fallback_rgb=(0.78, 0.81, 0.85)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "f86.glb")


def build_f16():
    print("\n[Friendly 3/4] Building f16.glb (FGMEMBERS/f16)...")
    repo = "f16"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/f16 GPL-2.0)", "F16Scene", "F16_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/f16.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [o for o in objs if not is_light_or_billboard_name(o["name"])]

    m_min, _ = compute_bbox(objs, {"LeftMainTire", "RightMainTire"})
    n_min, _ = compute_bbox(objs, {"FrontTire"})
    dy = -m_min[1]
    nose_adjust = m_min[1] - n_min[1]
    if abs(nose_adjust) > 0.01:
        front_objs = {o["name"] for o in objs if o["name"].startswith("Front")}
        shift_objects(objs, 0.0, nose_adjust, 0.0, front_objs)
    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(b, repo, "master", objs, 1024, fallback_texs=["f16.rgb"])
    gear_names = {o["name"] for o in objs if is_gear_name(o["name"]) or "Tire" in o["name"] or "Box" in o["name"]}
    glass_names = {o["name"] for o in objs if "canopy" in o["name"].lower() and "frame" not in o["name"].lower()}
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.35, roughness_default=0.45, fallback_rgb=(0.45, 0.49, 0.53)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "f16.glb")


def build_f15():
    print("\n[Friendly 4/4] Building f15.glb (FGMEMBERS/F-15)...")
    repo = "F-15"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/F-15 GPL-2.0)", "F15Scene", "F15_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/f15c.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [o for o in objs if not is_light_or_billboard_name(o["name"]) and "store" not in o["name"].lower() and "pylon" not in o["name"].lower()]

    m_min, _ = compute_bbox(objs, {"Left Main wheel", "Right Main wheel"})
    if m_min[1] == 0.0:
        a_min, _ = compute_bbox(objs)
        dy = -a_min[1]
    else:
        dy = -m_min[1]
        n_min, _ = compute_bbox(objs, {"Nose wheel"})
        if n_min[1] < m_min[1] - 0.02:
            shift_objects(objs, 0.0, m_min[1] - n_min[1], 0.0, {"Nose wheel", "fwd retract strut", "nosegear retraction linkage"})

    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(b, repo, "master", objs, 1024, fallback_texs=["Liveries/livery.AF80-0007.jpg", "common.png"])
    gear_names = {o["name"] for o in objs if is_gear_name(o["name"]) or "wheel" in o["name"].lower() or "strut" in o["name"].lower()}
    glass_names = {o["name"] for o in objs if "glass" in o["name"].lower()}
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.38, roughness_default=0.44, fallback_rgb=(0.52, 0.56, 0.60)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "f15.glb")


def build_f22():
    print("\n[Friendly 5/7] Building f22.glb (FGMEMBERS/Lockheed-Martin-FA-22A-Raptor)...")
    repo = "Lockheed-Martin-FA-22A-Raptor"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/Lockheed-Martin-FA-22A-Raptor GPL-2.0)", "F22Scene", "F22_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/Lockheed-Martin-FA-22A-Raptor.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [
        o for o in objs
        if not is_light_or_billboard_name(o["name"])
        and "instrument" not in o["name"].lower()
        and "pilot" not in o["name"].lower()
    ]

    m_min, _ = compute_bbox(objs, {"left-main-wheel", "right-main-wheel"})
    n_min, _ = compute_bbox(objs, {"nosewheel"})
    dy = -m_min[1]
    nose_adjust = m_min[1] - n_min[1]
    if abs(nose_adjust) > 0.01:
        nose_objs = {o["name"] for o in objs if "nose" in o["name"].lower()}
        shift_objects(objs, 0.0, nose_adjust, 0.0, nose_objs)
    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(
        b, repo, "master", objs, 1024,
        fallback_texs=["Liveries/x5.png", "gear.png"],
        skip_tex_tokens=("shadow", "prop", "flame", "puff", "instruments"),
    )
    gear_names = {
        o["name"] for o in objs
        if is_gear_name(o["name"]) or "shock" in o["name"].lower() or "scissor" in o["name"].lower() or "door-down" in o["name"].lower()
    }
    glass_names = {"canopy"}
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.38, roughness_default=0.42, fallback_rgb=(0.42, 0.46, 0.50)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "f22.glb")


def build_a10():
    print("\n[Friendly 6/7] Building a10.glb (FGMEMBERS/A-10)...")
    repo = "A-10"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/A-10 GPL-2.0)", "A10Scene", "A10_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/A10-004-015l3.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [
        o for o in objs
        if not is_light_or_billboard_name(o["name"])
        and "store" not in o["name"].lower()
        and "pylon" not in o["name"].lower()
        and "detail" not in o["name"].lower()
        and not o["name"].lower().startswith("ftank")
    ]

    main_tyres = {o["name"] for o in objs if o["name"] in ("UC-LeftTyre", "UC-RightTyre")}
    m_min, _ = compute_bbox(objs, main_tyres if main_tyres else None)
    nose_tyres = {o["name"] for o in objs if o["name"] == "UC-NoseTyre"}
    if nose_tyres:
        n_min, _ = compute_bbox(objs, nose_tyres)
        nose_adjust = m_min[1] - n_min[1]
        if abs(nose_adjust) > 0.01:
            lower_nose = {
                o["name"] for o in objs
                if o["name"] in (
                    "UC-NoseTyre",
                    "UC-NoseStrutBottom",
                    "UC-NoseStrutLowerDamper",
                    "UC-NoseStrutSteerRing",
                    "UC-NoseStrutUpperDamper",
                )
            }
            shift_objects(objs, 0.0, nose_adjust * 0.5, 0.0, {"UC-NoseStrutUpperDamper", "UC-NoseStrutSteerRing"})
            shift_objects(objs, 0.0, nose_adjust, 0.0, {"UC-NoseTyre", "UC-NoseStrutBottom", "UC-NoseStrutLowerDamper"})
            _ = lower_nose
    dy = -m_min[1]
    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(
        b, repo, "master", objs, 1024,
        fallback_texs=["A-10-000.rgb", "A-10-000B.png"],
        skip_tex_tokens=("shadow", "prop", "flame", "puff", "gradiants"),
    )
    gear_names = {
        o["name"] for o in objs
        if o["name"].startswith("UC-") or is_gear_name(o["name"]) or "tyre" in o["name"].lower()
    }
    glass_names = {
        o["name"] for o in objs
        if "canopyglass" in o["name"].lower() or ("glass" in o["name"].lower() and "frame" not in o["name"].lower())
    }
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.30, roughness_default=0.52, fallback_rgb=(0.44, 0.47, 0.45)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "a10.glb")


def build_b2():
    print("\n[Friendly 7/7] Building b2.glb (FGMEMBERS/B-2)...")
    repo = "B-2"
    base = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/Models"
    b = GlbBuilder("airforce-3d build_combat_glbs.py (FGMEMBERS/B-2 GPL-2.0)", "B2Scene", "B2_Root")

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(f"{base}/spirit.ac").decode("latin1"), lambda pt: (-pt[2], pt[1], pt[0]))
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [o for o in objs if not is_light_or_billboard_name(o["name"])]

    main_tires = {"tire.002", "tire.003", "tire.004", "tire.005", "tire.006", "tire.007", "tire.008", "tire.009"}
    m_min, _ = compute_bbox(objs, main_tires)
    n_min, _ = compute_bbox(objs, {"tire", "tire.001"})
    dy = -m_min[1]
    nose_adjust = m_min[1] - n_min[1]
    if abs(nose_adjust) > 0.01:
        front_objs = {o["name"] for o in objs if o["name"] in ("tire", "tire.001", "front_gear", "front_gear_hold") or "gear_cover_front" in o["name"].lower()}
        shift_objects(objs, 0.0, nose_adjust, 0.0, front_objs)
    a_min, a_max = compute_bbox(objs)
    shift_objects(objs, 0.0, dy, -(a_min[2] + a_max[2]) * 0.5)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox grounded: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(
        b, repo, "master", objs, 1024,
        fallback_texs=["spirit_tex.rgb", "spirit_hightex.rgb"],
        skip_tex_tokens=("shadow", "prop", "flame", "puff"),
    )
    gear_names = {
        o["name"] for o in objs
        if is_gear_name(o["name"]) and "box" not in o["name"].lower()
    }
    glass_names = {o["name"] for o in objs if "glass" in o["name"].lower()}
    group_defs = [
        ("GearGroup", gear_names, (0.0, 0.0, 0.0)),
        ("Glass", glass_names, (0.0, 0.0, 0.0)),
    ]
    assemble_grouped_nodes(
        b, objs, skip_names=set(), group_defs=group_defs,
        material_resolver=make_material_resolver(glass_names, metallic_default=0.25, roughness_default=0.58, fallback_rgb=(0.18, 0.20, 0.23)),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / "b2.glb")


# ---------------------------------------------------------------------------
# 11 Airborne Enemy AI Aircraft (gear-up, centered at origin, nose -Z)
# ---------------------------------------------------------------------------

def build_airborne_enemy(
    key: str,
    repo: str,
    ac_rel_path: str,
    license_id: str,
    metallic: float = 0.42,
    roughness: float = 0.44,
    fallback_rgb: tuple[float, float, float] = (0.45, 0.49, 0.42),
    flip_heading: bool = False,
    prop_keywords: tuple[str, ...] = ("helice", "propblade", "propeller", "spinner", "bol"),
    extra_glass: set[str] | None = None,
    keep_gear: bool = False,
):
    print(f"\n[Enemy] Building {key}.glb (FGMEMBERS/{repo}, {license_id})...")
    raw_url = f"https://raw.githubusercontent.com/FGMEMBERS/{repo}/master/{urllib.parse.quote(ac_rel_path)}"
    b = GlbBuilder(
        f"airforce-3d build_combat_glbs.py (FGMEMBERS/{repo} {license_id})",
        f"{key.upper()}Scene",
        f"{key.upper()}_Root",
    )

    def xform(pt):
        if flip_heading:
            return (pt[2], pt[1], -pt[0])
        return (-pt[2], pt[1], pt[0])

    _, ext_objs = parse_ac3d_tolerant(fetch_bytes(raw_url).decode("latin1"), xform)
    objs = filter_clean_objects(ext_objs, skip_small_trinkets=True)
    objs = [
        o for o in objs
        if not is_light_or_billboard_name(o["name"])
        and (keep_gear or not is_gear_name(o["name"]))
    ]

    a_min, a_max = compute_bbox(objs)
    cx = (a_min[0] + a_max[0]) * 0.5
    cy = (a_min[1] + a_max[1]) * 0.5
    cz = (a_min[2] + a_max[2]) * 0.5
    shift_objects(objs, -cx, -cy, -cz)
    f_min, f_max = compute_bbox(objs)
    print(f"  BBox centered: X[{f_min[0]:.2f},{f_max[0]:.2f}] Y[{f_min[1]:.2f},{f_max[1]:.2f}] Z[{f_min[2]:.2f},{f_max[2]:.2f}]")

    preload_used_textures(b, repo, "master", objs, 512)

    glass_names = set(extra_glass or set()) | {
        o["name"]
        for o in objs
        if (
            "glass" in o["name"].lower()
            or "verr" in o["name"].lower()
            or "vitr" in o["name"].lower()
            or o["name"].lower().startswith("gls_")
        )
        and "frame" not in o["name"].lower()
    }

    # Separate rotating propellers if single-engine or multi-engine prop
    group_defs: list[tuple[str, set[str], tuple[float, float, float]]] = []
    if prop_keywords:
        prop_objs = [
            o for o in objs
            if any(pk in o["name"].lower() for pk in prop_keywords)
            and not any(bad in o["name"].lower() for bad in PROP_BLUR_TOKENS)
        ]
        # Cluster props into L / R / C or individual pivots by X center
        if prop_objs:
            clusters: dict[int, set[str]] = {}
            for po in prop_objs:
                pmin, pmax = compute_bbox([po])
                px = round((pmin[0] + pmax[0]) * 0.5, 1)
                bucket = int(round(px * 2))
                clusters.setdefault(bucket, set()).add(po["name"])
            for idx, (_, pnames) in enumerate(sorted(clusters.items())):
                label = "Prop" if len(clusters) == 1 else f"Prop{idx+1}"
                group_defs.extend(build_prop_node(objs, pnames, label))

    if glass_names:
        group_defs.append(("Glass", glass_names, (0.0, 0.0, 0.0)))

    assemble_grouped_nodes(
        b,
        objs,
        skip_names=set(),
        group_defs=group_defs,
        material_resolver=make_material_resolver(
            glass_names,
            metallic_default=metallic,
            roughness_default=roughness,
            fallback_rgb=fallback_rgb,
        ),
        static_node_name="StaticAirframe",
    )
    b.write(OUT_DIR / f"{key}.glb")


BUILDERS = {
    "p51d": build_p51d,
    "f86": build_f86,
    "f16": build_f16,
    "f15": build_f15,
    "f22": build_f22,
    "a10": build_a10,
    "b2": build_b2,
    "bf109": lambda: build_airborne_enemy("bf109", "bf109", "Models/bf109g14.ac", "GPL-2.0", 0.35, 0.48, (0.44, 0.49, 0.42)),
    "fw190": lambda: build_airborne_enemy("fw190", "fw190", "Models/fw190a8.ac", "GPL-2.0", 0.35, 0.48, (0.46, 0.50, 0.46)),
    "a6m2": lambda: build_airborne_enemy("a6m2", "A6M2", "Models/a6m2.ac", "GPL-2.0", 0.35, 0.45, (0.42, 0.52, 0.42)),
    "he111": lambda: build_airborne_enemy("he111", "Heinkel-He-111", "Models/he111.ac", "GPL-2.0", 0.32, 0.52, (0.36, 0.42, 0.34)),
    "il2": lambda: build_airborne_enemy("il2", "IL-2", "Models/il2.ac", "GPL-2.0", 0.30, 0.54, (0.36, 0.44, 0.32), prop_keywords=("helice", "bol")),
    "me262": lambda: build_airborne_enemy("me262", "ME-262", "Models/me262.ac", "GPL-2.0", 0.38, 0.46, (0.42, 0.47, 0.43), prop_keywords=()),
    "mig15": lambda: build_airborne_enemy("mig15", "MiG-15", "Models/MiG-15bis.ac", "GPL-2.0", 0.72, 0.26, (0.76, 0.79, 0.82), prop_keywords=()),
    "mig21": lambda: build_airborne_enemy("mig21", "MiG-21bis", "Models/MiG-21bis.ac", "GPL-3.0", 0.62, 0.32, (0.66, 0.70, 0.72), prop_keywords=()),
    "mig29": lambda: build_airborne_enemy("mig29", "MiG-29", "Models/mesh_airframe.ac", "GPL-2.0", 0.42, 0.44, (0.50, 0.56, 0.60), prop_keywords=(), extra_glass={"Canopy", "Windscreen"}),
    "mig31": lambda: build_airborne_enemy("mig31", "mig31-foxhound", "Models/mig31-foxhound.ac", "GPL-2.0", 0.48, 0.40, (0.52, 0.57, 0.61), flip_heading=True, prop_keywords=()),
    "tu95": lambda: build_airborne_enemy("tu95", "TU-95", "Models/tu95.ac", "GPL-2.0", 0.62, 0.32, (0.68, 0.72, 0.75)),
    "su25": lambda: build_airborne_enemy("su25", "Su-25", "Models/Su-25.ac", "GPL-3.0", 0.35, 0.50, (0.45, 0.47, 0.39), prop_keywords=()),
    "su27": lambda: build_airborne_enemy("su27", "SU-27", "Models/Su-27.ac", "GPL-2.0", 0.42, 0.42, (0.48, 0.60, 0.72), prop_keywords=(), extra_glass={"GLS_Canopy_Rear", "GLS_Canopy_Rear.001"}),
    "su47": lambda: build_airborne_enemy("su47", "SU-47", "Models/Su-47.ac", "GPL-2.0", 0.32, 0.46, (0.18, 0.20, 0.24), prop_keywords=(), extra_glass={"Glass_Canopy01", "Glass01", "Canopy01"}),
}


def main():
    parser = argparse.ArgumentParser(description="Build 15 escort & enemy combat GLB models")
    parser.add_argument("--only", nargs="+", choices=list(BUILDERS.keys()))
    args = parser.parse_args()
    targets = args.only or list(BUILDERS.keys())
    for key in targets:
        BUILDERS[key]()


if __name__ == "__main__":
    main()
