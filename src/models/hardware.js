// Wheel, bearing and fasteners.
import {
  THREE, mk, place, merge, cyl, lathe, shapeFrom, pathFrom, circle2D, extrudeXZ, extrudeBasis, pitWalls, flat, finish,
} from './util.js';
import { WHEEL, BEARING, SCREWS } from './dims.js';

// ---------------------------------------------------------------- 5-inch universal walker wheel (axle along X)
export function buildWalkerWheel(M) {
  const R = WHEEL.radius, tw = WHEEL.tireWidth, hw = WHEEL.hubWidth / 2, bore = WHEEL.boreR;
  const rimIn = R - 0.0185, rimOut = R - 0.0118; // plastic rim under the tyre
  const g = new THREE.Group();
  g.name = 'wheel.walker';

  // tyre: rounded shoulders, seated on the rim
  const t = tw / 2;
  const tyre = lathe([
    [rimOut - 0.0006, -t + 0.0032], [rimOut + 0.0042, -t + 0.0004], [R - 0.0052, -t], [R - 0.0022, -t + 0.0014],
    [R - 0.0006, -t + 0.0040], [R, -t + 0.0080], [R, t - 0.0080], [R - 0.0006, t - 0.0040], [R - 0.0022, t - 0.0014],
    [R - 0.0052, t], [rimOut + 0.0042, t - 0.0004], [rimOut - 0.0006, t - 0.0032],
  ], 112, 'x', 60);
  g.add(mk(tyre, M.get('rubberGrey'), 'tyre'));

  // rim ring, centre boss with the open bore, and a 5-spoke web between them
  const black = [];
  black.push(lathe([[rimIn, -hw], [rimOut, -hw], [rimOut, hw], [rimIn, hw], [rimIn, -hw]], 112, 'x'));
  const bossR = bore + 0.0078;
  black.push(lathe([
    [bore, -hw], [bossR - 0.001, -hw], [bossR, -hw + 0.001], [bossR, hw - 0.001], [bossR - 0.001, hw], [bore, hw], [bore, -hw],
  ], 40, 'x'));
  const web = shapeFrom(circle2D(0, 0, rimIn + 0.0008, 60));
  web.holes.push(pathFrom(circle2D(0, 0, bossR - 0.0008, 32, true)));
  const r1 = bossR + 0.0003, r2 = rimIn - 0.0040, sw = 0.0105;
  for (let k = 0; k < 5; k++) {
    // The cap bolts lie on a 25.4 mm radius, through the five windows.
    const c = k * ((2 * Math.PI) / 5) - Math.PI / 2;
    const a1 = Math.PI / 5 - Math.asin(sw / 2 / r1), a2 = Math.PI / 5 - Math.asin(sw / 2 / r2);
    const pts = [];
    for (let i = 0; i <= 9; i++) { const a = c - a2 + (2 * a2 * i) / 9; pts.push([r2 * Math.cos(a), r2 * Math.sin(a)]); }
    for (let i = 0; i <= 5; i++) { const a = c + a1 - (2 * a1 * i) / 5; pts.push([r1 * Math.cos(a), r1 * Math.sin(a)]); }
    web.holes.push(pathFrom(pts.reverse()));
  }
  const webT = 0.011;
  black.push(extrudeBasis(web, webT, [0, 1, 0], [0, 0, 1], [-webT / 2, 0, 0], 0.00055));
  g.add(mk(merge(black), M.get('plasticBlack'), 'hub'));
  return finish(g, { axle: [0, 0, 0] });
}

// ---------------------------------------------------------------- 30 x 37 x 4 thin-section bearing (axis X)
export function buildBearing(M) {
  const { outerR: ro, innerR: ri, width: w } = BEARING;
  const h = w / 2, c = 0.0003;
  const raceT = 0.0012;
  const steel = [
    lathe([[ro - raceT, -h], [ro - c, -h], [ro, -h + c], [ro, h - c], [ro - c, h], [ro - raceT, h], [ro - raceT, -h]], 48, 'x', 30),
    lathe([[ri, -h + c], [ri + c, -h], [ri + raceT, -h], [ri + raceT, h], [ri + c, h], [ri, h - c], [ri, -h + c]], 48, 'x', 30),
  ];
  const s = h - 0.0005;
  const seal = lathe([[ri + raceT - 0.0002, -s], [ro - raceT + 0.0002, -s], [ro - raceT + 0.0002, s], [ri + raceT - 0.0002, s], [ri + raceT - 0.0002, -s]], 48, 'x');
  const g = new THREE.Group();
  g.name = 'bearing';
  g.add(mk(merge(steel), M.get('steel'), 'races'));
  g.add(mk(seal, M.get('rubberBlack'), 'seal'));
  return finish(g, { axis: [0, 0, 0] });
}

// ---------------------------------------------------------------- M3 nut and washer (axis Y)
export function buildNutM3(M) {
  const af = 0.0055, t = 0.0018;
  const rc = af / 2 / Math.cos(Math.PI / 6);
  const hex = shapeFrom(circle2D(0, 0, rc, 6));
  hex.holes.push(pathFrom(circle2D(0, 0, 0.00135, 14, true)));
  const g = new THREE.Group();
  g.name = 'nut.M3';
  g.add(mk(extrudeXZ(hex, t, -t / 2, 0.0002), M.get('zinc'), 'nut'));
  return finish(g);
}

export function buildWasherM3(M) {
  const g = new THREE.Group();
  g.name = 'washer.M3';
  const t = 0.0005;
  g.add(mk(lathe([[0.0016, -t / 2], [0.0035, -t / 2], [0.0035, t / 2], [0.0016, t / 2], [0.0016, -t / 2]], 24), M.get('zinc'), 'washer'));
  return finish(g);
}

// ---------------------------------------------------------------- screws (for InstancedMesh)
// Origin at the underside of the head, shank toward -Y, head toward +Y.
const screwCache = new Map();

function plusPoly(a, w) {
  return [[w, a], [-w, a], [-w, w], [-a, w], [-a, -w], [-w, -w], [-w, -a], [w, -a], [w, -w], [a, -w], [a, w], [w, w]];
}

function capWithHole(outerR, holePoly, y, seg = 12) {
  const s = shapeFrom(circle2D(0, 0, outerR, seg));
  s.holes.push(pathFrom(holePoly.slice().reverse()));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function polyFloor(poly, y) {
  const g = new THREE.ShapeGeometry(shapeFrom(poly));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

export function screwGeometry(kind) {
  if (screwCache.has(kind)) return screwCache.get(kind);
  const spec = SCREWS[kind];
  if (!spec) throw new Error(`unknown screw kind: ${kind}`);
  const [d, L, hd, hh, style] = spec;
  const r = d / 2, R = hd / 2;
  if (style === 'nut') {
    const nut = shapeFrom(circle2D(0, 0, R - 0.0001, 6));
    nut.holes.push(pathFrom(circle2D(0, 0, 0.00145, 24, true)));
    const geometry = extrudeXZ(nut, hh - 0.0002, 0.0001, 0.0001);
    geometry.computeBoundingBox();
    screwCache.set(kind, geometry);
    return geometry;
  }
  const parts = [];

  // Chamfered tip and fine, concentric thread detail. Pitch is illustrative.
  const neck = Math.min(0.10 * L, 0.5 * d);
  const y0 = -L + 0.30 * r;
  const y1 = Math.min(-neck, y0 + 0.009);
  const teeth = Math.round((y1 - y0) / (style === 'pan-phillips' ? 0.0004 : 0.0005));
  const pitch = (y1 - y0) / teeth;
  const prof = [[0, -L], [0.66 * r, -L], [0.88 * r, y0]];
  for (let k = 0; k < teeth; k++) {
    prof.push([r, y0 + (k + 0.25) * pitch]);
    prof.push([0.86 * r, y0 + (k + 0.75) * pitch]);
  }
  prof.push([0.95 * r, y1]);
  if (y1 < -1e-6) prof.push([0.95 * r, 0]);
  parts.push(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 16));

  const seg = 32;
  if (style === 'socket') {
    const c = 0.12 * hh;
    parts.push(lathe([[0.9 * r, 0], [R, 0], [R, hh - c], [R - c, hh]], seg));
    const hr = 0.48 * d; // hex key recess, circumradius
    const hex = circle2D(0, 0, hr, 6);
    const pit = hh * 0.58;
    parts.push(capWithHole(R - c, hex, hh, seg));
    parts.push(pitWalls(hex.map(([x, z]) => [x, -z]), hh, hh - pit));
    parts.push(polyFloor(hex, hh - pit));
  } else if (style === 'pan-phillips') {
    const seg = 28;
    const topR = 0.60 * R;
    parts.push(lathe([[0.9 * r, 0], [R, 0]], seg));
    parts.push(new THREE.LatheGeometry([[R, 0], [0.97 * R, 0.50 * hh], [topR, hh]].map(([x, y]) => new THREE.Vector2(x, y)), seg));
    const plus = plusPoly(0.86 * topR, 0.20 * topR);
    const pit = hh * 0.55;
    parts.push(capWithHole(topR, plus, hh, seg));
    parts.push(pitWalls(plus.map(([x, z]) => [x, -z]), hh, hh - pit));
    parts.push(polyFloor(plus, hh - pit));
  } else {
    // hex head with a washer face and a lightly chamfered top
    const rc = R / Math.cos(Math.PI / 6);
    parts.push(lathe([[0.9 * r, 0], [0.94 * R, 0], [0.94 * R, 0.08 * hh]], 16));
    const body = flat(new THREE.CylinderGeometry(rc, rc, 0.82 * hh, 6));
    body.translate(0, 0.08 * hh + 0.41 * hh, 0);
    parts.push(body);
    const top = flat(new THREE.CylinderGeometry(0.90 * R, rc, 0.10 * hh, 6));
    top.translate(0, 0.95 * hh, 0);
    parts.push(top);
  }
  const g = merge(parts);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.name = 'screw.' + kind;
  screwCache.set(kind, g);
  return g;
}

// A lone screw as an Object3D (for the preview page and one-off placements).
export function buildScrew(M, kind, material = 'steelDark') {
  const g = new THREE.Group();
  g.name = 'screw.' + kind;
  g.add(mk(screwGeometry(kind), M.get(material), kind));
  return finish(g);
}

export { SCREWS };
