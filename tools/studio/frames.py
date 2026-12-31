"""Render distinct animation poses once. Interrupted runs can be resumed."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile
import time

from PIL import Image

from story import ROOT, films

# Increment for changes to the scene or shader. Timing, camera and sample count
# are part of each request. Remove build/frames for a completely fresh render.
EDITION = "r2"
CACHE = Path("build/frames")


def path_for(req):
    version = EDITION
    if req.get("id") in ("o.layout", "p.kit", "p.tools", "p.rating") or req.get("part") in ("H.s7.hd", "H.s8.hi", "L.jaw"):
        version += "-rows"
    if "fixing" in req and req["id"] in ("L.j1.shoulder", "w.wheel", "w.right.wheel"):
        version += "-cross"
    # New views into the frame and gimbal recesses.
    if "fixing" in req and req["id"] in ("t.centre", "t.neck", "t.head", "t.lockL", "t.lockR"):
        version += "-recess"
    if "fixing" in req and re.fullmatch(
        r"[LR]\.(g\.nuts|camMount)|a\.(nuts|mount)[LR]|h\.bracket|w\.(right\.)?hub", req["id"]
    ):
        if not req["id"].startswith("a.nuts") or req["fixing"] == 0:
            version += "-spacing"
    key = hashlib.sha256((version + json.dumps(req, sort_keys=True)).encode()).hexdigest()
    return CACHE / key[:2] / (key[2:28] + ".jpg")


def stream(requests):
    """Yield native RGB frames and fail on any short writes in the pipeline."""
    ROOT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=ROOT) as scratch:
        jobs = Path(scratch) / "scenes.json"
        jobs.write_text(json.dumps(requests), encoding="utf-8")
        node = sp.Popen(["node", "tools/studio/scene.mjs", str(jobs)], stdout=sp.PIPE)
        engine = sp.Popen([str(ROOT / "render")], stdin=node.stdout, stdout=sp.PIPE)
        node.stdout.close()
        try:
            for req in requests:
                w, h = req["w"], req["h"]
                rgb = engine.stdout.read(w * h * 3)
                if len(rgb) != w * h * 3:
                    raise RuntimeError(f"Short frame for {req}")
                yield Image.frombytes("RGB", (w, h), rgb)
            if engine.stdout.read(1) or engine.wait() or node.wait():
                raise RuntimeError("Native rendering pipeline failed")
        finally:
            engine.stdout.close()
            for proc in (engine, node):
                if proc.poll() is None:
                    proc.terminate()
                proc.wait()


def render(jobs, batch=420):
    needed = [(p, req) for p, req in jobs.items() if not p.exists()]
    print(f"{len(jobs):,} poses requested, {len(needed):,} to render", flush=True)
    start = time.time()
    last = 0
    for off in range(0, len(needed), batch):
        group = needed[off:off + batch]
        out = stream([req for _, req in group])
        for idx, image in enumerate(out):
            path, req = group[idx]
            path.parent.mkdir(exist_ok=True, parents=True)
            tmp = path.with_suffix(f".{os.getpid()}.jpg")
            # 4:4:4 cache. Chroma subsampling occurs only in the release encode.
            image.save(tmp, quality=98, subsampling=0)
            tmp.replace(path)
            done = off + idx + 1
            if time.time() - last > 25 or done == len(needed):
                last = time.time()
                s = (last - start) / done
                hours = (len(needed) - done) * s / 3600
                print(f"{done:5,}/{len(needed):,}  {req['key']} {req.get('id', req.get('part'))}  "
                      f"{s:.2f}s/frame  {hours:.2f}h left", flush=True)
    print("Render complete", flush=True)


def collect(selection="", step="", kind="", sample=0, skip="", first=0, last=None):
    jobs = {}
    for key, _, sections in films():
        if selection and key not in selection.split(","):
            continue
        for section in sections[first:last]:
            name = section.step["id"]
            if not re.search(step, name) or (skip and re.search(skip, name)):
                continue
            for v in section.shots:
                if kind and v.kind not in kind.split(","):
                    continue
                for i, (req, _) in enumerate(v.poses()):
                    if sample and i % sample and i != v.motion - 1:
                        continue
                    jobs[path_for(req)] = req
    return jobs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selection", default="", help="comma-separated build keys (default all)")
    parser.add_argument("--step", default="", help="step ID regular expression")
    parser.add_argument("--skip", default="", help="IDs to omit")
    parser.add_argument("--kind", default="", help="comma-separated shot types")
    parser.add_argument("--sample", default=0, type=int, help="render every Nth pose and endpoints")
    parser.add_argument("--first", default=0, type=int)
    parser.add_argument("--last", type=int)
    parser.add_argument("--check", action="store_true")
    args = vars(parser.parse_args())
    check = args.pop("check")
    jobs = collect(**args)
    if check:
        missing = sum(1 for p in jobs if not p.exists())
        print(f"{len(jobs):,} poses, {missing:,} missing")
        sys.exit(1 if missing else 0)
    render(jobs)
