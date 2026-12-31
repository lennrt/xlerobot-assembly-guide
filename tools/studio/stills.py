"""Render printable step figures and the loose-parts index using the film rig."""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess as sp

from PIL import Image
import art
from frames import path_for, render
from story import ROOT, films


# Retain every fixing and cable operation. Each completed arm has a
# separate inspection page, so its chain page can show all six links.
def select(section):
    name = section.step["id"]
    views = section.shots
    if name == "o.intro":
        return [views[0], views[-1]]
    if name == "p.isolate":
        return [views[j] for j in (0, 1, 2)]
    if name == "p.label":
        return [views[-1]]
    if name.endswith(".chain"):
        return views[:6]
    if len(views) >= 3 and views[-1].title == "Check the fit":
        return views[:-1]
    return views


def panels(n):
    """Left-to-right reading order, with room for a caption under each view."""
    if n == 1:
        yield 0, 0, 1800, 1094
    elif n == 3:
        yield 0, 0, 928, 1094
        for y in (0, 606):
            yield 940, y, 860, 488
    else:
        rows = {2: [2], 4: [2, 2], 5: [2, 3], 6: [3, 3]}[n]
        for row, count in enumerate(rows):
            stride = 1812 // count
            for i in range(count):
                yield stride*i, row*606, stride-12, 1094 if n == 2 else 488


def moment(shot):
    req = shot.request
    if req.get("greeting"):
        return 46
    if shot.kind == "cable" and req["id"].startswith("a.release"):
        return round((shot.motion-1)*.18)  # still visible before removal
    if shot.kind == "inspect" and req["id"] == "h.link":
        return round((shot.motion-1)*.28)
    if shot.kind in ("cable", "label", "overview"):
        return max(0, shot.motion-1)
    if shot.kind == "hardware":
        fraction = .72 if req["id"].endswith((".hub", ".j2.motor")) else .49
        return round((shot.motion-1)*fraction)
    if req.get("range") and shot.kind == "part":
        fraction = .68 if req["id"].endswith((".j2.upper", ".j3.forearm", ".j5.wrist")) else .53
        return round((shot.motion-1)*fraction)
    return max(0, round((shot.motion-1)*.5))


@dataclass
class Tile:
    shot: object
    position: tuple[int, ...]
    req: dict

    @property
    def path(self):
        return path_for(self.req)


def figure(section):
    shots = select(section)
    tiles = []
    for v, pos in zip(shots, panels(len(shots)), strict=True):
        _, _, w, h = pos
        r = v.at(moment(v), w=w, h=h, quality=4)
        r["frame"] = [.96, .94]
        # Show the fork of the link and its mating horn just before they
        # meet. The video keeps the larger approach in frame throughout.
        m = re.fullmatch(r"([LR])\.j[235]\.(upper|forearm|wrist)", r["id"])
        if m and v.kind == "part":
            side, link = m.groups()
            motor = {"upper": "s2", "forearm": "s3", "wrist": "s4"}[link]
            r.update(still=True, range=[r["u"], r["u"]], view=[.7, .66, .9],
                     detail=[side+"."+link, side+"."+motor, side+"."+motor+".hd"])
        if v.kind == "cable" and r["id"].endswith(".chain") and v.title == "Motor 6 to 5":
            r["pad"] = 1.33
        if v.kind == "overview" and v.title != "Exploded view":
            # Frame only the seated pose after the parts come together.
            r.pop("range", None)
            r["still"] = True
        if v.mark == "pitch":
            r.update(w=art.CAM, h=art.HEIGHT, frame=[.94, .82])
        tiles.append(Tile(v, pos, r))
    return tiles


def plan(args):
    result, jobs = {}, {}
    if not args.step:
        for item in json.loads((ROOT / "script.json").read_text())["catalogue"]:
            req = dict(key=item["key"], part=item["id"], w=900, h=660, grid=True, q=4)
            if item.get("ids"):
                req["ids"] = item["ids"]
                req["view"] = [.88, .41, 1]
            if item["file"] in ("head-camera.jpg", "wrist-camera.jpg"):
                req["view"] = [.37, 1, .58]
            if item["file"] == "wrist-camera-mount.jpg":
                req["view"] = [-.45, .95, -.87]
            if item["file"] in ("drive-horn.jpg", "idler-horn.jpg"):
                # The loose mesh alone cannot show which disc takes a screw.
                drive = item["file"] == "drive-horn.jpg"
                req = dict(key="cart", id="L.j1.horns", detail=["L.s1.hd" if drive else "L.s1.hi"],
                           view=[.55, 1 if drive else -1, .45], u=1, still=True, plain=True,
                           zoom=1.64, frame=[.95, .84], w=900, h=660, q=4)
            jobs[path_for(req)] = req
            result[Path("parts") / item["file"]] = req
    if args.parts_only:
        return result, jobs

    seen = {}
    for key, _, sections in films():
        for s in sections:
            name = s.step["id"]
            if args.step and not re.search(args.step, name):
                continue
            tiles = figure(s)
            signature = [tile.path for tile in tiles]
            base = (key.split("-")[0], name)
            if seen.get(base) == signature:
                continue
            seen[base] = signature
            file = re.sub("[^a-zA-Z0-9]+", "-", name) + ".jpg"
            result[Path("steps") / key / file] = tiles
            for tile in tiles:
                jobs[tile.path] = tile.req
    return result, jobs


def fit(text, w, size, weight):
    while size > 22 and art.width(text, art.font(size, weight)) > w:
        size -= 1
    face = art.font(size, weight)
    if art.width(text, face) > w:
        raise ValueError(f"Caption too long for {w} pixels — {text}")
    return face


def legend(tile, index, count):
    _, _, w, _ = tile.position
    shot = tile.shot
    title, note = shot.title, shot.note
    if shot.kind == "label":
        title, note = "Motor labels", "Verify each ID on its own"
    if "fixing" in tile.req and note:
        title, note = note, title
    panel = art.Paper(w, 106, "#F2F5F8")
    if count > 1:
        panel.text(26, 42, str(index + 1).zfill(2), art.mono(31), art.DARK_ORANGE)
        panel.box(88, 24, 2, 58, "#B8C7D2")
    x = 114 if count > 1 else 32
    panel.text(x, 18 if note else 40, title, fit(title, w - x - 20, 36, 675), art.INK)
    if note:
        panel.text(x, 65, note, fit(note, w - x - 20, 28, 500), "#314B61")
    return panel.finish().convert("RGB")


@lru_cache(maxsize=4)
def projected(mark, text):
    data = json.dumps({mark: json.loads(text)})
    return json.loads(sp.check_output(["node", "tools/studio/marks.mjs"], input=data, text=True))[mark]


def annotate(tile, image):
    v = tile.shot
    w, h = image.size
    if v.mark in ("pitch", "jumpers"):
        pos = projected(v.mark, json.dumps(tile.req))
        if v.mark == "pitch":
            ink = art.pitches(pos)
        else:
            x, y = pos
            paper = art.Paper(w, h, (0, 0, 0, 0))
            bx, by = min(w-232, x+110), max(24, y-118)
            paper.line([(x,y), (bx,by+31)], art.WHITE, 9)
            paper.line([(x,y), (bx,by+31)], art.INK, 4)
            paper.circle(x, y, 9, art.WHITE)
            paper.circle(x, y, 6, art.ORANGE)
            paper.box(bx, by, 210, 62, art.INK, 10)
            paper.text(bx+105, by+21, "Both on B", art.font(30, 640), art.WHITE, "center")
            ink = paper.finish()
        image.paste(ink, (0,0), ink)
    if v.mark in ("bus", "voltage"):
        im = art.bus_map() if v.mark == "bus" else art.rating()
        r = min(1, (w - 50) / im.width)
        im = im.resize((round(im.width * r), round(im.height * r)), Image.Resampling.LANCZOS)
        image.paste(im, ((w-im.width)//2, h-im.height-9), im)
    return image


def montage(tiles):
    out = Image.new("RGB", (1800, 1200), "white")
    for i, t in enumerate(tiles):
        x, y, w, h = t.position
        with Image.open(t.path) as file:
            image = annotate(t, file.convert("RGB"))
        if t.shot.mark == "pitch":
            # The projection of both datums is shared with the film.
            # Preserve that exact aspect and give the warning its own column.
            size = round(image.width * h / image.height)
            image = image.resize((size,h), Image.Resampling.LANCZOS)
            p = art.Paper(w-size, h)
            p.text(68, 126, "CHECK THE FIT", art.mono(40), art.ORANGE)
            p.text(65, 226, "2.0 mm", art.display(105))
            p.text(68, 341, "difference in spacing", art.font(41, 540))
            p.box(68, 454, w-size-136, 3, art.RULE)
            for j, line in enumerate(["Compare the centres", "on your own parts.", "", "If they differ, stop.", "Use a matched pair.", "Do not drill or force", "the pieces together."]):
                p.text(68, 534 + j*60, line, art.font(39, 490), art.TEXT if j != 3 else art.GOLD)
            out.paste(p.finish(), (size,0))
        out.paste(image, (x,y))
        out.paste(legend(t, i, len(tiles)), (x, y+h))
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=Path("docs"))
    p.add_argument("--step", help="only step IDs matching this regex, omit the catalogue")
    p.add_argument("--parts-only", action="store_true")
    p.add_argument("--plan", action="store_true", help="check every caption without rendering")
    args = p.parse_args()
    result, jobs = plan(args)
    print(f"{len(result)} pictures, {len(jobs)} unique angles")
    if not result:
        raise SystemExit("No matching pictures")
    if args.plan:
        for tiles in result.values():
            if isinstance(tiles, list):
                for i, t in enumerate(tiles):
                    legend(t, i, len(tiles))
        return
    render(jobs, batch=90)
    written = {}
    for path, entry in result.items():
        out = args.out / path
        out.parent.mkdir(parents=True, exist_ok=True)
        key = tuple(t.path for t in entry) if isinstance(entry, list) else path_for(entry)
        if key in written:
            out.write_bytes(written[key].read_bytes())
            continue
        if isinstance(entry, list):
            image = montage(entry)
        else:
            with Image.open(key) as original:
                image = original.copy()
        image.save(out, quality=94, optimize=True, subsampling=0)
        written[key] = out
    print(f"Wrote {len(result)} pictures under {args.out}")


if __name__ == "__main__":
    main()
