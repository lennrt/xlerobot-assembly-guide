// Hand tools and the shipping carton. Tools lie flat: bottom at y = 0, long axis along X,
// origin at the centre of their footprint.
import {
  THREE, mk, place, merge, box, cyl, lathe, sweep, arcPoints, shapeFrom, pathFrom, circle2D,
  extrudeXZ, flat, finish,
} from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Tools rest on the ground with their footprint centred on the origin.
function settle(g, anchors = {}) {
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g);
  const dx = -(b.min.x + b.max.x) / 2, dy = -b.min.y, dz = -(b.min.z + b.max.z) / 2;
  g.children.forEach((m) => m.geometry.translate(dx, dy, dz));
  const a = {};
  for (const [k, v] of Object.entries(anchors)) a[k] = v.clone().add(V(dx, dy, dz));
  return finish(g, a);
}

// ---------------------------------------------------------------- precision Phillips screwdriver
export function buildScrewdriver(M) {
  const g = new THREE.Group();
  g.name = 'tool.screwdriver';
  const r = 0.0082, len = 0.150;
  const x0 = -len / 2;
  // handle (x0 .. x0+0.082): spinning cap, fluted grip, tapered nose
  const cap = place(lathe([[0, 0], [0.0050, 0], [0.0064, 0.0012], [0.0064, 0.0078], [0.0056, 0.0090], [0, 0.0090]], 20, 'x'), x0, r, 0);
  g.add(mk(cap, M.get('plasticBlack'), 'cap'));
  const grip = [place(lathe([
    [0.0050, 0.0092], [0.0074, 0.0125], [r, 0.020], [r, 0.052], [0.0070, 0.060], [0.0052, 0.070], [0.0044, 0.078], [0.0036, 0.082], [0, 0.082],
  ], 24, 'x', 50), x0, r, 0)];
  g.add(mk(merge(grip), M.get('toolHandle'), 'handle'));
  // grip flutes
  const flutes = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    flutes.push(place(box(0.028, 0.0016, 0.0012, 0.0005, 1), x0 + 0.036, r + (r + 0.0001) * Math.cos(a), (r + 0.0001) * Math.sin(a), a + Math.PI / 2, 0, 0));
  }
  g.add(mk(merge(flutes), M.get('rubberBlack'), 'flutes'));
  // shaft and tip
  const shaft = [
    place(cyl(0.0016, 0.0016, 0.062, 10, 'x'), x0 + 0.082 + 0.031, r, 0),
    place(lathe([[0.0016, 0], [0.0013, 0.0020], [0.00035, 0.0060], [0, 0.0060]], 4, 'x', 80), x0 + 0.144, r, 0, Math.PI / 4, 0, 0),
  ];
  g.add(mk(merge(shaft), M.get('steel'), 'shaft'));
  return settle(g, { tip: V(len / 2, r, 0), grip: V(x0 + 0.036, r, 0) });
}

// ---------------------------------------------------------------- 2.5 mm hex L-key
export function buildHexKey(M) {
  const g = new THREE.Group();
  g.name = 'tool.hexKey';
  const af = 0.0025, rc = af / 2 / Math.cos(Math.PI / 6), y = af / 2;
  const up = new THREE.Vector3(0, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)); // puts a flat face down
  const longArm = 0.090, shortArm = 0.022, br = 0.004;
  const x0 = -longArm / 2, x1 = longArm / 2;
  const pts = [V(x0, y, 0), V(x1 - br, y, 0)];
  pts.push(...arcPoints(V(x1 - br, y, br), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), br, -Math.PI / 2, 0, 6).slice(1));
  pts.push(V(x1, y, shortArm));
  const bar = flat(sweep(pts, rc, 6, { capStart: true, capEnd: true, up }));
  g.add(mk(bar, M.get('steelDark'), 'key'));
  return settle(g, { tip: V(x1, y, shortArm) });
}

// ---------------------------------------------------------------- flush cutters
export function buildCutter(M) {
  const g = new THREE.Group();
  g.name = 'tool.cutter';
  const t = 0.0052; // head thickness
  const px = 0.030; // pivot x
  // each half: jaw ahead of the pivot, tang behind it
  const half = (s) => {
    const pts = [
      [px + 0.030, s * 0.0002], [px + 0.026, s * 0.0052], [px + 0.010, s * 0.0092], [px, s * 0.0098], [px - 0.010, s * 0.0090],
      [px - 0.020, s * 0.0118], [px - 0.022, s * 0.0058], [px - 0.006, s * 0.0020], [px + 0.004, s * 0.0002],
    ];
    return extrudeXZ(shapeFrom(s > 0 ? pts : pts.slice().reverse()), t, 0.0010, 0.0005);
  };
  const steel = [half(1), half(-1)];
  g.add(mk(merge(steel), M.get('steelDark'), 'jaws'));
  const pivot = [place(lathe([[0, 0], [0.0038, 0], [0.0038, t + 0.0018], [0.0030, t + 0.0026], [0, t + 0.0026]], 16), px, 0.0002, 0)];
  g.add(mk(merge(pivot), M.get('steel'), 'pivot'));
  // sleeved handles
  const grips = [];
  const spring = [];
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([
      V(px - 0.018, t / 2 + 0.0008, s * 0.0090), V(px - 0.040, t / 2 + 0.0008, s * 0.0150), V(px - 0.066, t / 2 + 0.0008, s * 0.0195), V(px - 0.092, t / 2 + 0.0008, s * 0.0205),
    ], false, 'centripetal');
    const p = c.getPoints(16);
    const radii = p.map((_, i) => 0.0036 + 0.0010 * Math.sin((Math.PI * i) / 16));
    grips.push(sweep(p, radii, 10, { capStart: true, capEnd: true, up: new THREE.Vector3(0, 1, 0) }));
    spring.push(sweep([V(px - 0.014, t / 2 + 0.0008, s * 0.0030), V(px - 0.030, t / 2 + 0.0008, s * 0.0088), V(px - 0.036, t / 2 + 0.0008, s * 0.0118)], 0.0007, 6));
  }
  g.add(mk(merge(grips), M.get('toolHandleBlue'), 'grips'));
  g.add(mk(merge(spring), M.get('steel'), 'spring'));
  return settle(g);
}

// ---------------------------------------------------------------- paint marker
export function buildMarker(M) {
  const g = new THREE.Group();
  g.name = 'tool.marker';
  const r = 0.0072, len = 0.136, x0 = -len / 2;
  g.add(mk(place(lathe([[0, 0], [0.0060, 0], [r, 0.0014], [r, 0.094], [0.0066, 0.096]], 22, 'x'), x0, r, 0), M.get('plasticWhite'), 'barrel'));
  g.add(mk(place(lathe([[r + 0.00012, 0.030], [r + 0.00012, 0.074]], 22, 'x'), x0, r, 0), M.variant('label', { color: 0x1c1f24, roughness: 0.55 }), 'band'));
  g.add(mk(place(lathe([[0.0066, 0.096], [r + 0.0006, 0.097], [r + 0.0006, 0.128], [0.0064, 0.1335], [0.0040, 0.136], [0, 0.136]], 22, 'x'), x0, r, 0), M.get('plasticBlack'), 'cap'));
  g.add(mk(place(box(0.030, 0.0014, 0.0034, 0.0005, 1), x0 + 0.113, 2 * r + 0.0011, 0), M.get('plasticBlack'), 'clip'));
  return settle(g, { tip: V(len / 2, r, 0) });
}

// ---------------------------------------------------------------- flat stamped spanner (cart hardware bag)
export function buildWrench(M) {
  const g = new THREE.Group();
  g.name = 'tool.wrench';
  const t = 0.0022, len = 0.120;
  const xa = -len / 2 + 0.013, xb = len / 2 - 0.011; // open-jaw centre, ring centre
  const pts = [];
  // open jaw head (left): from the top lip clockwise round the head to the bottom lip
  const jr = 0.013, slot = 0.0052;
  const aJ = Math.asin(slot / jr);
  for (let i = 0; i <= 14; i++) { const a = Math.PI - aJ - ((2 * Math.PI - 2 * aJ) * i) / 14; pts.push([xa + jr * Math.cos(a), jr * Math.sin(a)]); }
  // -> last point is the lower lip of the jaw; walk the slot back to the top lip
  pts.push([xa - 0.0005, -slot], [xa + 0.0030, -slot * 0.92], [xa + 0.0052, 0], [xa + 0.0030, slot * 0.92], [xa - 0.0005, slot]);
  const head = shapeFrom(pts);
  const bar = shapeFrom([[xa + 0.010, -0.0062], [xb - 0.008, -0.0054], [xb - 0.008, 0.0054], [xa + 0.010, 0.0062]]);
  const ring = shapeFrom(circle2D(xb, 0, 0.011, 28));
  const af = 0.010, rc = af / 2 / Math.cos(Math.PI / 6);
  ring.holes.push(pathFrom(circle2D(xb, 0, rc, 6, true)));
  const steel = [extrudeXZ(head, t, 0, 0.0003), extrudeXZ(bar, t, 0, 0.0003), extrudeXZ(ring, t, 0, 0.0003)];
  g.add(mk(merge(steel), M.get('zinc'), 'spanner'));
  return settle(g);
}

// ---------------------------------------------------------------- shipping carton
// userData.flaps lists the four flap pivots; userData.setOpen(t) refolds them (0 closed, 1 open).
export function buildShippingBox(M, opts = {}) {
  const [sx, sy, sz] = opts.size || [0.42, 0.22, 0.32];
  const open = opts.open ?? 0;
  const t = 0.004;
  const kraft = M.variant('plasticWhite', { color: 0xb98c5d, roughness: 0.93 });
  const kraftIn = M.variant('plasticWhite', { color: 0xa87e53, roughness: 0.96 });
  const tape = M.variant('plasticWhite', { color: 0xdcc9a2, roughness: 0.28 });
  const g = new THREE.Group();
  g.name = 'box.shipping';
  const walls = [
    place(box(sx, t, sz), 0, t / 2, 0),
    place(box(sx, sy - t, t), 0, t + (sy - t) / 2, sz / 2 - t / 2),
    place(box(sx, sy - t, t), 0, t + (sy - t) / 2, -(sz / 2 - t / 2)),
    place(box(t, sy - t, sz - 2 * t), sx / 2 - t / 2, t + (sy - t) / 2, 0),
    place(box(t, sy - t, sz - 2 * t), -(sx / 2 - t / 2), t + (sy - t) / 2, 0),
  ];
  g.add(mk(merge(walls), kraft, 'walls'));
  // inner liner so the inside reads darker than the outside
  const liner = [
    place(box(sx - 2 * t, 0.0004, sz - 2 * t), 0, t + 0.0002, 0),
    place(box(sx - 2 * t, sy - t - 0.002, 0.0004), 0, t + (sy - t) / 2, sz / 2 - t - 0.0002),
    place(box(sx - 2 * t, sy - t - 0.002, 0.0004), 0, t + (sy - t) / 2, -(sz / 2 - t - 0.0002)),
    place(box(0.0004, sy - t - 0.002, sz - 2 * t), sx / 2 - t - 0.0002, t + (sy - t) / 2, 0),
    place(box(0.0004, sy - t - 0.002, sz - 2 * t), -(sx / 2 - t - 0.0002), t + (sy - t) / 2, 0),
  ];
  g.add(mk(merge(liner), kraftIn, 'liner'));

  // flaps: minor (short ends) fold first and sit just under the major (long side) flaps
  const flapLen = sz / 2;
  const flaps = [];
  const addFlap = (name, pivotPos, axis, sign, len, width, major) => {
    const pivot = new THREE.Group();
    pivot.name = 'flap.' + name;
    pivot.position.set(...pivotPos);
    const along = axis === 'x' ? [width, t * 0.9, len] : [len, t * 0.9, width];
    const offset = axis === 'x' ? [0, 0, -sign * len / 2] : [-sign * len / 2, 0, 0];
    const panel = mk(place(box(...along), offset[0], major ? t * 0.45 : -t * 0.45 - 0.0004, offset[2]), kraft, 'panel');
    pivot.add(panel);
    if (major) {
      // half of the cut tape seam stays on each major flap
      const strip = mk(place(box(sx * 0.98, 0.0003, 0.024), 0, t * 0.9 + 0.0002, -sign * (len - 0.012)), tape, 'tape');
      pivot.add(strip);
    }
    g.add(pivot);
    flaps.push({ pivot, axis, sign, max: major ? 2.55 : 2.25 });
  };
  addFlap('front', [0, sy, sz / 2], 'x', 1, flapLen, sx, true);
  addFlap('back', [0, sy, -sz / 2], 'x', -1, flapLen, sx, true);
  addFlap('right', [sx / 2, sy, 0], 'z', 1, Math.min(flapLen, sx / 2), sz - 2 * t, false);
  addFlap('left', [-sx / 2, sy, 0], 'z', -1, Math.min(flapLen, sx / 2), sz - 2 * t, false);
  const setOpen = (u) => {
    const k = Math.min(Math.max(u, 0), 1);
    for (const f of flaps) {
      // minor flaps lead slightly so they clear the majors
      const e = f.max === 2.25 ? Math.min(1, k * 1.0) : k;
      const ang = e * f.max;
      if (f.axis === 'x') f.pivot.rotation.x = f.sign * ang;
      else f.pivot.rotation.z = -f.sign * ang;
    }
    g.userData.open = k;
  };
  // tape tails down both ends and a blank shipping label on the front
  const tails = [];
  for (const s of [-1, 1]) tails.push(place(box(0.0003, 0.055, 0.048), s * (sx / 2 + 0.0002), sy - 0.0275, 0));
  g.add(mk(merge(tails), tape, 'tapeTails'));
  g.add(mk(place(box(Math.min(0.10, sx * 0.4), Math.min(0.066, sy * 0.45), 0.0003), sx * 0.18, sy * 0.52, sz / 2 + 0.0002), M.get('label'), 'label'));
  setOpen(open);
  finish(g);
  g.userData.flaps = flaps;
  g.userData.setOpen = setOpen;
  return g;
}
