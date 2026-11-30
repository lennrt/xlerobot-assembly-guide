// What is in the kit, how the parts are named and grouped, and where things sit on the table.
// Edit freely: names, descriptions and groups here drive the parts layout and the labels.
//
// Kit contents follow the retailer's listing and may differ between batches. Geometry comes
// from the upstream open-hardware CAD (XLeRobot 0.4.0, SO-ARM100). See README.md.

export const VARIANTS = {
  kit: {
    label: 'Kit only',
    short: 'Kit only',
    blurb: 'Everything the kit builds on its own: both arms, the head, the arm base and two finished drive-wheel modules, wired on a table.',
  },
  cart: {
    label: 'With the IKEA RÅSKOG cart',
    short: 'With cart',
    blurb: 'The complete mobile robot: the same sub-assemblies mounted on an IKEA RÅSKOG utility cart (bought separately).',
  },
};

// How the two arms arrived. Some kits ship them assembled; the guide then leaves out the two
// arm chapters and starts with both arms finished.
export const ARMS = {
  loose: { label: 'Arms as loose parts', short: 'Loose arms' },
  assembled: { label: 'Arms came assembled', short: 'Assembled arms' },
};

export const KIT = {
  product: 'XLeRobot 0.4.0 dual-arm kit (dual arm + base expansion)',
  inTheKit: [
    ['2', 'SO-101 arms: 6 motors each, a control board and the printed parts'],
    ['4', 'extra motors: 2 for the head, 2 for the drive wheels'],
    ['3', 'USB cameras: one per wrist, one for the head'],
    ['2', '12 V power supplies'],
    ['2', '5 inch (127 mm) wheels with 30×37×4 mm bearings'],
    ['1', 'set of printed parts: arm base, centre shell, neck, head mount, wheel mounts and hubs'],
    ['1', 'bag of screws, nuts and motor cables'],
  ],
  // the first line of the list when the arms came assembled
  armsAssembled: ['2', 'SO-101 arms, assembled: 6 motors and a control board on each'],
  youSupply: [
    ['IKEA RÅSKOG cart', 'only for the mobile build'],
    ['Raspberry Pi 5 or a laptop', 'plus a USB hub: two boards and three cameras make five USB devices'],
    ['Tools', 'Phillips PH0/PH1 screwdriver, 2.5 mm hex key, flush cutters, a marker'],
    ['USB-C power station (optional)', 'to drive without a mains lead, with two USB-C to 12 V cables'],
  ],
};

// Which motor ID goes where, from the upstream xlerobot_2wheels driver.
export const MOTOR_PLAN = [
  { title: 'Left arm\'s control board', rows: [['1–6', 'left arm: shoulder pan, shoulder lift, elbow, wrist flex, wrist roll, gripper'], ['7', 'head, turning left and right'], ['8', 'head, tilting up and down']] },
  { title: 'Right arm\'s control board', rows: [['1–6', 'right arm, same order'], ['9', 'left drive wheel'], ['10', 'right drive wheel']] },
];

const ARM_NAMES = {
  base: ['Arm base', 'Printed. Holds motor 1 and clamps to the turntable.'],
  baseHolder: ['Base motor holder', 'Printed. Slides over motor 1.'],
  plate: ['Controller mounting plate', 'Printed. Carries the motor control board at the back of the base.'],
  board: ['Control board', 'USB-C to the computer, a 12 V power socket and two 3-pin motor ports.'],
  shoulder: ['Shoulder', 'Printed (rotation-pitch part). Bolts to both horns of motor 1.'],
  shoulderHolder: ['Shoulder motor holder', 'Printed. Closes the pocket for motor 2.'],
  upper: ['Upper arm', 'Printed. Bolts to both horns of motor 2.'],
  forearm: ['Forearm', 'Printed (under arm). Bolts to both horns of motor 3.'],
  wristHolder: ['Wrist motor holder', 'Printed. Closes the pocket for motor 4.'],
  wrist: ['Wrist', 'Printed (roll-pitch part). Carries motor 5.'],
  gripper: ['Gripper body', 'Printed (fixed jaw). Carries motor 6.'],
  jaw: ['Moving jaw', 'Printed. Bolts to both horns of motor 6.'],
  camMount: ['Wrist camera mount', 'Printed. Two M3 screws into nuts in the gripper body.'],
  cam: ['Wrist camera', '2 MP USB camera module, 32×32 mm.'],
};
const JOINT_NAMES = { 1: 'shoulder pan', 2: 'shoulder lift', 3: 'elbow', 4: 'wrist flex', 5: 'wrist roll', 6: 'gripper', 7: 'turning the head', 8: 'tilting the head', 9: 'left wheel', 10: 'right wheel' };
const FIXED = {
  'T.baseL': ['Arm base (left half)', 'Printed. Carries the left turntable.'],
  'T.baseR': ['Arm base (right half)', 'Printed. Carries the right turntable.'],
  'T.center': ['Centre shell', 'Printed. Bridges the two halves; the neck stands on it and cables run through it.'],
  'T.tableL': ['Arm turntable', 'Printed. One under each arm: it lets you choose which way the arm faces.'],
  'T.tableR': ['Arm turntable', 'Printed. One under each arm: it lets you choose which way the arm faces.'],
  'H.neck': ['Neck', 'Printed lattice tower, hollow for cables.'],
  'H.gimbalBase': ['Gimbal base', 'Printed. Holds the head yaw motor (ID 7).'],
  'H.gimbalYaw': ['Gimbal yaw link', 'Printed. Turns on motor 7 and holds the pitch motor (ID 8).'],
  'H.bracket': ['Head camera bracket', 'Printed. Bolts to both horns of motor 8.'],
  'H.cam': ['Head camera', '2 MP USB camera module, 32×32 mm.'],
  'C.frame': ['Cart base frame', 'IKEA RÅSKOG. The floor tube loop the castors screw into.'],
  'C.postsA': ['Cart uprights', 'IKEA RÅSKOG. One pair per short end.'],
  'C.postsB': ['Cart uprights', 'IKEA RÅSKOG. One pair per short end.'],
  'E.pi': ['Raspberry Pi 5 in a case', 'You supply this (or use a laptop).'],
  'E.hub': ['USB hub', 'You supply this. Two boards and three cameras are five USB devices.'],
  'P.psu1': ['12 V 8 A power supply', 'One per motor control board.'],
  'P.psu2': ['12 V 8 A power supply', 'One per motor control board.'],
  'X.screwdriver': ['Phillips screwdriver', 'PH0/PH1 for the small motor screws.'],
  'X.hexKey': ['2.5 mm hex key', 'For the M3 socket screws.'],
  'X.cutter': ['Flush cutters', 'To open the cart mesh for cables, and to trim print supports.'],
  'X.marker': ['Paint marker', 'To write the motor ID on every motor.'],
};

// Human name and one-line description for any part id.
export function describe(id) {
  if (FIXED[id]) return { name: FIXED[id][0], note: FIXED[id][1] };
  let m = /^([LR])\.s(\d)(\.h[di])?$/.exec(id);
  if (m) {
    const side = m[1] === 'L' ? 'Left' : 'Right';
    if (m[3]) return { name: `${m[3] === '.hd' ? 'Drive' : 'Idler'} horn · motor ${m[1]}${m[2]}`, note: m[3] === '.hd' ? 'Brass disc on the splined output shaft, held by one M3×6.' : 'Free-turning disc on the back of the servo; no screw.' };
    return { name: `${side} arm motor ${m[2]} · ID ${m[2]}`, note: `STS3215 12 V motor for the ${JOINT_NAMES[m[2]]}. On the ${side.toLowerCase()} arm's control board.` };
  }
  m = /^H\.s([78])(\.h[di])?$/.exec(id);
  if (m) return m[2] ? { name: `${m[2] === '.hd' ? 'Drive' : 'Idler'} horn · motor H${m[1]}`, note: '' } : { name: `Head motor · ID ${m[1]}`, note: `STS3215 12 V motor for ${JOINT_NAMES[m[1]]}. On the left arm's control board.` };
  m = /^W([LR])\.(.+)$/.exec(id);
  if (m) {
    const side = m[1] === 'L' ? 'left' : 'right';
    const n = m[1] === 'L' ? 9 : 10;
    const map = {
      mount: [`${side === 'left' ? 'Left' : 'Right'} wheel mount`, 'Printed. Cradles the corner of the cart frame and holds the wheel motor.'],
      clip: ['Tube clip', 'Printed. Closes over the cart tube; two screws.'],
      hub: ['Wheel hub', 'Printed. Bolts to the motor horn; its boss runs in the bearing.'],
      cap: ['Wheel cap', 'Printed. Clamps the wheel against the hub with five long screws.'],
      wheel: ['Walker wheel (5 in)', '127 mm wheel with a grey tyre. Sold as a replacement wheel for walking frames.'],
      bearing: ['Bearing 30×37×4', 'Thin bearing that takes the load off the motor shaft.'],
    };
    if (map[m[2]]) return { name: map[m[2]][0], note: map[m[2]][1] };
    if (/^s\d+$/.test(m[2])) return { name: `${side === 'left' ? 'Left' : 'Right'} drive motor · ID ${n}`, note: `STS3215 12 V motor. On the right arm's control board.` };
    if (/\.hd$/.test(m[2])) return { name: `Drive horn · motor W${n}`, note: '' };
  }
  m = /^([LR])\.(\w+)$/.exec(id);
  if (m && ARM_NAMES[m[2]]) return { name: `${ARM_NAMES[m[2]][0]}${m[2] === 'board' ? ` · ${m[1] === 'L' ? 'left' : 'right'} arm` : ''}`, note: ARM_NAMES[m[2]][1], side: m[1] };
  if (/^C\.tray/.test(id)) return { name: 'Cart tray', note: 'IKEA RÅSKOG. Three identical steel trays with a mesh floor.' };
  if (/^C\.clamp/.test(id)) return { name: 'Tray clamp', note: 'IKEA RÅSKOG. Clamp plate, carriage bolt and cap nut.' };
  if (/^C\.castor\.f/.test(id)) return { name: 'Castor (spare)', note: 'IKEA RÅSKOG. The two front castors are not fitted: the drive wheels take their place.' };
  if (/^C\.castor/.test(id)) return { name: 'Locking castor', note: 'IKEA RÅSKOG. Fitted to the two rear corners.' };
  return { name: id, note: '' };
}

// Finished sub-assemblies, as a later chapter refers to them when it brings them in.
export const ASSEMBLIES = {
  L: 'the left arm',
  R: 'the right arm',
  head: 'the head',
  top: 'the arm base with both arms and the head',
  WL: 'the left wheel module',
  WR: 'the right wheel module',
};

// How something that came assembled is captioned where it waits at the start.
export const PREBUILT_NAMES = { L: 'SO-101 arm', R: 'SO-101 arm' };

const ARM_PRINTS = ['base', 'baseHolder', 'plate', 'shoulder', 'shoulderHolder', 'upper', 'forearm', 'wristHolder', 'wrist', 'gripper', 'jaw', 'camMount'];

// Groups of the parts layout, front band first. `width` is the row length in metres.
// `skip` holds the parts that are not loose at the start (arms that came assembled).
export function layoutGroups(robot, variant, skip = new Set()) {
  const ids = Object.keys(robot.parts).filter((id) => !skip.has(id));
  const has = (id) => !!robot.parts[id] && !skip.has(id);
  const servos = ids.filter((id) => robot.parts[id].kind === 'servo');
  const horns = ids.filter((id) => robot.parts[id].kind === 'horn');
  const groups = [
    { id: 'armL', title: 'Left arm prints', parts: ARM_PRINTS.map((n) => 'L.' + n).filter(has), width: 0.44 },
    { id: 'servos', title: `Motors × ${servos.length}`, note: 'STS3215, 12 V', parts: servos, width: 0.4, keepOrder: true, rest: { '*': [0, 180, 0] } },
    { id: 'armR', title: 'Right arm prints', parts: ARM_PRINTS.map((n) => 'R.' + n).filter(has), width: 0.44 },
    { id: 'horns', title: 'Horns', parts: horns, width: 0.2 },
    { id: 'base', title: 'Base, neck & head', parts: ['T.baseL', 'T.baseR', 'T.center', 'T.tableL', 'T.tableR', 'H.neck', 'H.gimbalBase', 'H.gimbalYaw', 'H.bracket'].filter(has), width: 0.62, newRow: true },
    { id: 'wheels', title: 'Drive wheels', parts: ['WL.wheel', 'WR.wheel', 'WL.mount', 'WR.mount', 'WL.hub', 'WR.hub', 'WL.cap', 'WR.cap', 'WL.bearing', 'WR.bearing', 'WL.clip', 'WR.clip'].filter(has), width: 0.42 },
    { id: 'electronics', title: 'Electronics', parts: ['L.board', 'R.board', 'L.cam', 'R.cam', 'H.cam', 'P.psu1', 'P.psu2'].filter(has), width: 0.3 },
    { id: 'fasteners', title: 'Fasteners', parts: [], width: 0.26, extras: [] },
    { id: 'tools', title: 'Tools', supplied: true, parts: ['X.screwdriver', 'X.hexKey', 'X.cutter', 'X.marker'].filter(has), width: 0.2 },
    { id: 'compute', title: 'Computer', supplied: true, parts: ['E.pi', 'E.hub'].filter(has), width: 0.2 },
  ];
  if (skip.size) {
    // arms that came assembled: what is left of the two "arm prints" groups is one small group
    const rest = groups.filter((g) => g.id === 'armL' || g.id === 'armR').flatMap((g) => g.parts);
    const at = groups.findIndex((g) => g.id === 'armL');
    groups.splice(at, 1, { id: 'armRest', title: 'For the arms', parts: rest, width: 0.3 });
    groups.splice(groups.findIndex((g) => g.id === 'armR'), 1);
  }
  if (variant === 'cart') {
    groups.push({ id: 'cart', title: 'IKEA RÅSKOG cart', supplied: true, newRow: true, width: 1.9,
      parts: ids.filter((id) => id.startsWith('C.')), rest: { 'C.posts*': [0, 0, 90] } });
  }
  return groups.filter((g) => g.parts.length || g.extras);
}

// Parts that exist only on the bench (never bolted to the robot).
export const LOOSE_PARTS = [
  { id: 'X.screwdriver', model: 'tool.screwdriver' },
  { id: 'X.hexKey', model: 'tool.hexKey' },
  { id: 'X.cutter', model: 'tool.cutter' },
  { id: 'X.marker', model: 'tool.marker' },
];

// Named places on the table (metres). x: right of centre, z: toward you. `rot` is [x, y, z]
// in degrees applied to the sub-assembly's upright orientation; it then rests on the mat.
export const SPOTS = {
  work: { x: 0, z: 0.82 },                       // where the current sub-assembly is built
  cart: { x: 0, z: 0 },                          // the cart stands on the origin
  cartOnBack: { x: 0, z: -0.02, rot: [-90, 0, 0] },
  laidL: { x: 0.36, z: -0.08 },                  // arms that came assembled start here, in front of the parts layout
  laidR: { x: -0.36, z: -0.08 },
  checkL: { x: 0.2, z: 0.82, rot: [0, -20, 0] }, // and are checked side by side at the work spot
  checkR: { x: -0.2, z: 0.82, rot: [0, 20, 0] },
  armL: { x: 0.7, z: 0.42, rot: [0, -25, 0] },   // finished arms wait at the sides
  armR: { x: -0.7, z: 0.42, rot: [0, 25, 0] },
  head: { x: -0.42, z: 0.9 },
  top: { x: -0.82, z: 0.42, rot: [0, -40, 0] },  // finished top assembly, clear of the cart, arms pointing away
  wheelL: { x: 0.62, z: 0.9 },
  wheelR: { x: 0.86, z: 0.62 },
  compute: { x: -0.36, z: 0.72 },
  power: { x: -0.62, z: 0.74 },
  // final arrangement for the kit-only build (no cart, so the centre of the table is free)
  kitTop: { x: 0, z: -0.02 },
  kitWheelL: { x: 0.5, z: 0.42 },
  kitWheelR: { x: -0.5, z: 0.42 },
  kitCompute: { x: -0.16, z: 0.56 },
  kitPower: { x: 0.2, z: 0.6 },
};

// Cables. Each is a spline through waypoints: { a: anchorId, out } | { part, port } | { frame, p }.
// On the cart the long runs follow the uprights (outside the tray ends, over the rims) instead
// of cutting straight through the trays; on the bench they simply sag between their ends.
export function cableDefs(variant) {
  const defs = [];
  const onCart = variant === 'cart';
  const c = (x, y, z) => ({ frame: 'cart', p: [x, y, z] });
  // riser on the +X upright (power) and on the -X upright (data), as cart-frame waypoints
  const riserP = (z) => [c(0.196, 0.222, z), c(0.236, 0.31, z * 0.5), c(0.236, 0.72, z * 0.5), c(0.2, 0.795, z)];
  const riserD = (z) => [c(-0.2, 0.795, z), c(-0.236, 0.72, z * 0.5), c(-0.236, 0.56, z * 0.5), c(-0.196, 0.505, z)];
  const add = (id, pts, opts) => defs.push({ id, r: 0.0016, material: 'cableBlack', sag: 0.1, pts, ...opts });
  const routed = (id, from, via, to, opts = {}) => add(id, onCart ? [from, ...via, to] : [from, to], { ...opts, ...(onCart ? { sag: 0 } : {}) });

  for (const s of ['L', 'R']) {
    add(`${s}.c1`, [{ part: `${s}.board`, port: 'servoA' }, { a: `${s}.s1:socket0`, out: 0.006 }]);
    for (let n = 1; n < 6; n++) add(`${s}.c${n + 1}`, [{ a: `${s}.s${n}:socket1`, out: 0.006 }, { a: `${s}.s${n + 1}:socket0`, out: 0.006 }], { sag: 0.16 });
  }
  add('H.c7', [{ part: 'L.board', port: 'servoB' }, { a: 'H.s7:socket0', out: 0.006 }], { sag: 0.02 });
  add('H.c8', [{ a: 'H.s7:socket1', out: 0.006 }, { a: 'H.s8:socket0', out: 0.006 }], { sag: 0.2 });
  // wheel bus: right arm board -> down the -X upright -> right wheel motor -> along the front tube -> left wheel motor
  routed('W.c10', { part: 'R.board', port: 'servoB' }, [c(-0.2, 0.795, 0.1), c(-0.238, 0.7, 0.06), c(-0.238, 0.2, 0.06), c(-0.215, 0.1, 0.13)], { a: 'WR.s10:socket0', out: 0.008 }, { sag: 0.08 });
  routed('W.c9', { a: 'WR.s10:socket1', out: 0.008 }, [c(-0.12, 0.082, 0.172), c(0.12, 0.082, 0.172)], { a: 'WL.s9:socket0', out: 0.008 }, { sag: 0.05 });
  const usb = { r: 0.0021, material: 'cableWhite', sag: 0.12 };
  routed('usb.L', { part: 'L.board', port: 'usbC' }, riserD(0.03), { part: 'E.pi', port: 'usbA1' }, usb);
  routed('usb.R', { part: 'R.board', port: 'usbC' }, riserD(0.05), { part: 'E.pi', port: 'usbA2' }, usb);
  add('usb.hub', [{ part: 'E.hub', port: 'up' }, { part: 'E.pi', port: 'usbA3' }], { ...usb, sag: 0.3 });
  const cam = { r: 0.0017, material: 'cableBlack', sag: 0.14 };
  routed('cam.L', { a: 'L.cam:usb', out: 0.004 }, [c(0.1, 0.83, 0.12), ...riserD(0.075)], { part: 'E.hub', port: 'p1' }, cam);
  routed('cam.R', { a: 'R.cam:usb', out: 0.004 }, [c(-0.12, 0.83, 0.14), ...riserD(0.09)], { part: 'E.hub', port: 'p2' }, cam);
  routed('cam.H', { a: 'H.cam:usb', out: 0.004 }, [c(0.0, 0.86, 0.06), ...riserD(0.06)], { part: 'E.hub', port: 'p3' }, { ...cam, sag: 0.06 });
  const pwr = { r: 0.0024, material: 'cableBlack', sag: 0.1 };
  routed('pwr.L', { part: 'P.psu1', port: 'dcOut' }, riserP(0.07), { part: 'L.board', port: 'dcJack' }, pwr);
  routed('pwr.R', { part: 'P.psu2', port: 'dcOut' }, [...riserP(0.04), c(0.0, 0.8, 0.02)], { part: 'R.board', port: 'dcJack' }, pwr);
  return defs;
}

// What kind of lead a cable id stands for, for the "gather for this chapter" list.
// The 12 V leads are part of the power supplies, so they are not listed.
export function cableKind(id) {
  if (/^[LRH]\.c\d/.test(id)) return 'motor cable (3-pin)';
  if (/^W\.c/.test(id)) return 'long motor cable (3-pin)';
  if (/^usb\.[LR]$/.test(id)) return 'USB-C cable';
  if (id === 'usb.hub') return 'USB hub lead';
  if (/^cam\./.test(id)) return 'camera USB cable';
  return null;
}

export const FASTENERS = {
  M2x6: { name: 'M2 × 6', note: 'small Phillips screws from the motor bags', tool: 'Phillips PH0/PH1' },
  M3x6: { name: 'M3 × 6', note: 'horn screws from the motor bags', tool: '2.5 mm hex key' },
  M3x8: { name: 'M3 × 8', note: 'socket head', tool: '2.5 mm hex key' },
  M3x12: { name: 'M3 × 12', note: 'socket head, with M3 nuts', tool: '2.5 mm hex key' },
  M3x16: { name: 'M3 × 16', note: 'socket head', tool: '2.5 mm hex key' },
  M3x35: { name: 'M3 × 35', note: 'long screws for the wheel caps', tool: '2.5 mm hex key' },
  M4x10: { name: 'M4 × 10', note: 'socket head', tool: '3 mm hex key' },
  M8x20: { name: 'M8 × 20', note: 'hex bolt (not in the kit)', tool: '13 mm spanner' },
};

// Where a step comes from. `check: true` marks steps that are not in a written manual.
export const SOURCES = {
  so101: { label: 'SO-101 guide', title: 'From the LeRobot SO-101 assembly guide.', href: 'https://huggingface.co/docs/lerobot/so101' },
  xle: { label: 'XLeRobot guide', title: 'From the XLeRobot assembly guide.', href: 'https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble.html' },
  xle2w: { label: 'XLeRobot 0.4.0 notes', title: 'From the XLeRobot dual-wheel page, which is still being written.', href: 'https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble_2wheel.html' },
  driver: { label: 'XLeRobot software', title: 'Motor IDs and boards as the XLeRobot two-wheel software expects them.', href: 'https://github.com/Vector-Wangel/XLeRobot/tree/main/software/src/robots/xlerobot_2wheels' },
  ikea: { label: 'IKEA manual', title: 'From the IKEA RÅSKOG assembly manual that comes with the cart.' },
  cad: { label: 'Check this step', check: true, title: 'Not in the written manual yet. Worked out from how the CAD parts fit together. Compare with the official assembly video.' },
  photo: { label: 'Check this step', check: true, title: 'Not in the written manual yet. Worked out from photos of finished robots. Compare with the official assembly video.' },
  listing: { label: 'Seller\'s listing', title: 'From the seller\'s listing. Kits change, so check against what you received.' },
};
