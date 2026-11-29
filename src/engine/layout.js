// The "everything laid out neatly" view: computes a resting pose on the mat for every part,
// grouped the way the kit is grouped. Purely geometric — it reads each part's local bounding
// box, lays the part on its largest face and shelf-packs the groups.
import * as THREE from '../../vendor/three/three.module.min.js';

const GAP = 0.016;
const GROUP_GAP = 0.14;
const D2R = Math.PI / 180;

function localBox(item) {
  if (item.object.isMesh) return item.object.geometry.boundingBox;
  return item.object.userData.localBox;
}

// Rotation that lays the box on its largest face with its long side along X.
function restQuaternion(box, hint) {
  if (hint) return new THREE.Quaternion().setFromEuler(new THREE.Euler(hint[0] * D2R, hint[1] * D2R, hint[2] * D2R, 'YXZ'));
  const s = box.getSize(new THREE.Vector3());
  const q = new THREE.Quaternion();
  // make the thinnest axis vertical (a little bias toward keeping Y up)
  const dims = [s.x, s.y * 0.92, s.z];
  const k = dims.indexOf(Math.min(...dims));
  let horiz;
  if (k === 0) { q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); horiz = [s.y, s.z]; }
  else if (k === 2) { q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); horiz = [s.x, s.y]; }
  else horiz = [s.x, s.z];
  if (horiz[1] > horiz[0] * 1.05) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
  return q;
}

function rotatedBox(box, q) {
  const out = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.expandByPoint(v.set(x, y, z).applyQuaternion(q));
  return out;
}

/**
 * groups: [{ id, title, note, parts: [part ids], width, rest: { 'pattern*': [rx, ry, rz] }, extras: [{ id, w, d }] }]
 * Returns { slots: Map(partId -> {p, q}), groups: [{..., box}], extras: Map(id -> {x, z, w, d}), bounds }
 */
export function computeLayout({ rig, groups, maxWidth = 1.7, frontZ = -0.45, centerX = 0 }) {
  const slots = new Map();
  const extras = new Map();
  const placedGroups = [];

  for (const g of groups) {
    const cells = [];
    for (const id of g.parts) {
      const item = rig.items.get(id);
      if (!item) continue;
      const box = localBox(item);
      let hint = null;
      for (const [pat, rot] of Object.entries(g.rest || {})) {
        if (pat === id || (pat.endsWith('*') && id.startsWith(pat.slice(0, -1)))) hint = rot;
      }
      const q = restQuaternion(box, hint);
      const rb = rotatedBox(box, q);
      const size = rb.getSize(new THREE.Vector3());
      cells.push({ id, q, rb, w: size.x, d: size.z, h: size.y });
    }
    for (const e of g.extras || []) cells.push({ extra: e.id, w: e.w, d: e.d, h: 0 });
    if (!cells.length) continue;
    if (!g.keepOrder) cells.sort((a, b) => (b.d - a.d) || (b.w - a.w));
    const limit = g.width || 0.46;
    // shelf-pack rows
    const rows = [];
    let row = { cells: [], w: 0, d: 0 };
    for (const c of cells) {
      if (row.cells.length && row.w + c.w + GAP > limit) { rows.push(row); row = { cells: [], w: 0, d: 0 }; }
      row.cells.push(c);
      row.w += (row.cells.length > 1 ? GAP : 0) + c.w;
      row.d = Math.max(row.d, c.d);
    }
    rows.push(row);
    // leave room for the group's caption so neighbouring captions do not run into each other
    const caption = 0.027 * (g.title || '').length + (g.supplied ? 0.2 : 0);
    const gw = Math.max(caption, ...rows.map((r) => r.w));
    const gd = rows.reduce((acc, r) => acc + r.d, 0) + GAP * (rows.length - 1);
    placedGroups.push({ ...g, rows, w: gw, d: gd });
  }

  // arrange groups in bands, front band first
  const bands = [];
  let band = { groups: [], w: 0, d: 0 };
  for (const g of placedGroups) {
    if (band.groups.length && (band.w + g.w + GROUP_GAP > maxWidth || g.newRow)) { bands.push(band); band = { groups: [], w: 0, d: 0 }; }
    band.groups.push(g);
    band.w += (band.groups.length > 1 ? GROUP_GAP : 0) + g.w;
    band.d = Math.max(band.d, g.d);
  }
  if (band.groups.length) bands.push(band);

  const bounds = new THREE.Box3();
  let z = frontZ;
  const outGroups = [];
  for (const b of bands) {
    let x = centerX - b.w / 2;
    for (const g of b.groups) {
      // rows run back from the band's front edge
      let rz = z;
      for (const r of g.rows) {
        let rx = x;
        for (const c of r.cells) {
          const cx = rx + c.w / 2;
          const cz = rz - c.d / 2;
          if (c.extra) extras.set(c.extra, { x: cx, z: cz, w: c.w, d: c.d });
          else {
            const centre = c.rb.getCenter(new THREE.Vector3());
            slots.set(c.id, { p: new THREE.Vector3(cx - centre.x, -c.rb.min.y + 0.0006, cz - centre.z), q: c.q });
          }
          rx += c.w + GAP;
        }
        rz -= r.d + GAP;
      }
      const box = { x0: x, x1: x + g.w, z0: z - g.d, z1: z };
      outGroups.push({ id: g.id, title: g.title, note: g.note, supplied: g.supplied, count: g.parts.length, box });
      bounds.expandByPoint(new THREE.Vector3(box.x0, 0, box.z0));
      bounds.expandByPoint(new THREE.Vector3(box.x1, 0.12, box.z1));
      x += g.w + GROUP_GAP;
    }
    z -= b.d + GROUP_GAP * 1.25;
  }
  return { slots, groups: outGroups, extras, bounds };
}
