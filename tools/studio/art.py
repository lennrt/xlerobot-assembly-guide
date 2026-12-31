"""Resolution-independent typesetting and annotations for the film.

These layers are static for a camera setup. The RGB scene runs under them.
The UI and the films use the same three local, licensed typefaces.
"""
from __future__ import annotations
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import math
import re

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

from story import PANEL, WIDTH, HEIGHT, CAM, FPS

SS = 2
EDGE = 72
SPACE = PANEL - 2 * EDGE
INK = "#101F30"
TEXT = "#F7FAFE"
MUTED = "#B4C5D6"
PAPER = "#F8FAFC"
ORANGE = "#FF8747"
DARK_ORANGE = "#A13A09"
RULE = "#35465A"
GOLD = "#FFD1A0"
WHITE = "#FFFFFF"


@lru_cache(maxsize=None)
def font_bytes(name):
    face = TTFont(Path("vendor/fonts") / f"{name}.woff2")
    face.flavor = None
    target = BytesIO()
    face.save(target)
    return target.getvalue()


@lru_cache(maxsize=None)
def font(size, weight=450, family="inter"):
    face = ImageFont.truetype(BytesIO(font_bytes(family)), round(size * SS))
    if family != "ibm-plex-mono":
        face.set_variation_by_axes([int(weight)])
    return face


def display(size, w=700):
    return font(size, w, "space-grotesk")


def mono(size):
    return font(size, 400, "ibm-plex-mono")


@lru_cache(maxsize=16384)
def width(text, face):
    return face.getlength(text) / SS


def wrap(text, face, limit, balanced=False):
    if not text:
        return []
    # Keep a dimension, motor number or compound token on one line.
    words = re.sub(r"(\d) (mm|V|×)\b|\b(motor|ID|step) (?=\d)", lambda m: m[0].replace(" ", "\u00a0"), text)
    words = words.replace(" × ", "\u00a0×\u00a0").split(" ")
    n = len(words)
    lines = [[] for _ in range(n + 1)]
    cost = [math.inf] * n + [0]
    for i in range(n - 1, -1, -1):
        for j in range(i + 1, n + 1):
            line = " ".join(words[i:j]).replace("\u00a0", " ")
            used = width(line, face)
            if used > limit:
                break
            penalty = (1 - used / limit) ** 2
            if j == n and not balanced:
                penalty *= .16 if j - i <= 2 else .03
            if j != n and words[j-1].lower() in ("a", "an", "the", "to", "and", "or", "with", "both"):
                penalty += .08
            score = cost[j] + penalty + 1.0
            if score < cost[i]:
                lines[i] = [line] + lines[j]
                cost[i] = score
    if not lines[0]:
        raise ValueError("Line too wide " + text)
    return lines[0]


class Paper:
    def __init__(self, w, h, color=INK):
        self.size = w, h
        self.image = Image.new("RGBA", (w * SS, h * SS), color)
        self.d = ImageDraw.Draw(self.image)

    def text(self, x, y, s, f, color=TEXT, align="left"):
        if align == "right":
            x -= width(s, f)
        elif align == "center":
            x -= width(s, f) / 2
        if x < -.1 or x + width(s, f) > self.size[0] + .1:
            raise ValueError(f"{s} outside safe area")
        # Position using a baseline derived from the face's cap height.
        cap = -f.getbbox("H", anchor="ls")[1]
        self.d.text((round(SS*x), round(SS*y + cap)), s, fill=color, font=f, anchor="ls")

    def paragraph(self, x, y, lines, f, color, line_height):
        for line in lines:
            self.text(x, y, line, f, color)
            y += line_height
        return y

    def box(self, x, y, w, h, color, r=0, outline=None, stroke=1):
        self.d.rounded_rectangle((x*SS, y*SS, (x+w)*SS - 1, (y+h)*SS - 1),
                                 r*SS, color, outline, stroke*SS)

    def circle(self, x, y, r, color):
        self.d.ellipse(((x-r)*SS, (y-r)*SS, (x+r)*SS, (y+r)*SS), fill=color)

    def polygon(self, points, color):
        self.d.polygon([(round(x*SS), round(y*SS)) for x, y in points], color)

    def line(self, points, color, stroke=2):
        self.d.line([(round(x*SS), round(y*SS)) for x, y in points], fill=color, width=stroke*SS, joint="curve")

    def finish(self):
        return self.image.resize(self.size, Image.Resampling.LANCZOS)


def logo(p, x, y, size, white=TEXT):
    # A pivot and four links, in a 48 by 48 viewBox shared with the guide.
    def shape(points, color):
        p.polygon([(x+u*size/48, y+v*size/48) for u, v in points], color)
    shape([(1, 3), (15, 3), (47, 45), (33, 45)], white)
    shape([(33, 3), (47, 3), (15, 45), (1, 45)], ORANGE)
    p.circle(x+size/2, y+size/2, size*.178, ORANGE)
    p.circle(x+size/2, y+size/2, size*.079, INK)


def timecode(n):
    return f"{n // FPS // 60:d}:{n // FPS % 60:02d}"


def footer(p, step, label):
    p.text(EDGE, 1303, label, font(29, 560), MUTED)
    p.text(PANEL - EDGE, 1303, f"{step['index'] + 1:02} / {step['count']}", mono(28), TEXT, "right")
    p.box(EDGE, 1360, SPACE, 6, RULE, 2)
    p.box(EDGE, 1360, max(8, round(SPACE * (step["index"]+1) / step["count"])), 6, ORANGE, 2)


def masthead(p):
    logo(p, EDGE, 64, 58)
    p.text(EDGE+78, 79, "XLeRobot", display(43), TEXT)
    p.text(EDGE+292, 86, "0.4.0", mono(29), MUTED)
    p.text(PANEL-EDGE, 85, "UNOFFICIAL GUIDE", mono(25), MUTED, "right")
    p.box(EDGE, 171, SPACE, 2, RULE)


def intro(step, film, total, poster=False):
    p = Paper(PANEL, HEIGHT)
    logo(p, EDGE, 67, 69)
    p.text(EDGE + 94, 92, "UNOFFICIAL ASSEMBLY GUIDE", mono(30), TEXT)
    p.text(EDGE+94, 144, "By Lennart Rudolph · @lennrt · Apache 2.0", font(27, 480), MUTED)
    p.box(EDGE, 213, SPACE, 2, RULE)
    p.text(EDGE, 323, "TWO-WHEEL SERVO KIT", mono(33), ORANGE)
    p.text(EDGE-6, 416, "XLeRobot", display(150))
    p.text(EDGE, 573, "0.4.0", display(104), MUTED)
    if step.get("closing"):
        face = font(46, 520)
        y = p.paragraph(EDGE, 789, wrap(step["copy"], face, SPACE), face, TEXT, 63)
        p.box(EDGE, y + 29, 70, 5, ORANGE)
        p.text(EDGE, y + 95, "github.com/agent-lennrt/", mono(35), MUTED)
        p.text(EDGE, y + 151, "xlerobot-assembly-guide", mono(35))
    elif poster:
        p.text(EDGE, 824, "With RÅSKOG cart" if film["variant"] == "cart" else "Bench build", display(66))
        p.text(EDGE, 924, "Arms as loose parts" if film["arms"] == "loose" else "Arms preassembled",
               font(48, 520), MUTED)
        p.box(EDGE, 1194, SPACE, 2, RULE)
        p.text(EDGE, 1275, f"{step['count']} steps", font(38, 600))
        p.text(PANEL-EDGE, 1276, f"{timecode(total)}  /  1440p", mono(36), ORANGE, "right")
    else:
        body = font(45, 500)
        y = p.paragraph(EDGE, 794, wrap(step["copy"], body, SPACE), body, TEXT, 60)
        p.box(EDGE, y+24, 70, 5, ORANGE)
        info = font(36)
        y = p.paragraph(EDGE, y+75, wrap(step["tip"], info, SPACE), info, MUTED, 49)
        if y > 1280:
            raise ValueError("Intro text overflow")
        footer(p, step, film["label"])
    return p.finish().convert("RGB")


@lru_cache(maxsize=1024)
def typeset(title, copy, warning, tip, hardware):
    """Balance heading lines, preserving a generous minimum for the body."""
    for size in range(44, 30, -1):
        big = display(min(77, size * 1.79))
        body = font(size, 460)
        small = font(max(32, size - 5), 470)
        head = wrap(title, big, SPACE, balanced=True)
        if len(head) > 3:
            continue
        lines = wrap(copy, body, SPACE)
        note = wrap(tip, small, SPACE)
        caution = wrap(warning, small, SPACE - 66)
        hl, bl, sl = round(size * 1.93), round(size * 1.35), round(small.size / SS * 1.34)
        height = len(head)*hl + 38 + len(lines)*bl
        if note:
            height += 33 + len(note)*sl
        if caution:
            height += 38 + len(caution)*sl + 41
        if height <= (728 if hardware else 924):
            return head, lines, note, caution, big, body, small, hl, bl, sl, height
    raise ValueError("Overflow in " + title)


def panel(st, film, total=0, poster=False):
    if st["id"] == "o.intro":
        return intro(st, film, total, poster)
    p = Paper(PANEL, HEIGHT)
    masthead(p)
    head, lines, note, warning, big, body, small, hl, bl, sl, block = typeset(
        st["title"], st["copy"], st["warning"], st.get("tip") or "", bool(st["hardware"]))
    p.text(EDGE, 235, st["number"], mono(35), ORANGE)
    x = EDGE + width(st["number"], mono(35)) + 30
    p.box(x, 231, 2, 35, "#506478")
    chapter = st["chapter"]
    if st["group"] and st["group"] != chapter:
        chapter += "  /  " + st["group"]
    size = 33
    while width(chapter, font(size, 590)) > PANEL - EDGE - x - 26:
        size -= 1
    p.text(x + 28, 237, chapter, font(size, 590), MUTED)
    y = 323
    y = p.paragraph(EDGE - 2, y, head, big, TEXT, hl) + 38
    y = p.paragraph(EDGE, y, lines, body, "#E7EEF6", bl)
    if note:
        y = p.paragraph(EDGE, y+33, note, small, MUTED, sl)
    if warning:
        y += 38
        p.box(EDGE, y-7, SPACE, len(warning)*sl+41, "#322E2F", 12)
        p.box(EDGE, y-7, 6, len(warning)*sl+41, ORANGE, 3)
        y = p.paragraph(EDGE + 34, y+20, warning, small, GOLD, sl) + 14
    if y > (1053 if st['hardware'] else 1250):
        raise ValueError(f"Type area {st['id']} at {y}")
    if st["hardware"]:
        y = 1128
        p.box(EDGE, y-38, SPACE, 2, RULE)
        p.text(EDGE, y, "HARDWARE THIS STEP", mono(25), MUTED)
        items = "   /   ".join(f"{n} × {label}" for label, n in st["hardware"])
        fs = 40
        while width(items, font(fs, 620)) > SPACE:
            fs -= 1
        p.text(EDGE, y+54, items, font(fs, 620), TEXT)
    footer(p, st, film["label"])
    return p.finish().convert("RGB")



def landmarks(sections):
    import subprocess
    import json
    jobs = {v.mark: v.at(0) for section in sections for v in section.shots if v.mark in ("pitch", "jumpers")}
    if not jobs:
        return {}
    result = subprocess.check_output(["node", "tools/studio/marks.mjs"], input=json.dumps(jobs), text=True)
    return json.loads(result)


def band(shot, number, count):
    """Tool, active face and action count. Clear the centre of the view."""
    face = font(39, 650)
    info = font(29, 510)
    value = max(width(shot.title, face), width(shot.note, info))
    inset = 148 if count > 1 else 31
    w = math.ceil(value) + inset + 33
    p = Paper(w, 119, (0, 0, 0, 0))
    p.box(0, 0, w, 119, (255, 255, 255, 245), 15, "#D3DEE7", 2)
    if count > 1:
        p.text(64, 47, f"{number}/{count}", mono(33), DARK_ORANGE, "center")
        p.box(119, 22, 2, 75, "#D5DEE8")
    p.text(inset, 24 if shot.note else 45, shot.title, face, INK)
    if shot.note:
        p.text(inset, 74, shot.note, info, "#425467")
    return p.finish()


def flag():
    p = Paper(292, 79, (0, 0, 0, 0))
    p.box(0, 0, 292, 79, "#FFF0D8", 13, "#E7B572", 2)
    p.polygon([(23, 56), (43, 20), (63, 56)], "#9A420C")
    p.box(41, 32, 4, 11, "#FFF0D8", 1)
    p.circle(43, 49, 2.1, "#FFF0D8")
    p.text(81, 29, "VERIFY FIT", mono(30), "#783208")
    return p.finish()


def bus_map():
    p = Paper(1400, 116, (0, 0, 0, 0))
    for i, (name, ids, color) in enumerate([
        ("LEFT BOARD", "1 – 6   +   7, 8", "#53C0F7"),
        ("RIGHT BOARD", "1 – 6   +   9, 10", ORANGE)
    ]):
        x = i * 710
        p.box(x, 0, 690, 116, INK, 16)
        p.box(x+24, 25, 7, 66, color, 3)
        p.text(x+60, 47, name, mono(28), color)
        p.text(x+645, 44, ids, font(36, 570), TEXT, "right")
    return p.finish()


def rating():
    p = Paper(1210, 106, (0, 0, 0, 0))
    p.box(0, 0, 1210, 106, INK, 16)
    p.text(44, 39, "7.4 V motor", font(39, 650), GOLD)
    p.text(1166, 39, "Never connect to a 12 V supply", font(39, 540), WHITE, "right")
    return p.finish()


def pitches(positions):
    p = Paper(CAM, HEIGHT, (0, 0, 0, 0))
    for i, item in enumerate(positions):
        (x, a), (_, b) = sorted(item["points"], key=lambda pt: pt[1])
        dx = x + (-137 if i else 137)
        c = "#0A5698" if i == 0 else "#AB3909"
        for sign, y in [(1, a), (-1, b)]:
            p.line([(x, y), (dx + (18 if i == 0 else -18), y)], "white", 8)
            p.line([(x, y), (dx + (18 if i == 0 else -18), y)], c, 4)
            p.circle(x, y, 14, WHITE)
            p.circle(x, y, 9, c)
            p.polygon([(dx, y), (dx-10, y + 23*sign), (dx+10, y + 23*sign)], c)
        p.line([(dx, a+12), (dx, b-12)], c, 5)
        label = item["label"]
        f = font(38, 640)
        center = 684 if i else 248
        w = math.ceil(width(label, f)) + 63
        p.line([(dx, a-18), (dx, 702)], c, 3)
        p.box(center - w//2, 608, w, 94, c, 13)
        p.text(center, 640, label, f, WHITE, "center")
    return p.finish()


def jumpers(pos):
    p = Paper(CAM, HEIGHT, (0, 0, 0, 0))
    x, y = pos
    points = [(x+41, y-37), (x+178, y-159), (x+253, y-159)]
    p.line(points, WHITE, 12)
    p.line(points, INK, 5)
    p.circle(*points[0], 13, WHITE)
    p.circle(*points[0], 9, ORANGE)
    p.box(x+238, y-204, 356, 90, INK, 15)
    p.text(x+416, y-172, "Both on B", font(39, 620), WHITE, "center")
    return p.finish()


class Layers:
    def __init__(self, section, index, points):
        v = section.shots[index]
        self.overlays = []

        def place(image, x=0, y=0):
            bbox = image.getbbox()
            cropped = image.crop(bbox)
            self.overlays.append((cropped.convert("RGB"), (bbox[0]+x, bbox[1]+y), cropped.getchannel("A")))

        if v.kind != "hero":
            plate = band(v, index+1, len(section.shots))
            place(plate, 52, 47)
            if section.step["verify"]:
                if plate.width + 420 > CAM:
                    raise ValueError("Phase label too wide")
                place(flag(), CAM-344, 49)
        if v.mark == "bus":
            place(bus_map(), (CAM-1400)//2, HEIGHT-173)
        if v.mark == "voltage":
            place(rating(), (CAM-1210)//2, HEIGHT-173)
        if v.mark == "pitch":
            place(pitches(points["pitch"]))
        if v.mark == "jumpers":
            place(jumpers(points["jumpers"]))

    def paint(self, scene):
        for im, xy, mask in self.overlays:
            scene.paste(im, xy, mask)
        return scene


def compose(sidebar, image, layers=None):
    result = Image.new("RGB", (WIDTH, HEIGHT))
    result.paste(sidebar)
    if layers:
        layers.paint(image)
    result.paste(image, (PANEL, 0))
    return result
