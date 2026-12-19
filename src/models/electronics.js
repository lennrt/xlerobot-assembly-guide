// Electronics and power: generic, unbranded stand-ins sized from the parts named in the
// XLeRobot bill of materials. Anchors mark connector mouths for cable routing.
import {
  THREE, mk, place, merge, box, cyl, lathe, sweep, roundedRect2D, shapeFrom, pathFrom, circle2D,
  extrudeXZ, extrudeBasis, ribbon2D, finish,
} from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A connector on a flat face: a metal (or plastic) shell standing slightly proud of the face
// and a dark mouth on its front. face is '+x' | '-x' | '+z' | '-z'; w is the size along the face.
function port(shells, mouths, at, face, w, h, proud = 0.0008, r = 0.0006) {
  const [x, y, z] = at;
  const alongX = face[1] === 'z';
  const s = face[0] === '+' ? 1 : -1;
  const sx = alongX ? w : proud * 2, sz = alongX ? proud * 2 : w;
  shells.push(place(box(sx, h, sz, Math.min(r, h * 0.45, proud * 0.9), 1), x, y, z));
  const mw = Math.max(w - 0.0018, w * 0.7), mh = Math.max(h - 0.0018, h * 0.5);
  const mx = alongX ? mw : 0.0003, mz = alongX ? 0.0003 : mw;
  mouths.push(place(box(mx, mh, mz), x + (alongX ? 0 : s * proud), y, z + (alongX ? s * proud : 0)));
  return V(x + (alongX ? 0 : s * (proud + 0.0004)), y, z + (alongX ? s * (proud + 0.0004) : 0));
}

// ---------------------------------------------------------------- bus-servo adapter board
export function buildBusServoBoard(M) {
  const hx = 0.021, hz = 0.0165, t = 0.0016;
  const g = new THREE.Group();
  g.name = 'board.busServo';

  const pcb = shapeFrom(roundedRect2D(hx, hz, 0.002, 4));
  const holes = [[-0.0185, -0.014], [0.0185, -0.014], [-0.0185, 0.014], [0.0185, 0.014]];
  for (const [x, z] of holes) pcb.holes.push(pathFrom(circle2D(x, z, 0.0015, 14, true)));
  g.add(mk(extrudeXZ(pcb, t, 0, 0), M.get('pcbBlack'), 'pcb'));

  const gold = [], metal = [], dark = [], black = [], white = [], blue = [], yellow = [];
  for (const [x, z] of holes) {
    // Representative insulating spacer and insert, seated through the plate.
    black.push(place(lathe([[0.0011, -0.002], [0.0031, -0.002], [0.0031, 0],
      [0.0011, 0], [0.0011, -0.002]], 28), x, 0, z));
    gold.push(place(lathe([[0.001, -0.006], [0.00245, -0.006], [0.00245, -0.002],
      [0.001, -0.002], [0.001, -0.006]], 24), x, 0, z));
    for (const [y, rot] of [[t + 0.00004, -Math.PI / 2], [-0.00004, Math.PI / 2]]) {
      const ring = new THREE.RingGeometry(0.0015, 0.0026, 16);
      gold.push(place(ring, x, y, z, rot, 0, 0));
    }
  }
  const top = t;
  // USB-C socket (data) on the -X edge
  const usbZ = -0.0078;
  metal.push(place(box(0.0074, 0.0032, 0.0090, 0.0013), -hx + 0.0027, top + 0.0016, usbZ));
  dark.push(place(box(0.0003, 0.0018, 0.0070, 0.0007, 1), -hx - 0.0010, top + 0.0016, usbZ));
  // DC barrel jack next to it
  const dcZ = 0.0062, dcY = top + 0.0058;
  black.push(place(box(0.0138, 0.0110, 0.0090, 0.0007), -hx + 0.0064, top + 0.0055, dcZ));
  metal.push(place(lathe([[0.0031, 0], [0.0039, 0], [0.0039, 0.0006], [0.0031, 0.0006]], 20, 'x'), -hx - 0.0011, dcY, dcZ));
  dark.push(place(cyl(0.0031, 0.0031, 0.0003, 20, 'x'), -hx - 0.0006, dcY, dcZ));
  metal.push(place(cyl(0.0010, 0.0010, 0.0016, 10, 'x'), -hx - 0.0006, dcY, dcZ));
  // two 3-pin servo bus headers on the +X edge
  const servoZ = [-0.0078, 0.0036];
  for (const z of servoZ) {
    white.push(place(box(0.0060, 0.0060, 0.0080, 0.0005), hx - 0.0028, top + 0.0030, z));
    dark.push(place(box(0.0003, 0.0040, 0.0060), hx + 0.00035, top + 0.0032, z));
    for (const dz of [-0.0020, 0, 0.0020]) gold.push(place(box(0.0030, 0.0006, 0.0006), hx - 0.0006, top + 0.0030, z + dz));
  }
  // screw terminal for bare-wire power
  blue.push(place(box(0.0102, 0.0078, 0.0070, 0.0006), -0.0012, top + 0.0039, hz - 0.0040));
  for (const dx of [-0.0025, 0.0025]) {
    metal.push(place(cyl(0.0017, 0.0017, 0.0006, 12), -0.0012 + dx, top + 0.0080, hz - 0.0046));
    dark.push(place(box(0.0028, 0.0026, 0.0003), -0.0012 + dx, top + 0.0030, hz - 0.00045));
  }
  // ICs, crystal, passives
  const chip = [
    place(box(0.0062, 0.0010, 0.0062, 0.0002, 1), 0.0022, top + 0.0005, -0.0052),
    place(box(0.0050, 0.0015, 0.0040, 0.0002, 1), 0.0098, top + 0.00075, 0.0118),
    place(box(0.0030, 0.0011, 0.0030, 0.0002, 1), -0.0052, top + 0.00055, -0.0012),
  ];
  metal.push(place(box(0.0050, 0.0013, 0.0021, 0.0005), -0.0050, top + 0.00065, -0.0128));
  const passives = [[0.0085, -0.0122], [0.0105, -0.0122], [0.0008, 0.0018], [0.0030, 0.0018], [-0.0100, -0.0042], [0.0118, -0.0018], [0.0062, 0.0052], [-0.0078, 0.0128]];
  passives.forEach(([x, z], i) => (i % 2 ? gold : chip).push(place(box(0.0016, 0.0007, 0.0008), x, top + 0.00035, z)));
  // A/B selector jumpers
  for (const x of [-0.0118, -0.0086]) {
    black.push(place(box(0.0026, 0.0024, 0.0052), x, top + 0.0012, -0.0128 + 0.0008));
    yellow.push(place(box(0.0027, 0.0052, 0.0050, 0.0004), x, top + 0.0044, -0.0128 + 0.0008));
  }
  g.add(mk(merge(gold), M.get('gold'), 'pads'));
  g.add(mk(merge(metal), M.get('zinc'), 'shells'));
  g.add(mk(merge(dark), M.get('chip'), 'mouths'));
  g.add(mk(merge(chip), M.get('chip'), 'ics'));
  g.add(mk(merge(black), M.get('plasticBlack'), 'jack'));
  g.add(mk(merge(white), M.get('plasticWhite'), 'headers'));
  g.add(mk(merge(blue), M.variant('plasticWhite', { color: 0x2a6fd6 }), 'terminal'));
  g.add(mk(merge(yellow), M.variant('plasticWhite', { color: 0xf2c200 }), 'jumpers'));
  g.add(mk(place(box(0.0016, 0.0006, 0.0008), 0.0135, top + 0.0003, 0.0128), M.get('ledRed'), 'led'));
  return finish(g, {
    usbC: V(-hx - 0.0014, top + 0.0016, usbZ),
    dcJack: V(-hx - 0.0016, dcY, dcZ),
    servoA: V(hx + 0.0008, top + 0.0032, servoZ[0]),
    servoB: V(hx + 0.0008, top + 0.0032, servoZ[1]),
  });
}

// ---------------------------------------------------------------- Raspberry Pi 5 in a vented case
export function buildPiCase(M) {
  const L = 0.095, W = 0.065, H = 0.030;
  const g = new THREE.Group();
  g.name = 'pi.case';
  const baseH = 0.019, lidH = H - baseH;
  g.add(mk(place(box(L, baseH, W, 0.005, 3), 0, baseH / 2, 0), M.get('plasticWhite'), 'base'));
  g.add(mk(place(box(L - 0.0008, lidH + 0.004, W - 0.0008, 0.004, 3), 0, baseH + lidH / 2 - 0.002, 0), M.variant('plasticWhite', { color: 0xb5173a, roughness: 0.45 }), 'lid'));
  const metal = [], dark = [];
  const a = {};
  const xf = L / 2;
  // +X end: two stacked USB-A pairs and Ethernet
  const usbZ = [-0.0215, -0.0040];
  let n = 1;
  for (const z of usbZ) {
    for (const y of [0.0068, 0.0142]) a['usbA' + n++] = port(metal, dark, [xf, y, z], '+x', 0.0138, 0.0058, 0.0012);
  }
  port(metal, dark, [xf, 0.0108, 0.0170], '+x', 0.0160, 0.0135, 0.0012);
  // -Z side: USB-C power and two micro-HDMI
  const zf = -W / 2;
  a.usbC = port(metal, dark, [-0.0340, 0.0072, zf], '-z', 0.0092, 0.0034, 0.0008);
  a.hdmi = port(metal, dark, [-0.0190, 0.0072, zf], '-z', 0.0070, 0.0034, 0.0008);
  port(metal, dark, [-0.0055, 0.0072, zf], '-z', 0.0070, 0.0034, 0.0008);
  // vents in the lid and a status light pipe
  for (let i = 0; i < 9; i++) dark.push(place(box(0.0024, 0.0003, 0.030, 0.0001, 1), -0.020 + i * 0.0052, H + 0.00012, 0.004));
  g.add(mk(merge(metal), M.get('zinc'), 'ports'));
  g.add(mk(merge(dark), M.get('chip'), 'mouths'));
  g.add(mk(place(box(0.0003, 0.0012, 0.0030), -xf - 0.0001, 0.0090, 0.018), M.get('ledGreen'), 'led'));
  const feet = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) feet.push(place(cyl(0.004, 0.004, 0.0008, 12), sx * (L / 2 - 0.012), 0.0004, sz * (W / 2 - 0.012)));
  g.add(mk(merge(feet), M.get('rubberBlack'), 'feet'));
  return finish(g, a);
}

// ---------------------------------------------------------------- slim 4-port USB hub
export function buildUsbHub(M) {
  const L = 0.105, W = 0.030, H = 0.010;
  const g = new THREE.Group();
  g.name = 'usb.hub';
  g.add(mk(place(box(L, H, W, 0.0038, 3), 0, H / 2, 0), M.variant('plasticBlack', { color: 0x25272b, roughness: 0.42 }), 'body'));
  const metal = [], dark = [];
  const a = {};
  [-0.0345, -0.0115, 0.0115, 0.0345].forEach((x, i) => {
    a['p' + (i + 1)] = port(metal, dark, [x, H / 2, W / 2], '+z', 0.0132, 0.0056, 0.0007);
  });
  g.add(mk(place(box(0.0022, 0.0003, 0.0022), L / 2 - 0.008, H + 0.0001, 0), M.variant('ledGreen', { color: 0x9ad7ff, emissive: 0x3aa8ff }), 'led'));
  // captive lead with a moulded USB-A plug
  const p = [V(-L / 2 + 0.002, H / 2, 0), V(-L / 2 - 0.012, H / 2, 0), V(-L / 2 - 0.028, H / 2 - 0.001, 0.005), V(-L / 2 - 0.043, 0.0042, 0.014), V(-L / 2 - 0.054, 0.0042, 0.026), V(-L / 2 - 0.060, 0.0042, 0.040)];
  const curve = new THREE.CatmullRomCurve3(p, false, 'centripetal');
  const relief = place(lathe([[0.0034, 0], [0.0030, 0.006], [0.0020, 0.011]], 16, 'x'), -L / 2, H / 2, 0, 0, Math.PI, 0);
  g.add(mk(relief, M.get('cableBlack'), 'relief'));
  g.add(mk(sweep(curve.getPoints(22), 0.0017, 12), M.get('cableBlack'), 'lead'));
  const end = p[p.length - 1];
  const boot = place(box(0.0125, 0.0068, 0.020, 0.0018), end.x, 0.0042, end.z + 0.009);
  g.add(mk(boot, M.get('plasticBlack'), 'plugBoot'));
  g.add(mk(place(box(0.0120, 0.0045, 0.0120, 0.0005), end.x, 0.0042, end.z + 0.0245), M.get('zinc'), 'plug'));
  a.up = V(-L / 2 - 0.010, H / 2, 0);
  for (const o of g.children) if (['lead', 'plugBoot', 'plug'].includes(o.name)) o.userData.looseLead = true;
  g.add(mk(merge(metal), M.get('zinc'), 'ports'));
  g.add(mk(merge(dark), M.get('chip'), 'mouths'));
  return finish(g, a);
}

// ---------------------------------------------------------------- compact DC power station
export function buildPowerStation(M) {
  const W = 0.124, D = 0.120, H = 0.200, foot = 0.003;
  const g = new THREE.Group();
  g.name = 'power.station';
  const shell = M.variant('plasticBlack', { color: 0x30343a, roughness: 0.62 });
  const trim = M.variant('plasticBlack', { color: 0x15171a, roughness: 0.28 });
  g.add(mk(place(box(W, H - foot, D, 0.016, 4), 0, foot + (H - foot) / 2, 0), shell, 'body'));
  // waist band and front fascia
  g.add(mk(place(box(W + 0.0012, 0.012, D + 0.0012, 0.006, 2), 0, 0.118, 0), M.variant('plasticBlack', { color: 0x3d4249, roughness: 0.5 }), 'band'));
  const zf = D / 2;
  const dark = [place(box(0.098, 0.060, 0.0016, 0.0008, 1), 0, 0.157, zf + 0.0002)];
  dark.push(place(box(0.098, 0.050, 0.0016, 0.0008, 1), 0, 0.080, zf + 0.0002));
  const metal = [], mouths = [];
  const a = {};
  const py = 0.090;
  [-0.030, -0.012, 0.006].forEach((x, i) => {
    a['usbC' + (i + 1)] = port(metal, mouths, [x, py, zf + 0.0010], '+z', 0.0094, 0.0036, 0.0006);
  });
  a.usbA = port(metal, mouths, [0.030, py, zf + 0.0010], '+z', 0.0135, 0.0058, 0.0006);
  // 12 V barrel-style DC outlet below the USB row
  metal.push(place(lathe([[0.0090, 0], [0.0112, 0], [0.0112, 0.0012], [0.0090, 0.0012]], 24, 'z'), -0.024, 0.066, zf + 0.0008));
  mouths.push(place(cyl(0.0090, 0.0090, 0.0004, 24, 'z'), -0.024, 0.066, zf + 0.0013));
  a.dc = V(-0.024, 0.066, zf + 0.002);
  // display, charge bars, power button, light bar
  g.add(mk(place(box(0.052, 0.024, 0.0008, 0.0003, 1), -0.012, 0.160, zf + 0.0012), M.get('lens'), 'display'));
  const glow = M.variant('ledGreen', { color: 0x9fe9ff, emissive: 0x4fd0f5, emissiveIntensity: 0.9 });
  const bars = [];
  for (let i = 0; i < 4; i++) bars.push(place(box(0.0050, 0.0090, 0.0003), -0.029 + i * 0.0068, 0.160, zf + 0.0017));
  bars.push(place(box(0.0100, 0.0020, 0.0003), 0.004, 0.1645, zf + 0.0017), place(box(0.0140, 0.0020, 0.0003), 0.006, 0.1565, zf + 0.0017));
  g.add(mk(merge(bars), glow, 'readout'));
  g.add(mk(place(lathe([[0, 0], [0.0064, 0], [0.0064, 0.0012], [0.0052, 0.0020], [0, 0.0020]], 20, 'z'), 0.033, 0.160, zf + 0.0010), M.get('plasticGrey'), 'button'));
  g.add(mk(place(box(0.090, 0.0060, 0.0010, 0.0004, 1), 0, 0.1805, zf + 0.0011), M.variant('plasticWhite', { color: 0xfff3d6, emissive: 0xffdc9a, emissiveIntensity: 0.55, roughness: 0.5 }), 'lightBar'));
  // side vents
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) dark.push(place(box(0.0006, 0.0030, 0.058, 0.0002, 1), s * (W / 2 + 0.0001), 0.040 + i * 0.0072, 0));
  g.add(mk(merge(dark), trim, 'fascia'));
  g.add(mk(merge(metal), M.get('zinc'), 'ports'));
  g.add(mk(merge(mouths), M.get('chip'), 'mouths'));
  // carry strap across the top, on two anchors
  const mid = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16, x = -0.044 + 0.088 * u;
    mid.push([x, H - 0.001 + 0.024 * Math.sin(Math.PI * u) ** 0.8]);
  }
  const strap = extrudeBasis(shapeFrom(ribbon2D(mid, 0.0028)), 0.026, [1, 0, 0], [0, 1, 0], [0, 0, -0.013], 0.0006);
  g.add(mk(strap, M.get('rubberBlack'), 'strap'));
  const anchors = [];
  for (const s of [-1, 1]) anchors.push(place(box(0.014, 0.005, 0.032, 0.002), s * 0.044, H + 0.0012, 0));
  g.add(mk(merge(anchors), M.variant('plasticBlack', { color: 0x3d4249, roughness: 0.5 }), 'strapAnchors'));
  const feet = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) feet.push(place(cyl(0.009, 0.008, foot + 0.002, 14), sx * (W / 2 - 0.022), (foot + 0.002) / 2, sz * (D / 2 - 0.022)));
  g.add(mk(merge(feet), M.get('rubberBlack'), 'feet'));
  return finish(g, a);
}

// ---------------------------------------------------------------- 12 V / 8 A desktop power brick
export function buildAdapter12v(M) {
  const L = 0.130, W = 0.056, H = 0.033;
  const g = new THREE.Group();
  g.name = 'power.adapter12v';
  g.add(mk(place(box(L, H, W, 0.006, 3), 0, H / 2, 0), M.get('plasticBlack'), 'body'));
  g.add(mk(place(box(0.074, 0.0003, 0.036, 0.0001, 1), -0.006, H + 0.00012, 0), M.get('label'), 'label'));
  const ink = [];
  [[-0.030, -0.011, 0.022], [-0.026, -0.006, 0.030], [-0.026, -0.001, 0.030], [-0.031, 0.004, 0.020], [-0.022, 0.010, 0.038]].forEach(([x, z, w]) => {
    ink.push(place(box(w, 0.0002, 0.0018), x + w / 2 - 0.006, H + 0.00032, z));
  });
  ink.push(place(box(0.011, 0.0002, 0.011), 0.022, H + 0.00032, -0.007), place(box(0.011, 0.0002, 0.006), 0.022, H + 0.00032, 0.008));
  // IEC inlet on the -X end
  const dark = [place(box(0.0010, 0.019, 0.027, 0.0004, 1), -L / 2 - 0.0001, H / 2, 0)];
  const metal = [];
  for (const [y, z] of [[H / 2 + 0.004, 0], [H / 2 - 0.004, -0.007], [H / 2 - 0.004, 0.007]]) metal.push(place(box(0.0040, 0.0050, 0.0016), -L / 2 + 0.0006, y, z));
  ink.push(...dark);
  g.add(mk(merge(ink), M.get('chip'), 'print'));
  g.add(mk(place(box(0.0022, 0.0004, 0.0022), 0.050, H + 0.0001, 0.018), M.get('ledGreen'), 'led'));
  // DC lead: strain relief, a short curl of cable, barrel plug
  const y0 = H / 2;
  const relief = place(lathe([[0.0062, 0], [0.0056, 0.005], [0.0046, 0.013], [0.0036, 0.022], [0.0030, 0.024]], 14, 'x'), L / 2 - 0.0005, y0, 0);
  const pts = [V(L / 2 + 0.020, y0, 0), V(L / 2 + 0.036, y0 - 0.004, 0.003), V(L / 2 + 0.052, 0.0075, 0.012), V(L / 2 + 0.066, 0.0048, 0.022), V(L / 2 + 0.078, 0.0048, 0.026), V(L / 2 + 0.090, 0.0048, 0.026)];
  const cable = sweep(new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(26), 0.0024, 10);
  g.add(mk(relief, M.get('cableBlack'), 'relief'));
  g.add(mk(cable, M.get('cableBlack'), 'lead'));
  const e = pts[pts.length - 1];
  g.add(mk(place(lathe([[0.0030, 0], [0.0046, 0.002], [0.0046, 0.020], [0.0034, 0.023]], 14, 'x'), e.x - 0.001, e.y, e.z), M.get('plasticBlack'), 'plugBoot'));
  metal.push(place(lathe([[0.00275, 0], [0.00275, 0.0095], [0.0022, 0.0105], [0.00105, 0.0105], [0.00105, 0.004]], 14, 'x'), e.x + 0.022, e.y, e.z));
  g.add(mk(merge(metal.slice(0, 3)), M.get('zinc'), 'contacts'));
  g.add(mk(metal[3], M.get('zinc'), 'plug'));
  for (const o of g.children) if (['lead', 'plugBoot', 'plug'].includes(o.name)) o.userData.looseLead = true;
  return finish(g, { dcOut: V(L / 2 + 0.022, y0, 0), acIn: V(-L / 2 - 0.001, H / 2, 0) });
}
