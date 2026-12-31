"""Edit the four films from the workbench timeline and measured speech.

The unit of time is one frame. Every view is either a frozen pose or a sampled
interval of the original joint, fastener, wire and part animation. Read time
adds holds on either side, never a speed-up to catch up with the narration.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import json
import math
import re

ROOT = Path("build/studio")
FPS = 30
RATE = 24000
WIDTH, HEIGHT = 2560, 1440
PANEL = 896
MAT = [0.94, 0.82]
CAM = WIDTH - PANEL
STEP = RATE // FPS


def frames(seconds):
    return round(seconds * FPS)


def smooth(u):
    return u * u * (3 - 2 * u)


def scene_key(st):
    # Bench work is common to both platforms. After the wrist cameras are
    # fitted the installed parts are the same for both arm options.
    name, key = st["id"], st["key"]
    if name.startswith(("L.", "R.", "h.", "t.", "w.", "c.", "m.")):
        return "cart"
    if name.startswith("a."):
        return "cart-assembled"
    if name.startswith(("b.", "f.", "x.")) or name == "o.intro":
        return key.split("-")[0]
    if name == "p.bus":
        return "cart"
    if name.startswith("p.") and name != "p.kit":
        return "cart-assembled" if "assembled" in key else "cart"
    return key


@dataclass
class Shot:
    request: dict
    title: str
    note: str = ""
    motion: int = 0
    pre: int = 0
    post: int = 0
    orbit: tuple | None = None
    weight: float = 1.0
    mark: str = ""
    kind: str = "part"

    @property
    def length(self):
        return self.pre + max(1, self.motion) + self.post

    def at(self, i, w=CAM, h=HEIGHT, quality=None):
        u = i / max(1, self.motion - 1)
        req = {**self.request, "w": w, "h": h, "q": quality if quality is not None else (3 if self.motion else 4)}
        if self.orbit:
            a, b = self.orbit
            req["orbit"] = round(a + (b - a) * smooth(u), 8)
        if "range" in req:
            a, b = req["range"]
            req["u"] = round(a + (b - a) * u, 9)
        return req

    def poses(self):
        for i in range(max(1, self.motion)):
            yield self.at(i), 1 + (self.pre if i == 0 else 0) + (self.post if i >= self.motion - 1 else 0)


@dataclass
class Section:
    step: dict
    start: int
    shots: list[Shot]
    cues: list[dict] = field(default_factory=list)

    @property
    def length(self):
        return sum(s.length for s in self.shots)

    @property
    def end(self):
        return self.start + self.length


def shots(st):
    """Use cuts to change tools, sides and working distances."""
    name, actions, key = st["id"], st["steps"], scene_key(st)
    result = []
    base = dict(key=key, id=name, frame=MAT)

    def still(title, note="", *, sec=0, orbit=None, weight=1, kind="inspect", mark="", **camera):
        r = {**base, "still": True, "plain": True, **camera}
        shot = Shot(r, title, note, frames(sec), frames(.18), frames(.35), orbit, weight, mark, kind)
        result.append(shot)
        return shot

    def detail(title, ids, view, note="", **kwargs):
        return still(title, note, detail=ids.split(), view=view, **kwargs)

    def motion(first, last, title, note="", *, sec=None, weight=1, kind="part", **camera):
        a = actions[first]["a"] + .000002
        b = max(t["b"] for t in actions[first:last + 1]) - .000002
        if not a < b:
            raise ValueError((name, first, last))
        r = {**base, "range": [round(a, 9), round(b, 9)], **camera}
        secs = sec or (b - a) * st["duration"]
        shot = Shot(r, title, note, frames(secs), frames(.18), frames(.36), None, weight, "", kind)
        result.append(shot)
        return shot

    def wheel(side):
        return "W" + side + ".wheel W" + side + ".cap W" + side + ".mount"

    kit = key.startswith("kit")
    # Introduce the scale, working end of the arm and source of traction.
    if name == "o.intro":
        greeting = motion(1, len(actions)-1, "Say hello", "Two-wheel servo kit", greeting=True,
                          sec=st["duration"], weight=2, kind="hero", frame=[.94, .92])
        # Use the last few seconds of the settled pose for the pull-back.
        greeting.request["range"] = [.000002, 1]
        detail("Wrist camera", "L.cam L.gripper L.jaw L.s6", [1, .5, .65], "SO-101 follower arm",
               sec=2.86, orbit=(-.18, .21), kind="hero")
        detail("Left drive", wheel("L"), [.85, .28, .47], "W9  /  127 mm wheel",
               sec=2.86, orbit=(.18, -.21), kind="hero")
        still("XLeRobot 0.4.0", "Ready for inspection", view="frontLeft", kind="hero", pad=1.04, frame=[.94, .92])
    elif name == "o.explode":
        motion(0, 0, "Exploded view", "Assembly relationships", sec=4.6, kind="overview", pad=1.05)
    elif name in ("o.done", "o.doneKit"):
        motion(0, 0, "Assembled view", "Separate modules" if kit else "Drive wheels at the front",
               sec=2.9, kind="overview", pad=1.05)
        motion(1, len(actions) - 1, "View from behind", "Robot’s left on screen left",
               view=[.04, .37, -1], kind="overview", pad=1.04)
    elif name == "o.layout":
        still("Parts layout", "Hardware shown as samples", kind="overview")
    elif name == "p.kit":
        built = "assembled" in key
        motors = "H.s7 H.s8 WL.s9 WR.s10"
        if not built:
            motors += " " + " ".join(f"{s}.s{i}" for s in "LR" for i in range(1, 7))
        detail("Servo inventory", motors, "top", "4 loose motors" if built else "16 motors")
        detail("Three cameras", "L.cam R.cam H.cam", [.18, 1, .39], "Check board size and brackets", isolate=True)
        if built:
            still("Two assembled arms", "Check the installed hardware", view=[.41, .73, 1], id="a.check")
        else:
            detail("Left arm prints", "L.base L.baseHolder L.shoulder L.plate L.upper L.forearm L.wrist L.gripper L.jaw L.camMount",
                   "top", "Check the right set as well")
    elif name == "p.tools":
        still("Hand tools", "Match the fastener heads")
        detail("Select a driver", "X.screwdriver X.hexKey", [.01, 1, .44], "Phillips and 2.5 mm hex", isolate=True)
    elif name == "p.rating":
        still("Servo supplies", "Illustration only  /  Read the actual labels", view=[.22, 1, -.23])
        still("Check the rated voltage", "Use only matched equipment", id="p.isolate", mark="voltage")
    elif name == "p.isolate":
        still("One motor only", "Power and USB disconnected", u=0)
        detail("Jumper pair", "L.board", [.26, 1, .25], "Waveshare  /  Both on B", mark="jumpers", u=0)
        still("One motor only", "H7 example  /  Power off", sec=2.14, kind="cable", range=[.21, .79], plain=False)
        still("Check orientation", "Match the markings at both ends", view=[-.34, 1, .48])
        still("Keep the bus isolated", "One motor at a time", view=[.05, 1, .08])
    elif name == "p.label":
        for i, act in enumerate(actions):
            parts = act["parts"]
            tag = {"L": "L1 – L6", "R": "R1 – R6", "H": "H7 · H8", "W": "W9 · W10"}[parts[0][0]]
            if len(parts) == 4:
                tag += " · W9 · W10"
            motion(i, i, tag, "Motor labels", sec=1.3, kind="label", plain=True)
    elif name == "p.ids":
        still("Program individually", "H7 example  /  One motor only", id="p.isolate", weight=1.2)
        still("Confirm each ID", "Write  /  Read back  /  Disconnect")
    elif name == "p.bus":
        still("Two independent buses", "Check the labels on each controller", mark="bus")
    elif name == "b.compute":
        still("Support the modules", "Secure the base  /  Raise both tyres", u=0,
              detail=["L.base", "H.cam", "H.bracket", "R.base", "WL.wheel", "WR.wheel", "L.jaw", "R.jaw"], pad=1.4)
        build_shots(st, actions, motion, still, detail)
    elif name in ("L.base", "R.base"):
        still("Arm base", "Clear the pocket", sec=3.3, orbit=(-.23, .22))
        still("Pre-fit one 3-pin lead", "Example  /  Leave one end free", lead=name[0])
    elif name.endswith(".chain"):
        side = name[0]
        front = [side + "." + p for p in ("gripper", "s6", "s5", "s4", "s3", "forearm")]
        back = [side + "." + p for p in ("s3", "s2", "s1", "board", "upper", "base")]
        for i, a in enumerate(actions):
            n = 6 - i
            to = str(n - 1) if n > 1 else "board"
            motion(i, i, f"Motor {n} to {to}", f"{side}  /  3-pin lead", sec=1.38,
                   view=([-.99, -.32, -.37] if i == 0 else [1, .22, -.18] if i < 3 else
                         [-.26, .69, -1] if i == 5 else [1, .19, -.46]),
                   detail=([side + "." + p for p in ("s6", "s5", "wrist")] if i == 0 else
                           [side + "." + p for p in ("s1", "board", "base")] if i == 5 else
                           front if i < 3 else back), kind="cable")
        still("Complete chain", "Keep one board socket free", weight=2, view="right")
    elif name == "a.inspect":
        for side, title in [("L", "Left"), ("R", "Right")]:
            detail(title + " camera", f"{side}.cam {side}.gripper {side}.camMount", [.72, .49, 1], "Lens towards the fingertips")
    elif name == "a.check":
        motion(2, 5, "Both arms", "Power off", sec=3.3, kind="inspect")
        detail("Controller ports", "L.board R.board", "rear", "One board per arm")
    elif name.endswith(".done"):
        motion(0, 2, "Range check", "Watch the cables", sec=4.6, kind="inspect")
        still("Neutral pose", "Power off", view=[1, .24, .08])
    elif name == "h.link":
        motion(0, 0, "H7 to H8", "3-pin lead", sec=2.1, kind="cable")
        motion(1, 3, "Pan and tilt", "Check cable slack", sec=3.7, kind="inspect")
    elif name == "t.turn":
        still("Mounting check", "Both boards towards the back", view=[.03, 1, -.29])
        detail("Rear access", "L.board R.board T.center", "rear")
    elif name in ("w.check", "w.right.check"):
        side = "L" if name == "w.check" else "R"
        sign = 1 if side == "L" else -1
        still("Cap and tyre", "Check the running gap", sec=3.3, orbit=(-.47 * sign, .48 * sign))
        detail("Axle check", wheel(side), [.03 * sign, .2, 1], "Check for rubbing")
    elif name == "c.fit":
        still("Compare hole centres", "Reference CAD  /  Check before fitting", mark="pitch", view=[0, 1, .001])
    elif name == "m.mesh":
        still("Cable path", "Protect each edge")
        detail("Rim clearance", "C.clamp4", "rearRight", "Secure the cables")
    elif name == "x.clear":
        motion(0, len(actions) - 1, "Cable clearance", "Power off", sec=5.4, kind="inspect",
               detail=["L.cam", "R.cam", "H.neck", "L.board", "R.board", "H.bracket", "L.jaw", "R.jaw"],
               view=[1, .48, .67])
        detail("Strain relief", "L.s5 L.s4 L.s3 L.cam", [1, .4, -.1], "Leave a loop at moving joints")
    elif name == "f.check":
        still("Secure the base", "Support the arms")
        detail("Raise both tyres", wheel("L"), [.49, .12, 1], "Schematic test support", pad=1.38)
        detail("Right drive", wheel("R"), [-.49, .12, 1], "Keep hands clear", pad=1.38)
    elif name == "f.read":
        detail("Controller check", "L.board R.board T.center", "rear", "Scan each bus separately", mark="bus")
        still("Check the ID lists", "Power off before tracing a fault", id="p.bus", key="cart", mark="bus")
    elif name == "f.calibrate":
        still("Two-wheel profile", "Use the matching software instructions")
        detail("Arms and head", "L.cam R.cam H.bracket L.base R.base H.cam", "frontRight", "Save the calibration")
    elif name == "f.focus":
        detail("Head camera", "H.cam H.bracket", [.38, .16, 1], "Target ahead")
        for side, title in [("L", "Left"), ("R", "Right")]:
            detail(title + " wrist", f"{side}.cam {side}.gripper {side}.jaw", [.31, .23, 1], "Target between fingertips")
    elif name == "f.test":
        still("Test setup", "Drives raised  /  Reach clear", id="f.check")
        for i, side, label in [(0, "L", "Left"), (2, "R", "Right")]:
            motion(i, i + 1, label + " gripper", "Minimum speed", detail=[f"{side}.gripper", f"{side}.jaw"],
                   view=[1, .34, .52], kind="inspect")
        motion(4, 5, "Head pan", "Check direction", detail=["H.cam", "H.bracket", "H.s7"], view="front", kind="inspect")
        for i, side, label in [(6, "L", "W9  /  Left"), (7, "R", "W10  /  Right")]:
            motion(i, i, label, "Tyre clear of the surface", view=[.83 if i == 6 else -.83, .1, .84],
                   detail=wheel(side).split(), sec=1.8, pad=1.38, kind="inspect")
    elif name in ("f.cart", "f.kit"):
        still("Power down", "Keep the platform secure", view="rearRight", weight=.6)
        still("Bench build complete" if kit else "Cart build complete", "XLeRobot 0.4.0",
              sec=6.6, orbit=(-.24, .84), pad=1.04, weight=2.0, kind="hero", frame=[.94, .92])
    else:
        build_shots(st, actions, motion, still, detail)

    if not result:
        raise ValueError("No views for " + name)
    return result


LEADS = {
    "H.c7": ("Left board to H7", "3-pin lead"),
    "W.c10": ("Right board to W10", "Long 3-pin lead"),
    "W.c9": ("W10 to W9", "Cross-link  /  3-pin lead"),
    "usb.L": ("Left board to host", "USB data"),
    "usb.R": ("Right board to host", "USB data"),
    "cam.L": ("Left wrist to hub", "USB camera"),
    "cam.R": ("Right wrist to hub", "USB camera"),
    "cam.H": ("Head camera to hub", "USB camera"),
    "usb.hub": ("Hub to host", "USB data"),
    "pwr.L": ("Left supply to left board", "DC  /  Mains disconnected"),
    "pwr.R": ("Right supply to right board", "DC  /  Mains disconnected"),
}

ATTACH = {
    "head": "Pan and tilt unit", "L": "Left arm", "R": "Right arm", "top": "Upper assembly",
    "WL": "W9  /  Left drive", "WR": "W10  /  Right drive",
}


def build_shots(st, actions, move, still, detail):
    name = st["id"]
    kit = st["key"].startswith("kit")
    for i, a in enumerate(actions):
        op = a["type"]
        fix = a["fixing"]
        if fix is not None:
            if fix < 0:
                raise ValueError(f"Missing hardware for {name}")
            f = st["fixings"][fix]
            label = f"{f['action']}  {f['count']}  ·  {f['label']}"
            move(i, i, label, f["face"], fixing=fix, kind="hardware",
                 sec=max((a["b"] - a["a"]) * st["duration"], 1.4 + .16 * (f["count"] - 1)))
        elif op == "place":
            parts = a["parts"]
            part = parts if isinstance(parts, str) else parts[0]
            title = a["names"][0]
            if part == "P.psu1":
                title = "Both servo supplies"
            if part == "E.pi":
                title = "Computer and hub"
            if part == "C.castor.rl":
                title = "Rear castors"
            if part.startswith("C.clamp"):
                title = "Both end clamps"
            if part == "T.tableL":
                title = "Turntables"
            if not a.get("offset"):
                still(title, "Identify the part", u=a["b"] - .000002, detail=[part], weight=.58 if len(actions) > 1 else 1)
            elif part.endswith((".hi", ".hd")):
                motor = part[:-3]
                n = int(motor.split(".s")[-1])
                idler = part.endswith(".hi")
                opt = {}
                v = {1: [.54, 1, .5], 2: [-1, .44, .38], 3: [-1, .36, .5], 4: [-1, .44, .5],
                     5: [.62, .37, 1], 6: [1, .49, .26], 7: [.45, .94, .58], 8: [1, .36, .56],
                     9: [1, .44, .55], 10: [-1, .44, .55]}[n]
                if idler:
                    v = [.88, -.77, .33] if n == 1 else [-v[0], v[1], v[2]]
                opt.update(detail=[motor, part], view=v)
                move(i, i, "Idler horn" if idler else "Drive horn",
                     "Free side  /  No centre screw" if idler else "Splined shaft", sec=1.62, **opt)
            elif a.get("hover") and part != "T.tableL":
                # The loose drive body approaches its pocket. The actual
                # insertion happens in a later step with its horns fitted.
                if ".s" in part:
                    continue
                angle = {"view": [.28 if part.startswith("WL") else -.28, .93, -1],
                         "detail": [part, part[:2] + ".mount"]} if part.endswith(".clip") else {}
                move(i, i, title, "Hold clear", sec=1.23, **angle)
            else:
                camera = {}
                if name == "c.castors":
                    camera["view"] = [.05, -.47, .89]
                if name == "t.tables":
                    camera["view"] = [.27, -1, .26]
                if name.startswith("m."):
                    camera["view"] = [.17, .44, -1]
                move(i, i, title, "", sec=3.2 if name.startswith("m.") else 1.9, **camera)
        elif op == "attach" and a["frame"] in ATTACH:
            move(i, i, ATTACH[a["frame"]], "Align before lowering" if a["frame"] in ("L", "R", "top") else "",
                 sec=2.5 if name != "m.top" else 3.3, weight=1.4)
        elif op == "seat":
            part = a["parts"]
            if name == "t.index":
                move(i, i, "Seat the discs", "Wider holes to the rear", view=[.07, 1, .25], sec=2.1)
            elif isinstance(part, str) and part.endswith(".clip"):
                move(i, i, "Seat the clip", "Check both retainers", sec=1.5,
                     detail=[part, part[:2] + ".mount"], view=[.04 if part.startswith("WL") else -.04, 1, -.34])
            else:
                title = "Seat the wrist" if part.endswith("wrist") else "Seat motor " + part[-1]
                move(i, i, title, "Check the lead", sec=1.9, weight=1.3,
                     **({"view": "frontRight" if name.endswith("L") else "frontLeft"} if name.startswith("a.") else {}))
        elif op == "cable":
            cable = a["id"]
            if cable in LEADS:
                cameras = {"x.usb": [.07, 1, -.21], "x.power": [.19, 1, .59], "x.axle": [.13, 1, .46]}
                angle = {"view": cameras[name]} if kit and name in cameras else {}
                move(i, i, *LEADS[cable], kind="cable", sec=3.3 if len(actions) == 1 else 2.55, weight=1.6, **angle)
            else:
                reconnect = "nuts" in name
                move(i, i, ("Reconnect" if reconnect else "Disconnect") + " motor 6", "3-pin lead",
                     sec=1.5, kind="cable", pad=1.4,
                     view=[-.76, -.49, -.62] if name[-1] == "L" else [-.98, -.49, .014],
                     detail=[name[-1]+"."+p for p in ("s6", "s5", "wrist")])
        elif op == "lift":
            move(i, i, "Motor 6 and jaw", "Support both parts", sec=2.0, view="frontRight" if name.endswith('L') else 'frontLeft')
        elif op == "bench" and a["frame"] == "cart":
            move(i, i, "Support the cart", "Get help to turn the cart", sec=3.3, kind="inspect",
                 view=[.86, .44, .55], detail=["C.frame", "C.tray0", "C.tray2", "C.postsA", "C.postsB", "WL.wheel", "WR.wheel"])
        elif op == "joint" and name == "t.index" and i == 1:
            move(1, 3, "Check the index holes", "Return to the forward position", view=[.07, 1, .25], sec=3.8)
        elif op not in ("bench", "attach", "joint", "wait"):
            raise ValueError((name, op))

    # Return from a close-up to the finished relationship. For long cable
    # runs show the receiving socket at a useful scale after tracing the path.
    if name.endswith(".j1.shoulder"):
        still("Neutral position", "Check alignment before tightening", view=[.41, .54, 1])
    elif name == "x.head":
        detail("H7 and H8", "H.gimbalBase H.gimbalYaw H.s8", "rearLeft", "Check the pan loop", plain=False)
    elif name == "x.wheels":
        detail("W10", "WR.mount WR.s10", "rearRight" if kit else [1, -.39, -.76], "Keep one socket free", plain=False)
    elif name == "x.axle":
        detail("W9", "WL.mount WL.s9", "rearLeft" if kit else [-1, -.39, -.76], "Secure the cross-link", plain=False)
    elif name in ("x.usb", "x.cams", "x.hub"):
        title = "Host connections" if name == "x.usb" else "Hub connections"
        detail(title, "E.hub E.pi", [0.2, 1, .31] if kit else [-.22, .77, -1], "USB data cables", plain=False, pad=1.4)
    elif name == "x.power":
        detail("DC inputs", "L.board R.board", "rear", "Check polarity", plain=False)
    elif name == "c.stand":
        detail("Contact points", "WL.wheel WR.wheel C.castor.rl C.castor.rr", [.6, .17, 1], "Level floor")
    elif name in ("c.trays", "c.middle", "c.upper"):
        i = ["c.trays", "c.middle", "c.upper"].index(name)
        detail("Clamp plate", "C.clamp" + str(i * 2), [1, .46, .27], "Repeat on the other end", pad=1.6)
    elif name in ("m.compute", "m.power"):
        power = name.endswith("power")
        detail("Servo supplies" if power else "Host and hub", "P.psu1 P.psu2" if power else "E.pi E.hub",
               [-.22, .77, -1], "Allow ventilation", pad=1.33)
    elif name == "m.top":
        detail("Base retention", "C.tray2 T.baseL T.baseR", [.43, .38, 1], "Placement only  /  Verify with kit")
    elif name == "b.compute":
        still("Bench layout", "Secure each module", weight=1.8)
    elif name.endswith(".cam") or name in ("a.camL", "a.camR"):
        side = name[-1] if name.startswith("a.") else name[0]
        ids = "H.bracket H.cam" if side == "h" else f"{side}.cam {side}.gripper {side}.jaw"
        detail("Lens direction", ids, [.58, .37, 1], "Check cable clearance")
    elif name in ("t.armL", "t.armR"):
        side = name[-1]
        detail("Check the fit", f"{side}.base T.table{side}", "rearRight" if side == "L" else "rearLeft",
               "Seated ribs  /  Board at the back")
    elif name.endswith(".board"):
        side = name[0]
        detail("Controller access", f"{side}.board {side}.plate", [.15, .75, -1], "Both jumpers on B")
    elif name in ("t.neck", "t.head", "t.centre", "t.join", "h.tilt", "h.seat", "h.bracket",
                  "w.motor", "w.right", "w.wheel", "w.right.wheel", "c.wheelL", "c.wheelR"):
        still("Check the fit", "Compare with your hardware", weight=1.2)


# Preferred cut points, indexed from the first spoken cue in each step.
# A fractional cue switches tools or sides partway through a longer phrase.
# Shared across mirrored chapters, with separate cuts for different scripts.
CUTS = {
    "o.intro": [2.41, 3.48, 4.36],
    "o.done": [1],
    "o.doneKit": [2],
    "p.kit": [1.44, 2],
    "p.tools": [1],
    "p.rating": [2],
    "p.isolate": [1, 2, 4, 6],
    "p.label": [.43, .78],
    "p.ids": [2],
    "L.base": [2],
    "L.j1.horns": [1, 2],
    "L.j1.motor": [1, 2.4],
    "L.j1.shoulder": [1, 1.62, 2],
    "L.j2.horns": [.52, 1],
    "L.j3.horns": [.52, 1],
    "L.j4.horns": [.52, 1],
    "L.j5.motor": [1, 2],
    "L.g.horns": [.49, 1],
    "L.camMount": [1],
    "L.cam": [.6, 1.21],
    "L.board": [1, 2, 3],
    "L.chain": [4, 4.43, 5, 6, 7, 8],
    "L.done": [2.61],
    "a.check": [1.62],
    "a.releaseL": [3.28, 3.73, 4],
    "a.nutsL": [1, 2, 2.48, 3],
    "a.mountL": [1],
    "a.camL": [.6, 1.21],
    "h.base": [1, 1.52],
    "h.seat": [1, 2],
    "h.yaw": [1],
    "h.pitch": [1, 2],
    "h.tilt": [1.51, 2],
    "h.bracket": [.92, 1.64, 2.49],
    "h.cam": [1, 2.75],
    "h.link": [1.56],
    "t.join": [.25, 1, 1.59, 2],
    "t.centre": [1, 1.7, 2, 3],
    "t.neck": [2, 2.53, 3],
    "t.head": [1.49, 2, 2.79],
    "t.tables": [1, 1.64],
    "t.index": [1.45],
    "t.lockL": [1],
    "t.armL": [2, 4],
    "t.turn": [1.47],
    "w.motor": [1, 2, 2.66, 3.4],
    "w.horn": [1, 1.55],
    "w.hub": [2],
    "w.wheel": [3, 4, 4.90],
    "w.check": [1.5],
    "c.frame": [1],
    "c.trays": [1, 2],
    "c.middle": [1, 2],
    "c.upper": [1, 2],
    "c.castors": [1],
    "c.wheelL": [.68, 1, 2, 3, 4],
    "c.stand": [2],
    "m.mesh": [1],
    "m.top": [2],
    "m.compute": [1],
    "m.power": [1.26],
    "b.compute": [2, 2.55, 3],
    "x.head": [2],
    "x.wheels": [1],
    "x.axle": [1],
    "x.usb": [1, 2],
    "x.cams": [.85, 2],
    "x.hub": [1, 2],
    "x.clear": [1.37],
    "x.power": [2.53, 3],
    "f.check": [1.5, 4],
    "f.read": [2],
    "f.calibrate": [1],
    "f.focus": [2, 3],
    "f.test": [2, 3.14, 4, 5, 5.51],
    "f.cart": [1],
    "f.kit": [1],
}


def edit_name(st):
    name = re.sub("^R[.]", "L.", st["id"]).replace("w.right.", "w.")
    return "w.motor" if name == "w.right" else re.sub("R$", "L", name)


def retime(section, target):
    """Absorb speech length in holds without truncating any movement."""
    views, cues = section.shots, section.cues
    name = edit_name(section.step)
    cuts = CUTS.get(name)
    if name == "p.label" and len(views) == 2:
        cuts = [.47]

    def cue(index):
        i = int(index)
        if i >= len(cues):
            raise ValueError(f"Missing cue {index} in {name}")
        a, b = cues[i]["start"], cues[i]["end"]
        return round(a + (index - i) * (b - a)) - section.start

    # Wait for the skip instruction before opening a preassembled arm, for
    # voltage checks before DC wiring and for the safety brief before motion.
    if name == "a.releaseL":
        views[0].pre = cue(3)
    if name == "x.power":
        views[0].pre = cue(2)
    if name == "h.tilt":
        views[0].pre = cue(1)
    if name == "f.test":
        views[0].pre = cue(2) - 1
    for v in views:
        if not v.motion:
            v.post += max(0, frames(1.62) - v.length)
    if cuts and len(views) != len(cuts) + 1:
        raise ValueError(f"Check cuts for {name}")
    if not cuts and len(views) > 1 and len(cues) == 2:
        cuts = [1 + i / (len(views) - 1) for i in range(len(views)-1)]
    end = max(target, section.length)
    extra = end - section.length
    weight = sum(v.weight for v in views)
    done = 0
    for i, v in enumerate(views):
        if i == len(views) - 1:
            addition = extra
        elif cuts:
            ideal = cue(cuts[i]) - frames(.13)
            addition = min(extra, max(0, ideal - done - v.length))
        else:
            addition = round(extra * v.weight / weight)
        before = min(frames(.37), round(addition * .22)) if v.motion else 0
        v.pre += before
        v.post += addition - before
        done += v.length
        extra -= addition
        weight -= v.weight
    if done != end:
        raise ValueError(f"Edit length mismatch for {name}")



def edit(film, voice):
    sections = []
    for st in film["steps"]:
        views = shots(st)
        section = Section(st, sections[-1].end if sections else 0, views)
        cursor = section.start + frames(.43 if st["chapterStep"] else .67)
        spoken_start = cursor
        for line in st["lines"]:
            if line == st["copy"]:
                spoken_start = cursor
            for cue in voice[line]:
                if cue["samples"] <= 0:
                    raise ValueError(cue)
                end = cursor + math.ceil(cue["samples"] / STEP)
                section.cues.append({**cue, "start": cursor, "end": end})
                cursor = end + frames(.24)
            cursor += frames(.12)
        target = cursor - section.start + frames(1.65 if st["index"] == st["count"] - 1 else .48)
        # Hold the first pose until a safety instruction has finished.
        if st["lines"][0] == st["warning"]:
            views[0].pre = spoken_start - section.start
        views[0].pre += frames(.28)
        views[-1].post += frames(.38)
        retime(section, target)
        if section.cues[-1]["end"] >= section.end:
            raise ValueError(st["id"])
        sections.append(section)
    return sections


def script():
    return json.loads((ROOT / "script.json").read_text(encoding="utf-8"))


def films():
    voice = json.loads((ROOT / "voice/index.json").read_text())
    for key, film in script()["productions"].items():
        yield key, film, edit(film, voice)


if __name__ == "__main__":
    jobs = {}
    for key, film, sections in films():
        count = len(jobs)
        for section in sections:
            for shot in section.shots:
                for req, repeats in shot.poses():
                    jobs[json.dumps(req, sort_keys=True)] = True
        total = sections[-1].end
        print(key, f"{total // FPS // 60}:{total // FPS % 60:02d}", f"{total:,} frames", f"{len(jobs) - count:,} new poses")
    print(f"{len(jobs):,} unique poses")
