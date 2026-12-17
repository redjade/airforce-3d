"""Rebuild the aircraft from bundled source archives. Run with uv and Pillow."""
from __future__ import annotations
import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

MODELS = Path(__file__).resolve().parents[1] / "public" / "models"
ARCHIVES = MODELS / "sources"


def github(endpoint):
    return json.loads(subprocess.check_output(["gh", "api", endpoint]))


def build(key, refresh, out):
    import build_aircraft_glbs as aircraft
    import build_b52_glb as b52
    import build_combat_glbs as combat
    archive = ARCHIVES / (key + ".zip")
    cached = {}
    info = {}
    opener = urllib.request.urlopen
    if not refresh:
        with zipfile.ZipFile(archive) as src:
            cached = {name: src.read(name) for name in src.namelist()}
            info = json.loads(cached["source.json"])

    def fetch(req, **kwargs):
        url = req if isinstance(req, str) else req.full_url
        repo, _, name = urllib.parse.unquote(urllib.parse.urlparse(url).path).split("/", 4)[2:]
        if not info:
            sha = github(f"repos/FGMEMBERS/{repo}/commits/master")["sha"]
            info.update(repo=repo, revision=sha, model=key, source=f"https://github.com/FGMEMBERS/{repo}/tree/{sha}")
        if repo.lower() != info["repo"].lower() or ".." in Path(name).parts or name.startswith("/"):
            raise ValueError(url)
        if name not in cached:
            if not refresh:
                raise FileNotFoundError(name)
            pinned = url.replace("/master/", "/" + info["revision"] + "/")
            cached[name] = opener(pinned, timeout=45).read()
        return io.BytesIO(cached[name])

    if out.resolve() == MODELS.resolve():
        raise ValueError("Use a separate output directory for comparison")
    if not refresh:
        for name, digest in info["inputs"].items():
            if hashlib.sha256(cached[name]).hexdigest() != digest:
                raise ValueError(f"Input checksum mismatch: {name}")
    out.mkdir(exist_ok=True, parents=True)
    aircraft.OUT_DIR = combat.OUT_DIR = out
    b52.OUT_GLB = out / "b52.glb"
    urllib.request.urlopen = fetch
    try:
        if key == "b52":
            b52.main()
        elif key in combat.BUILDERS:
            combat.BUILDERS[key]()
        else:
            getattr(aircraft, "build_" + key)()
        if refresh:
            repo, sha = info["repo"], info["revision"]
            for item in github(f"repos/FGMEMBERS/{repo}/contents?ref={sha}"):
                if item["type"] == "file" and re.match(r"(?i)(copying|licen[cs]e|authors|readme|credits|copyright|gpl|license)", item["name"]):
                    fetch(item["download_url"])
            info["inputs"] = {name:hashlib.sha256(data).hexdigest() for name,data in cached.items()}
            cached["source.json"] = json.dumps(info, indent=2).encode()
            ARCHIVES.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as target:
                for name, data in cached.items():
                    target.writestr(name, data)
        if (out / (key+".glb")).read_bytes() != (MODELS / (key+".glb")).read_bytes():
            raise ValueError(f"Rebuilt model differs: {key}")
        print(key, "matches", flush=True)
    finally:
        urllib.request.urlopen = opener


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="Download a new revision using authenticated gh")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", choices=[p.stem for p in MODELS.glob("*.glb")])
    args = parser.parse_args()
    if args.only:
        build(args.only, args.refresh, args.out)
    else:
        def run(path):
            cmd = [sys.executable, __file__, "--only", path.stem, "--out", str(args.out)]
            if args.refresh:
                cmd.append("--refresh")
            return subprocess.run(cmd).returncode
        with ThreadPoolExecutor(max_workers=4) as pool:
            sys.exit(max(pool.map(run, sorted(MODELS.glob("*.glb")))))
