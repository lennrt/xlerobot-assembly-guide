// IKEA RASKOG utility cart, modelled procedurally from dims.js (see the notes there: the
// numbers approximate the real cart; nothing here is IKEA CAD).
import {
  THREE, mk, place, merge, box, cyl, lathe, sweep, arcPoints, roundedRect2D, shapeFrom, pathFrom,
  extrudeXZ, extrudeBasis, ribbon2D, flat, finish,
} from './util.js';
import { CART } from './dims.js';

const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

// Midpoints of the four corner bends of the floor frame (where the castor stems screw in).
export function castorSeats() {
  const { frameHalfX: hx, frameHalfZ: hz, bendR: R, tubeY, tubeR } = CART;
  const k = R - R / Math.SQRT2;
  const y = tubeY - tubeR;
  return {
    fl: [-(hx - k), y, hz - k],
    fr: [hx - k, y, hz - k],
    rl: [-(hx - k), y, -(hz - k)],
    rr: [hx - k, y, -(hz - k)],
  };
}

// ---------------------------------------------------------------- floor frame
export function buildFrame(M) {
  const { frameHalfX: hx, frameHalfZ: hz, bendR: R, tubeY, tubeR, postR, postHalfGap, postX } = CART;
  const pts = [];
  const corners = [
    [hx - R, hz - R, 0],
    [-(hx - R), hz - R, Math.PI / 2],
    [-(hx - R), -(hz - R), Math.PI],
    [hx - R, -(hz - R), 1.5 * Math.PI],
  ];
  for (const [cx, cz, a0] of corners) {
    pts.push(...arcPoints(new THREE.Vector3(cx, tubeY, cz), X, Z, R, a0, a0 + Math.PI / 2, 10));
  }
  const geos = [sweep(pts, tubeR, 16, { closed: true, up: Y })];
  // threaded castor bosses: a short collar let into the underside of each corner bend
  for (const p of Object.values(castorSeats())) {
    geos.push(place(lathe([[0, -0.002], [0.0072, -0.002], [0.008, -0.0012], [0.008, 0.006]], 16), p[0], p[1], p[2]));
  }
  // welded socket stubs that the upright sections plug onto
  const stubR = postR + 0.0014;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      geos.push(place(
        lathe([[stubR, 0], [stubR, 0.043], [stubR - 0.0006, 0.045], [postR - 0.0002, 0.045]], 18),
        sx * postX, tubeY, sz * postHalfGap,
      ));
      // small weld fillet where the stub meets the frame tube
      geos.push(place(lathe([[stubR + 0.0022, tubeR * 0.55], [stubR + 0.0006, tubeR * 0.95], [stubR, tubeR * 1.25]], 18), sx * postX, tubeY, sz * postHalfGap));
    }
  }
  const g = new THREE.Group();
  g.name = 'cart.frame';
  g.add(mk(merge(geos), M.get('cartPaint'), 'frame'));
  return finish(g, { ...Object.fromEntries(Object.entries(castorSeats()).map(([k, v]) => ['castor_' + k, v])) });
}

// ---------------------------------------------------------------- uprights (one pair)
export function buildPosts(M) {
  const { tubeY, postR, postHalfGap, postTopY } = CART;
  const y0 = tubeY, y1 = postTopY;
  const geos = [];
  const zinc = [];
  for (const sz of [-1, 1]) {
    geos.push(place(lathe([
      [0, y0], [postR, y0], [postR, y1 - 0.007], [postR * 0.96, y1 - 0.0035], [postR * 0.82, y1 - 0.0012],
      [postR * 0.5, y1 - 0.0002], [0, y1],
    ], 18), 0, 0, sz * postHalfGap));
    // section joints: a slim swaged collar and one screw head on the outward (+X) face
    for (const f of [0.338, 0.676]) {
      const yj = y0 + (y1 - y0) * f;
      geos.push(place(lathe([[postR, -0.008], [postR + 0.0007, -0.0068], [postR + 0.0007, 0.0068], [postR, 0.008]], 18), 0, yj, sz * postHalfGap));
      zinc.push(place(lathe([[0, 0], [0.0034, 0], [0.0034, 0.0008], [0.0022, 0.0019], [0, 0.0021]], 12, 'x'), postR + 0.0005, yj - 0.0002, sz * postHalfGap));
    }
  }
  const g = new THREE.Group();
  g.name = 'cart.posts';
  g.add(mk(merge(geos), M.get('cartPaint'), 'posts'));
  g.add(mk(merge(zinc), M.get('zinc'), 'jointScrews'));
  return finish(g);
}

// ---------------------------------------------------------------- tray
let perforation = null;
function perforationTexture() {
  if (perforation) return perforation;
  if (typeof document === 'undefined') return null; // no canvas (e.g. a Node smoke test): solid floor
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  const a = 0.40 * W, b = 0.37 * H;
  const diamond = (cx, cy) => {
    ctx.beginPath();
    ctx.moveTo(cx - a, cy); ctx.lineTo(cx, cy - b); ctx.lineTo(cx + a, cy); ctx.lineTo(cx, cy + b);
    ctx.closePath(); ctx.fill();
  };
  diamond(W / 2, H / 2);
  for (const cx of [0, W]) for (const cy of [0, H]) diamond(cx, cy);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  perforation = t;
  return t;
}

// The perforated floor uses the shared 'cartMesh' material so the cart can be recoloured in
// one place; the alpha map is attached to it once here.
function meshMaterial(M) {
  const m = M.get('cartMesh');
  if (!m.alphaMap) {
    const tex = perforationTexture();
    m.side = THREE.DoubleSide;
    if (tex) {
      m.alphaMap = tex;
      m.alphaTest = 0.5;
    }
    m.needsUpdate = true;
  }
  return m;
}

const MESH_TILE = [0.0150, 0.0075]; // one diamond pitch of the expanded-metal floor (x, z)
const FLOOR_BORDER = 0.025;

function trayWall() {
  const C = CART;
  const hx0 = C.trayFloorX / 2, hz0 = C.trayFloorZ / 2;
  const rim = C.trayRimR, wall = C.trayWall, depth = C.trayDepth;
  const grow = ((C.trayOuterX / 2 - hx0) + (C.trayOuterZ / 2 - hz0)) / 2; // floor line -> rim outside
  const dTop = Math.max(grow - 2 * rim, 0);
  const r0 = Math.max(C.trayCornerR - grow, 0.012);
  const f = 0.003;

  // --- loop around the tray at the inside floor line, with outward normals
  const loop = [];
  const cseg = 9;
  const arc = (cx, cz, a0) => {
    for (let i = 0; i <= cseg; i++) {
      const a = a0 + (Math.PI / 2) * (i / cseg);
      loop.push({ x: cx + r0 * Math.cos(a), z: cz + r0 * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a), g: 0 });
    }
  };
  // shallow recesses in the upper end walls where the post pair nests
  const notch = (z) => {
    const u = (Math.abs(z) - C.postHalfGap) / 0.019;
    return Math.abs(u) < 1 ? 0.0046 * 0.5 * (1 + Math.cos(Math.PI * u)) : 0;
  };
  const end = (sx) => {
    const zs = [];
    for (let z = -0.060; z <= 0.0601; z += 0.004) zs.push(z);
    if (sx < 0) zs.reverse(); // -X end is traversed from +Z to -Z
    for (const z of zs) loop.push({ x: sx * hx0, z, nx: sx, nz: 0, g: notch(z) });
  };
  arc(hx0 - r0, hz0 - r0, 0);
  arc(-(hx0 - r0), hz0 - r0, Math.PI / 2);
  end(-1);
  arc(-(hx0 - r0), -(hz0 - r0), Math.PI);
  arc(hx0 - r0, -(hz0 - r0), 1.5 * Math.PI);
  end(1);

  // --- sheet cross-section (d = offset along the outward normal, y = height)
  const prof = [];
  for (let i = 0; i <= 3; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / 3);
    prof.push([-f + f * Math.cos(a), f + f * Math.sin(a)]);
  }
  prof.push([dTop, depth - rim]);
  const aEnd = -Math.acos((wall - rim) / rim); // where the curl meets the outside of the wall
  const rseg = 12;
  for (let i = 1; i <= rseg; i++) {
    const a = Math.PI + (aEnd - Math.PI) * (i / rseg);
    prof.push([dTop + rim + rim * Math.cos(a), depth - rim + rim * Math.sin(a)]);
  }
  prof.push([wall, f]);
  for (let i = 1; i <= 3; i++) {
    const a = -(Math.PI / 2) * (i / 3);
    prof.push([-f + (f + wall) * Math.cos(a), f + (f + wall) * Math.sin(a)]);
  }
  // split the profile at hard corners so shading stays crisp there
  const P = [];
  const brk = []; // brk[j] = true -> no quad between P[j] and P[j+1]
  for (let j = 0; j < prof.length; j++) {
    P.push(prof[j]);
    brk.push(false);
    if (j > 0 && j < prof.length - 1) {
      const a = prof[j - 1], b = prof[j], c = prof[j + 1];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const d = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
      if (d < Math.cos((50 * Math.PI) / 180)) {
        brk[brk.length - 1] = true;
        P.push(prof[j]);
        brk.push(false);
      }
    }
  }
  const sm = (y) => {
    const t = Math.min(Math.max((y - 0.028) / (0.066 - 0.028), 0), 1);
    return t * t * (3 - 2 * t);
  };
  const n = loop.length, m = P.length;
  const pos = new Float32Array(n * m * 3);
  for (let i = 0; i < n; i++) {
    const L = loop[i];
    for (let j = 0; j < m; j++) {
      const d = P[j][0] - L.g * sm(P[j][1]);
      const o = (i * m + j) * 3;
      pos[o] = L.x + d * L.nx;
      pos[o + 1] = P[j][1];
      pos[o + 2] = L.z + d * L.nz;
    }
  }
  const idx = [];
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    for (let j = 0; j < m - 1; j++) {
      if (brk[j]) continue;
      const a = i * m + j, b = i2 * m + j, c = i * m + j + 1, d = i2 * m + j + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, hx0, hz0, r0, f, wall };
}

export function buildTray(M) {
  const { geo, hx0, hz0, r0, f, wall } = trayWall();
  const g = new THREE.Group();
  g.name = 'cart.tray';
  // solid border of the floor
  const outer = shapeFrom(roundedRect2D(hx0 - f + 0.0002, hz0 - f + 0.0002, r0 - f, 8));
  const inHx = hx0 - FLOOR_BORDER, inHz = hz0 - FLOOR_BORDER, inR = Math.max(r0 - FLOOR_BORDER, 0.008);
  outer.holes.push(pathFrom(roundedRect2D(inHx, inHz, inR, 6).reverse()));
  const border = extrudeXZ(outer, wall, -wall, 0);
  g.add(mk(merge([geo, border]), M.get('cartPaint'), 'shell'));
  // perforated field
  const field = new THREE.ShapeGeometry(shapeFrom(roundedRect2D(inHx + 0.0004, inHz + 0.0004, inR, 6)));
  const uv = field.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / MESH_TILE[0], uv.getY(i) / MESH_TILE[1]);
  field.rotateX(Math.PI / 2);
  field.translate(0, -wall / 2, 0);
  const fm = mk(field, meshMaterial(M), 'floorMesh');
  g.add(fm);
  return finish(g);
}

// ---------------------------------------------------------------- tray clamp (one post pair)
export function buildClamp(M) {
  const C = CART;
  const R = C.postR + 0.0014, gap = C.postHalfGap, t = 0.002, h = 0.066;
  // cross-section midline in (z, x): wraps the outside of both posts, flat web between them
  const mid = [[gap + R, -0.007], [gap + R, 0]];
  for (let i = 1; i <= 8; i++) {
    const a = (Math.PI / 2) * (i / 8);
    mid.push([gap + R * Math.cos(a), R * Math.sin(a)]);
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 + (Math.PI / 2) * (i / 8);
    mid.push([-gap + R * Math.cos(a), R * Math.sin(a)]);
  }
  mid.push([-gap - R, -0.007]);
  const plate = extrudeBasis(shapeFrom(ribbon2D(mid, t)), h, [0, 0, 1], [1, 0, 0], [0, -h / 2, 0], 0.0005);
  // carriage bolt through the web and the tray end wall, cap nut inside the tray
  const xHead = R + t / 2;
  const xWall = C.trayFloorX / 2 - C.postX; // inside face of the tray end wall, in clamp-local x
  const bolt = [
    place(lathe([[0, 0.0036], [0.0030, 0.0034], [0.0052, 0.0026], [0.0066, 0.0012], [0.0070, 0]].reverse(), 18, 'x'), xHead, 0, 0),
    place(cyl(0.003, 0.003, xHead - xWall + 0.004, 10, 'x'), (xHead + xWall - 0.004) / 2, 0, 0),
  ];
  // cap (acorn) nut: hex base + dome pointing into the tray (-X)
  const hex = flat(cyl(0.0058, 0.0058, 0.0045, 6, 'x'));
  bolt.push(place(hex, xWall - 0.00225, 0, 0));
  bolt.push(place(lathe([[0.0048, 0], [0.0046, 0.0022], [0.0036, 0.0042], [0.0018, 0.0054], [0, 0.0058]], 14, 'x'), xWall - 0.0045, 0, 0, 0, Math.PI, 0));
  bolt.push(place(lathe([[0.0038, 0], [0.0075, 0], [0.0075, 0.0008], [0.0038, 0.0008]], 16, 'x'), xWall - 0.0008 + 0.0008, 0, 0, 0, Math.PI, 0));
  const g = new THREE.Group();
  g.name = 'cart.clamp';
  g.add(mk(plate, M.get('cartPaint'), 'plate'));
  g.add(mk(merge(bolt), M.get('zinc'), 'bolt'));
  return finish(g);
}

// ---------------------------------------------------------------- swivel castor
export function buildCastor(M, opts = {}) {
  const H = CART.castorHeight, wr = CART.castorWheelR;
  const ww = 0.022, trail = 0.021;
  const axleY = -(H - wr), axleZ = -trail;
  const g = new THREE.Group();
  g.name = 'cart.castor';

  // threaded stem + seat nut
  const metal = [
    place(cyl(0.004, 0.004, 0.017, 12), 0, 0.0085, 0),
    place(cyl(0.0036, 0.0028, 0.0012, 12), 0, 0.0176, 0),
    place(flat(cyl(0.0086, 0.0086, 0.0052, 6)), 0, -0.0026, 0),
  ];
  for (let i = 0; i < 6; i++) metal.push(place(cyl(0.00445, 0.00445, 0.0009, 12), 0, 0.003 + i * 0.0024, 0));
  // axle with two heads
  metal.push(place(cyl(0.0026, 0.0026, ww + 0.011, 10, 'x'), 0, axleY, axleZ));
  for (const s of [-1, 1]) metal.push(place(lathe([[0, 0], [0.0052, 0], [0.0052, 0.0012], [0.0036, 0.0022], [0, 0.0024]], 12, 'x'), s * (ww / 2 + 0.0045), axleY, axleZ, 0, s < 0 ? Math.PI : 0, 0));
  g.add(mk(merge(metal), M.get('zinc'), 'stem'));

  // swivel housing + fork
  const body = [
    lathe([[0, -0.0052], [0.0125, -0.0052], [0.0150, -0.0075], [0.0158, -0.012], [0.0158, -0.0175], [0.0140, -0.0205], [0, -0.0205]].reverse(), 20),
  ];
  const side = [[0.0145, -0.0150], [-0.0130, -0.0150], [axleZ - 0.0098, axleY + 0.004]];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + Math.PI * (i / 8);
    side.push([axleZ + 0.0098 * Math.cos(a), axleY + 0.0098 * Math.sin(a)]);
  }
  side.push([axleZ + 0.0098, axleY + 0.004], [0.0145, -0.0300]);
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? ww / 2 + 0.0015 + 0.003 : -(ww / 2 + 0.0015);
    body.push(extrudeBasis(shapeFrom(side), 0.003, [0, 0, 1], [0, 1, 0], [x0, 0, 0], 0.0005));
  }
  body.push(place(box(ww + 0.009, 0.0055, 0.0275, 0.0015), 0, -0.0178, 0.00075));
  g.add(mk(merge(body), M.get('plasticGrey'), 'fork'));

  // wheel: light hub with a grey tread
  const hw = ww / 2;
  const hub = lathe([
    [0.0034, -hw + 0.002], [0.0085, -hw + 0.0008], [0.0085, -hw + 0.003], [wr - 0.0075, -hw + 0.003], [wr - 0.0062, -hw + 0.0012],
    [wr - 0.0048, -hw + 0.0012], [wr - 0.0048, hw - 0.0012], [wr - 0.0062, hw - 0.0012], [wr - 0.0075, hw - 0.003],
    [0.0085, hw - 0.003], [0.0085, hw - 0.0008], [0.0034, hw - 0.002],
  ], 28, 'x');
  g.add(mk(place(hub, 0, axleY, axleZ), M.get('plasticWhite'), 'hub'));
  const tread = lathe([
    [wr - 0.0050, -hw + 0.0006], [wr - 0.0022, -hw], [wr - 0.0008, -hw + 0.0016], [wr, -hw + 0.0045],
    [wr, hw - 0.0045], [wr - 0.0008, hw - 0.0016], [wr - 0.0022, hw], [wr - 0.0050, hw - 0.0006],
  ], 32, 'x', 60);
  g.add(mk(place(tread, 0, axleY, axleZ), M.get('rubberGrey'), 'tread'));

  if (opts.locking) {
    // brake lever: a pedal trailing behind the wheel, carried on two arms outside the fork
    const tilt = 0.42;
    const lever = [place(box(ww + 0.0136, 0.0036, 0.023, 0.0015), 0, axleY + 0.0185, axleZ - 0.0395, tilt, 0, 0)];
    for (const s of [-1, 1]) {
      lever.push(place(box(0.002, 0.0042, 0.037, 0.0008), s * (ww / 2 + 0.0058), axleY + 0.0125, axleZ - 0.0245, tilt, 0, 0));
    }
    g.add(mk(merge(lever), M.get('plasticBlack'), 'brake'));
  }
  return finish(g, { stem: [0, 0, 0], contact: [0, -H, axleZ] });
}

// ---------------------------------------------------------------- assembled poses
const Q_ID = [0, 0, 0, 1];
const Q_Y180 = [0, 1, 0, 0];

export function cartLayout() {
  const C = CART;
  const seats = castorSeats();
  const trays = C.trayFloorY.map((y, i) => ({
    id: 'cart.tray.' + ['bottom', 'middle', 'top'][i], model: 'cart.tray', opts: {}, position: [0, y, 0], quaternion: Q_ID,
  }));
  const clamps = [];
  C.trayFloorY.forEach((y, i) => {
    for (const s of [1, -1]) {
      clamps.push({
        id: `cart.clamp.${['bottom', 'middle', 'top'][i]}.${s > 0 ? 'r' : 'l'}`,
        model: 'cart.clamp', opts: {},
        position: [s * C.postX, y + C.trayDepth * 0.52, 0],
        quaternion: s > 0 ? Q_ID : Q_Y180,
      });
    }
  });
  const castor = (key, locking) => ({
    id: 'castor.' + key, model: 'cart.castor', opts: { locking }, position: seats[key], quaternion: Q_ID,
  });
  return {
    frame: { id: 'cart.frame', model: 'cart.frame', opts: {}, position: [0, 0, 0], quaternion: Q_ID },
    posts: [
      { id: 'cart.posts.r', model: 'cart.posts', opts: {}, position: [C.postX, 0, 0], quaternion: Q_ID },
      { id: 'cart.posts.l', model: 'cart.posts', opts: {}, position: [-C.postX, 0, 0], quaternion: Q_Y180 },
    ],
    trays,
    clamps,
    castors: [castor('fl', false), castor('fr', false), castor('rl', true), castor('rr', true)],
  };
}
