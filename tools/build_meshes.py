#!/usr/bin/env python3
"""Build the tutorial's mesh pack from upstream open-hardware CAD.

Inputs (reference checkouts, read-only; nothing in them is executed):
  --so-arm100  TheRobotStudio/SO-ARM100   (Apache-2.0)  Simulation/SO101/assets/*.stl + URDF
  --xlerobot   Vector-Wangel/XLeRobot     (Apache-2.0)  hardware/step/XLeRobot_040/*.step,
                                                         hardware/step/RGBD_Gimbal/Assembly_RGBD_Gimbal.step

Outputs (written to --out, normally ../assets):
  meshes.bin   quantised vertex / normal / index buffers, concatenated
  meshes.json  manifest: per mesh byte offsets, bbox centre + half extent, triangle count, source
  cad.json     SO-101 kinematics from the URDF, analytic features (cylinders, tori) of the
               XLeRobot printed parts, and the servo poses recovered from the gimbal assembly

All geometry is converted to metres. A mesh keeps its *native frame* (URDF mesh frame for the
SO-101 parts, STEP file coordinates for the XLeRobot parts); the manifest records the bbox
centre so the viewer can give every part a centred pivot.

Requires: numpy, scipy, trimesh, fast-simplification, manifold3d, cadquery-ocp (OCCT 8).
"""
import argparse
import collections
import json
import os
import subprocess
import xml.etree.ElementTree as ET

import numpy as np
import trimesh

CREASE_DEG = 33.0

# name -> (file, target triangle count or None, unit scale to metres)
SO101_MESHES = {
    "so101_base": ("base_so101_v2.stl", None, 1.0),
    "so101_base_motor_holder": ("base_motor_holder_so101_v1.stl", 9000, 1.0),
    "so101_board_plate": ("waveshare_mounting_plate_so101_v2.stl", None, 1.0),
    "so101_shoulder": ("rotation_pitch_so101_v1.stl", 8000, 1.0),
    "so101_shoulder_motor_holder": ("motor_holder_so101_base_v1.stl", 7000, 1.0),
    "so101_upper_arm": ("upper_arm_so101_v1.stl", 9000, 1.0),
    "so101_forearm": ("under_arm_so101_v1.stl", 10000, 1.0),
    "so101_wrist_motor_holder": ("motor_holder_so101_wrist_v1.stl", 7000, 1.0),
    "so101_wrist": ("wrist_roll_pitch_so101_v2.stl", 11000, 1.0),
    "so101_gripper": ("wrist_roll_follower_so101_v1.stl", 10000, 1.0),
    "so101_jaw": ("moving_jaw_so101_v1.stl", 8000, 1.0),
    "so101_cam_mount": ("wrist_camera_mount_so101_v1.stl", None, 0.001),
    "uvc_camera": ("wrist_camera_so101_v1.stl", None, 1.0),
}
URDF_MESH_TO_NAME = {v[0]: k for k, v in SO101_MESHES.items()}
URDF_MESH_TO_NAME["sts3215_03a_v1.stl"] = "servo"           # body + both horns
URDF_MESH_TO_NAME["sts3215_03a_no_horn_v1.stl"] = "servo1"  # body + drive horn only

# STEP leaf-solid index -> mesh name
ARMBASE_SOLIDS = {
    4: "xle_gimbal_yaw", 5: "xle_neck", 6: "xle_gimbal_base",
    7: "xle_head_bracket_a", 8: "xle_head_bracket_b",
    9: "xle_armbase_a", 10: "xle_turntable_a", 11: "xle_armbase_b", 12: "xle_turntable_b",
    13: "xle_center_base",
}
WHEEL_SOLIDS = {
    0: "xle_wheel_mount_a", 1: "xle_wheel_mount_b", 2: "xle_hub_a", 3: "xle_hub_b",
    4: "xle_cap_a", 5: "xle_cap_b", 6: "xle_clip_a", 7: "xle_clip_b",
}

# Servo frame facts measured on the URDF mesh (metres): output axis and horn planes.
SERVO_AXIS_XY = (0.0125, 0.0)
SERVO_DRIVE_HORN_Z = (0.0162, 0.0187)   # +Z side, 2.5 mm thick
SERVO_IDLER_HORN_Z = (-0.0177, -0.0156)  # -Z side, 2.1 mm thick


# ----------------------------------------------------------------------------- mesh utilities

def decimate(mesh, target):
    if target is None or len(mesh.faces) <= target:
        return mesh
    import fast_simplification
    pts, faces = fast_simplification.simplify(
        np.asarray(mesh.vertices, dtype=np.float32), np.asarray(mesh.faces, dtype=np.int32),
        target_count=int(target), agg=4)
    out = trimesh.Trimesh(pts.astype(np.float64), faces, process=True)
    out.remove_unreferenced_vertices()
    return out


def creased_normals(vertices, faces, crease_deg=CREASE_DEG):
    """Per-corner normals smoothed across edges flatter than the crease angle; returns a welded
    (positions, normals, indices) triple where vertices are split only along creases."""
    v = np.asarray(vertices, dtype=np.float64)
    f = np.asarray(faces, dtype=np.int64)
    e1 = v[f[:, 1]] - v[f[:, 0]]
    e2 = v[f[:, 2]] - v[f[:, 0]]
    fn = np.cross(e1, e2)
    area2 = np.linalg.norm(fn, axis=1)
    ok = area2 > 1e-18
    f, fn, area2 = f[ok], fn[ok], area2[ok]
    unit = fn / area2[:, None]
    nf = len(f)
    # corner angles as weights
    p = v[f]
    w = np.empty((nf, 3))
    for i in range(3):
        a = p[:, (i + 1) % 3] - p[:, i]
        b = p[:, (i + 2) % 3] - p[:, i]
        cosang = np.einsum("ij,ij->i", a, b) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1) + 1e-30)
        w[:, i] = np.arccos(np.clip(cosang, -1, 1))
    corner_vert = f.reshape(-1)
    corner_face = np.repeat(np.arange(nf), 3)
    corner_w = w.reshape(-1)
    order = np.argsort(corner_vert, kind="stable")
    sv = corner_vert[order]
    starts = np.flatnonzero(np.r_[True, sv[1:] != sv[:-1]])
    counts = np.diff(np.r_[starts, len(sv)])
    cos_t = np.cos(np.radians(crease_deg))
    cn = np.zeros((nf * 3, 3))
    for d in np.unique(counts):
        grp = starts[counts == d]
        idx = order[grp[:, None] + np.arange(d)[None, :]]      # (k, d) corner ids sharing a vertex
        fidx = corner_face[idx]
        n = unit[fidx]                                          # (k, d, 3)
        dots = np.einsum("kid,kjd->kij", n, n)
        mask = dots >= cos_t
        contrib = n * corner_w[idx][:, :, None]
        acc = np.einsum("kij,kjd->kid", mask.astype(np.float64), contrib)
        cn[idx.reshape(-1)] = acc.reshape(-1, 3)
    ln = np.linalg.norm(cn, axis=1)
    bad = ln < 1e-12
    cn[bad] = unit[corner_face[bad]]
    ln[bad] = 1.0
    cn /= ln[:, None]
    # weld identical (vertex, quantised normal)
    qn = np.round(cn * 127).astype(np.int64)
    key = np.column_stack([corner_vert, qn])
    uniq, inverse = np.unique(key, axis=0, return_inverse=True)
    pos = v[uniq[:, 0]]
    nrm = uniq[:, 1:4].astype(np.float64)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None] + 1e-30
    return pos, nrm, inverse.reshape(-1, 3)


class Pack:
    def __init__(self):
        self.buf = bytearray()
        self.manifest = collections.OrderedDict()

    def _append(self, arr):
        while len(self.buf) % 4:
            self.buf.append(0)
        off = len(self.buf)
        self.buf += arr.tobytes()
        return off

    def add(self, name, mesh, source, target=None):
        mesh = decimate(mesh, target)
        pos, nrm, idx = creased_normals(mesh.vertices, mesh.faces)
        lo, hi = pos.min(0), pos.max(0)
        center = (lo + hi) / 2
        half = (hi - lo) / 2
        h = float(max(half.max(), 1e-9))
        qpos = np.round((pos - center) / h * 32767).astype("<i2")
        qnrm = np.round(nrm * 127).astype("i1")
        if len(pos) < 65536:
            qidx, itype = idx.astype("<u2"), "u16"
        else:
            qidx, itype = idx.astype("<u4"), "u32"
        self.manifest[name] = {
            "v": int(len(pos)), "tris": int(len(idx)),
            "pos": self._append(qpos), "nrm": self._append(qnrm), "idx": self._append(qidx),
            "idxType": itype,
            "center": [round(float(x), 7) for x in center],
            "half": [round(float(x), 7) for x in half],
            "scale": round(h, 9),
            "source": source,
        }
        print("  %-30s v=%6d tris=%6d size(mm)=%s" % (name, len(pos), len(idx), (half * 2000).round(1).tolist()))


# ----------------------------------------------------------------------------- STEP via OCCT

def step_solids(path, lin_mm=0.035, ang=0.18):
    """Yield (index, name_path, trimesh in mm, analytic features) for each leaf solid."""
    from OCP.STEPCAFControl import STEPCAFControl_Reader
    from OCP.TDocStd import TDocStd_Document
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.XCAFDoc import XCAFDoc_DocumentTool
    from OCP.TDF import TDF_Label
    try:
        from OCP.collections import Sequence_TDF_Label
    except ImportError:  # cadquery-ocp 7.8
        from OCP.TDF import TDF_LabelSequence as Sequence_TDF_Label
    from OCP.TDataStd import TDataStd_Name
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopAbs import TopAbs_SOLID, TopAbs_FACE, TopAbs_REVERSED
    from OCP.TopoDS import TopoDS
    from OCP.TopLoc import TopLoc_Location
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.BRep import BRep_Tool
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Torus
    from OCP.IFSelect import IFSelect_RetDone

    def name_of(label):
        n = TDataStd_Name()
        return n.Get().ToExtString() if label.FindAttribute(TDataStd_Name.GetID_s(), n) else "?"

    doc = TDocStd_Document(TCollection_ExtendedString("doc"))
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    if reader.ReadFile(path) != IFSelect_RetDone:
        raise SystemExit("cannot read " + path)
    reader.Transfer(doc)
    tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    free = Sequence_TDF_Label()
    tool.GetFreeShapes(free)
    out = []

    def one_solid(solid, names):
        BRepMesh_IncrementalMesh(solid, lin_mm, False, ang, True)
        verts, faces, off = [], [], 0
        cyl = collections.OrderedDict()
        tor = collections.OrderedDict()
        ex = TopExp_Explorer(solid, TopAbs_FACE)
        while ex.More():
            face = (TopoDS.Face if hasattr(TopoDS, "Face") else TopoDS.Face_s)(ex.Current())
            loc = TopLoc_Location()
            tri = BRep_Tool.Triangulation_s(face, loc)
            pts = None
            if tri is not None:
                trsf = loc.Transformation()
                n = tri.NbNodes()
                pts = np.empty((n, 3))
                for i in range(1, n + 1):
                    q = tri.Node(i).Transformed(trsf)
                    pts[i - 1] = (q.X(), q.Y(), q.Z())
                m = tri.NbTriangles()
                idx = np.empty((m, 3), dtype=np.int64)
                rev = face.Orientation() == TopAbs_REVERSED
                for i in range(1, m + 1):
                    a, b, c = tri.Triangle(i).Get()
                    idx[i - 1] = (a - 1, c - 1, b - 1) if rev else (a - 1, b - 1, c - 1)
                verts.append(pts)
                faces.append(idx + off)
                off += n
            surf = BRepAdaptor_Surface(face)
            kind = surf.GetType()
            if kind == GeomAbs_Cylinder and pts is not None:
                c = surf.Cylinder()
                ax = c.Axis()
                p0 = np.array([ax.Location().X(), ax.Location().Y(), ax.Location().Z()])
                d = np.array([ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z()])
                if d[np.argmax(np.abs(d))] < 0:
                    d = -d
                t = (pts - p0) @ d
                foot = p0 - (p0 @ d) * d  # axis point closest to the origin: canonical per axis
                key = (round(c.Radius(), 3), tuple(np.round(foot, 2)), tuple(np.round(d, 8)))
                lo, hi = float(t.min() + p0 @ d), float(t.max() + p0 @ d)
                if key in cyl:
                    cyl[key][0] = min(cyl[key][0], lo)
                    cyl[key][1] = max(cyl[key][1], hi)
                else:
                    cyl[key] = [lo, hi]
            elif kind == GeomAbs_Torus:
                c = surf.Torus()
                ax = c.Axis()
                key = (round(c.MajorRadius(), 3), round(c.MinorRadius(), 3),
                       round(ax.Location().X(), 2), round(ax.Location().Y(), 2), round(ax.Location().Z(), 2),
                       round(abs(ax.Direction().X()), 3), round(abs(ax.Direction().Y()), 3), round(abs(ax.Direction().Z()), 3))
                tor[key] = tor.get(key, 0) + 1
            ex.Next()
        if not verts:
            return
        mesh = trimesh.Trimesh(np.vstack(verts), np.vstack(faces), process=False)
        mesh.merge_vertices()
        # drop stray far-away vertices some solids tessellate with (seen on one gimbal part)
        med = np.median(mesh.vertices, axis=0)
        dist = np.linalg.norm(mesh.vertices - med, axis=1)
        lim = np.percentile(dist, 99) * 3 + 1.0
        if (dist > lim).any():
            keep = (dist[mesh.faces] <= lim).all(axis=1)
            mesh.update_faces(keep)
            mesh.remove_unreferenced_vertices()
        analytic = {
            "cylinders": [{"r": k[0], "foot": list(k[1]), "dir": list(k[2]), "span": [round(v[0], 3), round(v[1], 3)]}
                          for k, v in cyl.items() if k[0] >= 1.0],
            "tori": [{"R": k[0], "r": k[1], "at": list(k[2:5]), "dir": list(k[5:8])} for k in tor if k[1] >= 2.0],
        }
        out.append((len(out), "/".join(names), mesh, analytic))

    def emit(shape, names):
        ex = TopExp_Explorer(shape, TopAbs_SOLID)
        while ex.More():
            one_solid(ex.Current(), names)
            ex.Next()

    def walk(label, loc, names):
        ref = TDF_Label()
        target = label
        nm = name_of(label)
        if tool.IsReference_s(label):
            tool.GetReferredShape_s(label, ref)
            target = ref
            loc = loc.Multiplied(tool.GetLocation_s(label))
            nm += "=" + name_of(ref)
        if tool.IsAssembly_s(target):
            comps = Sequence_TDF_Label()
            tool.GetComponents_s(target, comps)
            for i in range(1, comps.Length() + 1):
                walk(comps.Value(i), loc, names + [nm])
        else:
            emit(tool.GetShape_s(target).Moved(loc), names + [nm])

    for i in range(1, free.Length() + 1):
        walk(free.Value(i), TopLoc_Location(), [])
    return out


def mm_to_m_analytic(a):
    s = 0.001
    return {
        "cylinders": [{"r": round(c["r"] * s, 6), "foot": [round(x * s, 6) for x in c["foot"]], "dir": c["dir"],
                       "span": [round(x * s, 6) for x in c["span"]]} for c in a["cylinders"]],
        "tori": [{"R": round(t["R"] * s, 6), "r": round(t["r"] * s, 6), "at": [round(x * s, 6) for x in t["at"]],
                  "dir": t["dir"]} for t in a["tori"]],
    }


# ----------------------------------------------------------------------------- servo split

def split_servo(path):
    """Cut the URDF servo mesh into body (keeps the splined shaft) and one horn disc."""
    m = trimesh.load(path, force="mesh", process=True)
    ax = np.array([SERVO_AXIS_XY[0], SERVO_AXIS_XY[1], 0.0])
    z0 = SERVO_DRIVE_HORN_Z[0] - 0.00002

    def tube(r_out, r_in, zlo, zhi):
        outer = trimesh.creation.cylinder(radius=r_out, height=zhi - zlo, sections=96)
        outer.apply_translation(ax + [0, 0, (zlo + zhi) / 2])
        if r_in <= 0:
            return outer
        inner = trimesh.creation.cylinder(radius=r_in, height=(zhi - zlo) * 1.2, sections=64)
        inner.apply_translation(ax + [0, 0, (zlo + zhi) / 2])
        return trimesh.boolean.difference([outer, inner], engine="manifold")

    ring = tube(0.0104, 0.0030, z0, 0.0215)
    body = trimesh.boolean.difference([m, ring], engine="manifold")
    horn = trimesh.boolean.intersection([m, ring], engine="manifold")
    return body, horn


# ----------------------------------------------------------------------------- URDF

def parse_urdf(path):
    root = ET.parse(path).getroot()

    def origin(el):
        o = el.find("origin") if el is not None else None
        if o is None:
            return [0, 0, 0], [0, 0, 0]
        return ([float(x) for x in o.get("xyz", "0 0 0").split()], [float(x) for x in o.get("rpy", "0 0 0").split()])

    links = collections.OrderedDict()
    for link in root.findall("link"):
        vis = []
        for v in link.findall("visual"):
            mesh = v.find("geometry/mesh")
            if mesh is None:
                continue
            fn = os.path.basename(mesh.get("filename"))
            xyz, rpy = origin(v)
            vis.append({"mesh": URDF_MESH_TO_NAME.get(fn, fn), "file": fn, "xyz": xyz, "rpy": rpy})
        links[link.get("name")] = {"visuals": vis}
    joints = collections.OrderedDict()
    for j in root.findall("joint"):
        xyz, rpy = origin(j)
        ax = j.find("axis")
        lim = j.find("limit")
        joints[j.get("name")] = {
            "type": j.get("type"), "parent": j.find("parent").get("link"), "child": j.find("child").get("link"),
            "xyz": xyz, "rpy": rpy,
            "axis": [float(x) for x in ax.get("xyz").split()] if ax is not None else [0, 0, 1],
            "limit": [float(lim.get("lower")), float(lim.get("upper"))] if lim is not None else None,
        }
    return {"links": links, "joints": joints}


# ----------------------------------------------------------------------------- registration

def rigid_fit(src, dst):
    """Least-squares rigid transform taking src points onto dst (Kabsch)."""
    cs, cd = src.mean(0), dst.mean(0)
    h = (src - cs).T @ (dst - cd)
    u, _, vt = np.linalg.svd(h)
    d = np.sign(np.linalg.det(vt.T @ u.T))
    r = vt.T @ np.diag([1, 1, d]) @ u.T
    t = cd - r @ cs
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = r, t
    return m


def register(mesh_src, mesh_dst):
    """ICP of one tessellation of a part onto another tessellation of the same part.
    Tries the 24 axis-aligned starting rotations; returns (matrix, rms error)."""
    from scipy.spatial import cKDTree
    ps, _ = trimesh.sample.sample_surface(mesh_src, 6000, seed=61)
    pd, _ = trimesh.sample.sample_surface(mesh_dst, 20000, seed=17)
    tree = cKDTree(pd)
    cs, cd = ps.mean(0), pd.mean(0)
    best = (None, 1e9)
    rots = trimesh.transformations
    seen = []
    for a in range(4):
        for b in range(4):
            for c in range(4):
                r = (rots.rotation_matrix(a * np.pi / 2, [1, 0, 0]) @ rots.rotation_matrix(b * np.pi / 2, [0, 1, 0])
                     @ rots.rotation_matrix(c * np.pi / 2, [0, 0, 1]))[:3, :3]
                if any(np.allclose(r, s) for s in seen):
                    continue
                seen.append(r)
                m = np.eye(4)
                m[:3, :3] = r
                m[:3, 3] = cd - r @ cs
                for _ in range(40):
                    cur = ps @ m[:3, :3].T + m[:3, 3]
                    dist, nn = tree.query(cur)
                    m = rigid_fit(ps, pd[nn])
                cur = ps @ m[:3, :3].T + m[:3, 3]
                dist, _ = tree.query(cur)
                rms = float(np.sqrt((dist ** 2).mean()))
                if rms < best[1]:
                    best = (m, rms)
    return best


def git_rev(path):
    try:
        return subprocess.check_output(["git", "-C", path, "rev-parse", "HEAD"], text=True).strip()
    except Exception:
        return "unknown"


# ----------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--so-arm100", required=True)
    ap.add_argument("--xlerobot", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--compact", action="store_true", help="decimate the arm meshes for a lighter download")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    pack = Pack()
    so_rev, xle_rev = git_rev(args.so_arm100), git_rev(args.xlerobot)
    so_src = "TheRobotStudio/SO-ARM100@%s Simulation/SO101/assets/" % so_rev[:12]
    xle_src = "Vector-Wangel/XLeRobot@%s hardware/step/" % xle_rev[:12]
    assets = os.path.join(args.so_arm100, "Simulation", "SO101", "assets")

    print("SO-101 parts")
    for name, (fn, target, scale) in SO101_MESHES.items():
        m = trimesh.load(os.path.join(assets, fn), force="mesh", process=True)
        if scale != 1.0:
            m.apply_scale(scale)
        pack.add(name, m, so_src + fn, target if args.compact else None)

    print("servo")
    body, horn = split_servo(os.path.join(assets, "sts3215_03a_no_horn_v1.stl"))
    pack.add("servo_body", body, so_src + "sts3215_03a_no_horn_v1.stl (horn cut off)", 6000 if args.compact else None)
    pack.add("servo_horn", horn, so_src + "sts3215_03a_no_horn_v1.stl (horn disc only)", 900 if args.compact else None)

    cad = {
        "units": "metres",
        "sources": {"so_arm100": so_rev, "xlerobot": xle_rev},
        "servo": {"axisXY": SERVO_AXIS_XY, "driveHornZ": SERVO_DRIVE_HORN_Z, "idlerHornZ": SERVO_IDLER_HORN_Z},
        "urdf": parse_urdf(os.path.join(args.so_arm100, "Simulation", "SO101", "so101_new_calib_camera.urdf")),
        "analytic": {},
    }

    step_dir = os.path.join(args.xlerobot, "hardware", "step")
    print("XLeRobot 0.4.0 arm base / neck / head")
    armbase = step_solids(os.path.join(step_dir, "XLeRobot_040", "XLeRobot040_armbase.step"))
    arm_meshes = {}
    for idx, names, mesh, analytic in armbase:
        if idx in ARMBASE_SOLIDS:
            nm = ARMBASE_SOLIDS[idx]
            mesh.apply_scale(0.001)
            arm_meshes[nm] = mesh
            pack.add(nm, mesh, xle_src + "XLeRobot_040/XLeRobot040_armbase.step solid #%d" % idx)
            cad["analytic"][nm] = mm_to_m_analytic(analytic)

    print("XLeRobot 0.4.0 dual-wheel base")
    for idx, names, mesh, analytic in step_solids(os.path.join(step_dir, "XLeRobot_040", "XLeRobot040_dualwheelbase.step")):
        if idx in WHEEL_SOLIDS:
            nm = WHEEL_SOLIDS[idx]
            mesh.apply_scale(0.001)
            pack.add(nm, mesh, xle_src + "XLeRobot_040/XLeRobot040_dualwheelbase.step solid #%d" % idx)
            cad["analytic"][nm] = mm_to_m_analytic(analytic)

    # Servo poses in the gimbal: the RGBD gimbal assembly STEP carries both servos in place.
    # Register its Gimbal_Base / Gimbal_Yaw onto the same parts in the arm-base STEP, then
    # express each servo (URDF servo frame) in arm-base STEP coordinates.
    print("gimbal servo registration")
    gimbal = step_solids(os.path.join(step_dir, "RGBD_Gimbal", "Assembly_RGBD_Gimbal.step"))
    by_idx = {i: (n, m) for i, n, m, _ in gimbal}

    def servo_frame(body_indices, horn_index):
        """URDF-servo-frame -> gimbal assembly coordinates (mm), from the STEP servo solids."""
        pts = np.vstack([by_idx[i][1].vertices for i in body_indices])
        lo, hi = pts.min(0), pts.max(0)
        centre, size = (lo + hi) / 2, hi - lo
        horn = by_idx[horn_index][1].vertices
        hc = (horn.min(0) + horn.max(0)) / 2
        hs = horn.max(0) - horn.min(0)
        zax = int(np.argmin(hs))                       # horn disc is thin along the output axis
        zdir = np.zeros(3)
        zdir[zax] = np.sign(hc[zax] - centre[zax])
        rest = [i for i in range(3) if i != zax]
        xax = rest[int(np.argmax(size[rest]))]         # body length
        xdir = np.zeros(3)
        xdir[xax] = np.sign(hc[xax] - centre[xax])     # URDF +X points from body centre toward the output axis
        ydir = np.cross(zdir, xdir)
        r = np.column_stack([xdir, ydir, zdir])
        # put the drive-horn outer face and the output axis where the URDF servo has them
        face = hc[zax] + zdir[zax] * hs[zax] / 2
        p_axis = hc.copy()
        p_axis[zax] = face
        local = np.array([SERVO_AXIS_XY[0] * 1000, SERVO_AXIS_XY[1] * 1000, SERVO_DRIVE_HORN_Z[1] * 1000])
        m = np.eye(4)
        m[:3, :3] = r
        m[:3, 3] = p_axis - r @ local
        return m

    servo_base = servo_frame([3, 4, 5], 2)    # yaw servo (in Gimbal_Base), drive horn = thicker disc
    servo_yaw = servo_frame([9, 10, 11], 8)   # pitch servo (in Gimbal_Yaw)
    reg = {}
    for label, asm_idx, name in (("base", 6, "xle_gimbal_base"), ("yaw", 13, "xle_gimbal_yaw")):
        dst = arm_meshes[name].copy()
        dst.apply_scale(1000.0)
        m, rms = register(by_idx[asm_idx][1], dst)
        reg[label] = m
        print("  %s: rms %.3f mm" % (label, rms))
        cad.setdefault("registration", {})[label] = {"rms_mm": round(rms, 4)}

    def to_m(m):
        out = m.copy()
        out[:3, 3] *= 0.001
        return [round(float(x), 8) for x in out.reshape(-1)]

    cad["gimbal"] = {
        "yawServo": to_m(reg["base"] @ servo_base),     # row-major 4x4, URDF servo frame -> arm-base STEP frame
        "pitchServo": to_m(reg["yaw"] @ servo_yaw),
    }
    # the RGBD pitch holder is not part of this kit; keep where it sat for reference when
    # aligning the RGB head bracket to the pitch servo
    hold = by_idx[18][1]
    c = (hold.bounds[0] + hold.bounds[1]) / 2
    cad["gimbal"]["rgbdHolderCentre"] = [round(float(x) * 0.001, 6) for x in (reg["yaw"] @ np.r_[c, 1])[:3]]

    with open(os.path.join(args.out, "meshes.bin"), "wb") as fh:
        fh.write(pack.buf)
    with open(os.path.join(args.out, "meshes.json"), "w") as fh:
        json.dump({"version": 1, "units": "metres", "bytes": len(pack.buf), "meshes": pack.manifest}, fh, indent=1)
    with open(os.path.join(args.out, "cad.json"), "w") as fh:
        json.dump(cad, fh, indent=1)
    total = sum(m["tris"] for m in pack.manifest.values())
    print("wrote %d meshes, %d triangles, %.2f MB" % (len(pack.manifest), total, len(pack.buf) / 1e6))


if __name__ == "__main__":
    main()
