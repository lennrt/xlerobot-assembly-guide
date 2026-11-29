// Geometry helpers shared by the procedural models. Metres, Y-up.
import * as THREE from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';

export { THREE, RoundedBoxGeometry };

const KEEP = ['position', 'normal', 'uv'];

export function mk(geo, mat, name) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (name) m.name = name;
  return m;
}

// Rotate (XYZ euler) then translate a geometry in place; returns it for chaining.
export function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
  m.setPosition(x, y, z);
  geo.applyMatrix4(m);
  return geo;
}

function normalise(g, nonIndexed) {
  let h = g;
  if (nonIndexed && h.index) h = h.toNonIndexed();
  for (const k of Object.keys(h.attributes)) if (!KEEP.includes(k)) h.deleteAttribute(k);
  if (!h.attributes.normal) h.computeVertexNormals();
  if (!h.attributes.uv) {
    h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
  }
  h.clearGroups();
  return h;
}

// Merge geometries that share one material into a single welded, indexed geometry.
export function merge(geos) {
  const list = geos.filter(Boolean);
  if (list.length === 0) return new THREE.BufferGeometry();
  const anyNon = list.some((g) => !g.index);
  const out = mergeGeometries(list.map((g) => normalise(g, anyNon)), false);
  return mergeVertices(out, 1e-6);
}

// Flat-shaded copy (hard edges everywhere), e.g. for hex prisms built from low-segment cylinders.
export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

export function box(x, y, z, r = 0, seg = 2) {
  if (r <= 0) return new THREE.BoxGeometry(x, y, z);
  const rr = Math.min(r, x / 2 - 1e-6, y / 2 - 1e-6, z / 2 - 1e-6);
  return new RoundedBoxGeometry(x, y, z, seg, rr);
}

// Cylinder with axis along a chosen axis ('x' | 'y' | 'z').
export function cyl(r0, r1, h, seg = 16, axis = 'y', open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

// Solid of revolution from [radius, height] pairs; axis 'y' (default), 'x' or 'z'.
// The profile is split at corners sharper than `crease` degrees so edges stay crisp; list the
// points bottom-to-top on the outside (and top-to-bottom on an inside wall) for outward normals.
export function lathe(profile, seg = 24, axis = 'y', crease = 35) {
  const runs = [];
  let run = [profile[0]];
  const cosT = Math.cos((crease * Math.PI) / 180);
  for (let i = 1; i < profile.length; i++) {
    run.push(profile[i]);
    if (i < profile.length - 1) {
      const a = profile[i - 1], b = profile[i], c = profile[i + 1];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const d = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) || 1) * (Math.hypot(vx, vy) || 1));
      if (d < cosT) {
        runs.push(run);
        run = [profile[i]];
      }
    }
  }
  runs.push(run);
  const geos = runs
    .filter((r) => r.length >= 2)
    .map((r) => new THREE.LatheGeometry(r.map(([x, y]) => new THREE.Vector2(Math.max(x, 0), y)), seg));
  const g = geos.length === 1 ? geos[0] : merge(geos);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

// Extrude a 2D shape so that shape X -> xAxis, shape Y -> yAxis and the thickness runs along
// xAxis x yAxis, starting at `origin`.
export function extrudeBasis(shape, depth, xAxis, yAxis, origin = [0, 0, 0], bevel = 0, curveSegments = 8) {
  const d = depth - 2 * bevel;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments,
  });
  g.translate(0, 0, bevel);
  const x = new THREE.Vector3(...xAxis), y = new THREE.Vector3(...yAxis);
  const z = new THREE.Vector3().crossVectors(x, y);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  m.setPosition(origin[0], origin[1], origin[2]);
  g.applyMatrix4(m);
  return g;
}

// Inward-facing walls of a prismatic pit (screw recesses): poly = [[x, z], ...] at yTop..yBot.
export function pitWalls(poly, yTop, yBot) {
  const pos = [], idx = [];
  let cx = 0, cz = 0;
  for (const [x, z] of poly) { cx += x; cz += z; }
  cx /= poly.length; cz /= poly.length;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    const base = pos.length / 3;
    pos.push(x0, yTop, z0, x1, yTop, z1, x0, yBot, z0, x1, yBot, z1);
    // face normal of (0,1,2) vs direction toward the pit centre
    const ex = x1 - x0, ez = z1 - z0;
    const nx = -(yBot - yTop) * ez, nz = (yBot - yTop) * ex; // (e1 x e2) with e1=(ex,0,ez), e2=(0,yBot-yTop,0)
    const inward = nx * (cx - (x0 + x1) / 2) + nz * (cz - (z0 + z1) / 2);
    if (inward >= 0) idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    else idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Sweep a circle (or n-gon when radial is small) along a polyline with parallel-transport frames.
// points: Vector3[]; radius: number or per-point array.
export function sweep(points, radius, radial = 12, opts = {}) {
  const { closed = false, capStart = false, capEnd = false, up = null } = opts;
  const n = points.length;
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)];
    const b = points[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    T.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  const N = new THREE.Vector3();
  if (up) N.copy(up);
  else {
    const t = T[0];
    const ax = Math.abs(t.x), ay = Math.abs(t.y), az = Math.abs(t.z);
    N.set(ax <= ay && ax <= az ? 1 : 0, ay < ax && ay <= az ? 1 : 0, az < ax && az < ay ? 1 : 0);
  }
  N.addScaledVector(T[0], -N.dot(T[0])).normalize();
  const frames = [];
  const axis = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      axis.crossVectors(T[i - 1], T[i]);
      const s = axis.length();
      if (s > 1e-9) N.applyAxisAngle(axis.multiplyScalar(1 / s), Math.atan2(s, T[i - 1].dot(T[i])));
    }
    N.addScaledVector(T[i], -N.dot(T[i])).normalize();
    frames.push(N.clone());
  }
  const pos = [], nor = [], uv = [], idx = [];
  const B = new THREE.Vector3();
  const rings = closed ? n + 1 : n;
  const rAt = (i) => (typeof radius === 'number' ? radius : radius[i]);
  for (let j = 0; j < rings; j++) {
    const i = j % n;
    const Nn = frames[i];
    B.crossVectors(T[i], Nn).normalize();
    const r = rAt(i);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const nx = c * Nn.x + s * B.x, ny = c * Nn.y + s * B.y, nz = c * Nn.z + s * B.z;
      pos.push(points[i].x + r * nx, points[i].y + r * ny, points[i].z + r * nz);
      nor.push(nx, ny, nz);
      uv.push(k / radial, j / (rings - 1));
    }
  }
  const W = radial + 1;
  for (let j = 0; j < rings - 1; j++) {
    for (let k = 0; k < radial; k++) {
      const a = j * W + k, b = a + W;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const cap = (i, sign) => {
    const base = pos.length / 3;
    const p = points[i], t = T[i], Nn = frames[i], r = rAt(i);
    B.crossVectors(t, Nn).normalize();
    pos.push(p.x, p.y, p.z); nor.push(sign * t.x, sign * t.y, sign * t.z); uv.push(0.5, 0.5);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(p.x + r * (c * Nn.x + s * B.x), p.y + r * (c * Nn.y + s * B.y), p.z + r * (c * Nn.z + s * B.z));
      nor.push(sign * t.x, sign * t.y, sign * t.z); uv.push(0.5 + 0.5 * c, 0.5 + 0.5 * s);
    }
    for (let k = 0; k < radial; k++) {
      if (sign > 0) idx.push(base, base + 1 + k, base + 2 + k);
      else idx.push(base, base + 2 + k, base + 1 + k);
    }
  };
  if (!closed && capStart) cap(0, -1);
  if (!closed && capEnd) cap(n - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Points of a circular arc in a plane spanned by unit vectors u, v around centre c.
export function arcPoints(c, u, v, r, a0, a1, seg) {
  const out = [];
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg;
    out.push(new THREE.Vector3().copy(c).addScaledVector(u, r * Math.cos(a)).addScaledVector(v, r * Math.sin(a)));
  }
  return out;
}

// Rounded rectangle outline in 2D as [x, y] pairs (counter-clockwise), corner radius r.
export function roundedRect2D(hx, hy, r, seg = 6) {
  const pts = [];
  const corners = [[hx - r, hy - r, 0], [-hx + r, hy - r, Math.PI / 2], [-hx + r, -hy + r, Math.PI], [hx - r, -hy + r, 1.5 * Math.PI]];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (Math.PI / 2) * (i / seg);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

export function shapeFrom(pts) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

export function pathFrom(pts) {
  const s = new THREE.Path();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

export function circle2D(cx, cy, r, seg = 16, cw = false) {
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = ((cw ? -i : i) / seg) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

// Extrude a 2D shape lying on the ground plane: shape (x, y) is read as world (x, z); the solid
// spans y0 .. y0 + thickness. An optional bevel rounds the top and bottom edges without growing
// the outline.
export function extrudeXZ(shape, thickness, y0 = 0, bevel = 0, curveSegments = 8) {
  const depth = thickness - 2 * bevel;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments,
  });
  g.rotateX(Math.PI / 2); // (x, y, d) -> (x, -d, y): a proper rotation, winding is preserved
  g.translate(0, y0 + depth + bevel, 0);
  return g;
}

// Thin ribbon outline from a 2D midline polyline (for bent sheet-metal cross-sections).
export function ribbon2D(mid, t) {
  const n = mid.length;
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = mid[Math.max(i - 1, 0)], b = mid[Math.min(i + 1, n - 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    left.push([mid[i][0] - dy * t / 2, mid[i][1] + dx * t / 2]);
    right.push([mid[i][0] + dy * t / 2, mid[i][1] - dx * t / 2]);
  }
  return left.concat(right.reverse());
}

export function finish(group, anchors = {}) {
  group.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(group);
  const s = b.getSize(new THREE.Vector3());
  group.userData.size = [s.x, s.y, s.z];
  group.userData.bounds = { min: b.min.toArray(), max: b.max.toArray() };
  const a = {};
  for (const [k, v] of Object.entries(anchors)) a[k] = v.isVector3 ? v : new THREE.Vector3(...v);
  group.userData.anchors = a;
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}

export function triCount(obj) {
  let n = 0;
  obj.traverse((o) => {
    if (o.isMesh && o.geometry) {
      const g = o.geometry;
      const c = g.index ? g.index.count : g.attributes.position.count;
      n += (c / 3) * (o.isInstancedMesh ? o.count : 1);
    }
  });
  return Math.round(n);
}
