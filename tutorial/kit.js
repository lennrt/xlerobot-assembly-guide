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
    ['2', 'matched servo supplies (12 V only for the 12 V kit)'],
    ['2', '5 inch (127 mm) wheels with 30×37×4 mm bearings'],
    ['1', 'set of printed parts: arm base, centre shell, neck, head mount, wheel mounts and hubs'],
    ['1', 'hardware set including matching screws, nuts, motor leads and wheel extensions'],
  ],
  // the first line of the list when the arms came assembled
  armsAssembled: ['2', 'SO-101 arms, assembled: 6 motors and a control board on each'],
  youSupply: [
    ['IKEA RÅSKOG cart', 'only for the mobile build'],
    ['Raspberry Pi 5 or a laptop', 'plus a USB hub: two boards and three cameras make five USB devices'],
    ['Tools', 'Phillips PH0/PH1 screwdriver, 2.5 mm hex key, flush cutters, a marker'],
    ['Host power and cable management', 'rated computer supply, powered hub if required, data cables, soft ties, edge protection and supports'],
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
  board: ['Control board', 'USB data, rated DC input and two 3-pin motor ports.'],
  shoulder: ['Shoulder', 'Printed (rotation-pitch part). Bolts to both horns of motor 1.'],
  shoulderHolder: ['Shoulder motor holder', 'Printed. Closes the pocket for motor 2.'],
  upper: ['Upper arm', 'Printed. Bolts to both horns of motor 2.'],
  forearm: ['Forearm', 'Printed (under arm). Bolts to both horns of motor 3.'],
  wristHolder: ['Wrist motor holder', 'Printed. Closes the pocket for motor 4.'],
  wrist: ['Wrist', 'Printed (roll-pitch part). Carries motor 5.'],
  gripper: ['Gripper body', 'Printed (fixed jaw). Carries motor 6.'],
  jaw: ['Moving jaw', 'Printed. Bolts to both horns of motor 6.'],
  camMount: ['Wrist camera mount', 'Printed. Two M3 screws into nuts in the gripper body.'],
  cam: ['Wrist camera', 'USB module with a 32 × 32 mm board. Check the hole spacing.'],
};
export const JOINT_NAMES = { 1: 'shoulder pan', 2: 'shoulder lift', 3: 'elbow', 4: 'wrist flex', 5: 'wrist roll', 6: 'gripper', 7: 'turning the head', 8: 'tilting the head', 9: 'left wheel', 10: 'right wheel' };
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
  'H.cam': ['Head camera', 'USB module with a 32 × 32 mm board. Check the hole spacing.'],
  'C.frame': ['Cart base frame', 'IKEA RÅSKOG. The floor tube loop the castors screw into.'],
  'C.postsA': ['Cart uprights', 'IKEA RÅSKOG. One pair per short end.'],
  'C.postsB': ['Cart uprights', 'IKEA RÅSKOG. One pair per short end.'],
  'E.pi': ['Raspberry Pi 5 in a case', 'You supply this (or use a laptop).'],
  'E.hub': ['USB hub', 'You supply this. Two boards and three cameras are five USB devices.'],
  'P.psu1': ['Servo power supply', 'One per board. Check output voltage, polarity and current rating.'],
  'P.psu2': ['Servo power supply', 'One per board. Check output voltage, polarity and current rating.'],
  'X.screwdriver': ['Phillips screwdriver', 'PH0/PH1 for the small motor screws.'],
  'X.hexKey': ['2.5 mm hex key', 'For the M3 socket screws.'],
  'X.cutter': ['Flush cutters', 'For trimming print supports and cable ties.'],
  'X.marker': ['Paint marker', 'To write the motor ID on every motor.'],
};

// Human name and one-line description for any part id.
export function describe(id) {
  if (FIXED[id]) return { name: FIXED[id][0], note: FIXED[id][1] };
  let m = /^([LR])\.s(\d)(\.h[di])?$/.exec(id);
  if (m) {
    const side = m[1] === 'L' ? 'Left' : 'Right';
    if (m[3]) return { name: `${m[3] === '.hd' ? 'Drive' : 'Idler'} horn · motor ${m[1]}${m[2]}`, note: m[3] === '.hd' ? 'Brass disc on the splined output shaft, held by one M3×6.' : 'Free-turning disc on the back of the servo; no centre screw.' };
    return { name: `${side} arm motor ${m[2]} · ID ${m[2]}`, note: `STS3215 servo for the ${JOINT_NAMES[m[2]]}. On the ${side.toLowerCase()} arm's control board.` };
  }
  m = /^H\.s([78])(\.h[di])?$/.exec(id);
  if (m) return m[2] ? { name: `${m[2] === '.hd' ? 'Drive' : 'Idler'} horn · motor H${m[1]}`, note: '' } : { name: `Head motor · ID ${m[1]}`, note: `STS3215 servo for ${JOINT_NAMES[m[1]]}. On the left arm's control board.` };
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
    if (/^s\d+$/.test(m[2])) return { name: `${side === 'left' ? 'Left' : 'Right'} drive motor · ID ${n}`, note: `STS3215 servo. On the right arm's control board.` };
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
    { id: 'servos', title: `Motors × ${servos.length}`, note: 'Match voltage', parts: servos, width: 0.26, keepOrder: true, rest: { '*': [0, 180, 0] } },
    { id: 'armR', title: 'Right arm prints', parts: ARM_PRINTS.map((n) => 'R.' + n).filter(has), width: 0.44 },
    { id: 'horns', title: 'Horns', parts: horns, width: 0.2 },
    { id: 'base', title: 'Base, neck & head', parts: ['T.baseL', 'T.baseR', 'T.center', 'T.tableL', 'T.tableR', 'H.neck', 'H.gimbalBase', 'H.gimbalYaw', 'H.bracket'].filter(has), width: 0.62, newRow: true },
    { id: 'wheels', title: 'Drive wheels', parts: ['WL.wheel', 'WR.wheel', 'WL.mount', 'WR.mount', 'WL.hub', 'WR.hub', 'WL.cap', 'WR.cap', 'WL.bearing', 'WR.bearing', 'WL.clip', 'WR.clip'].filter(has), width: 0.42 },
    { id: 'electronics', title: 'Electronics', parts: ['L.board', 'R.board', 'L.cam', 'R.cam', 'H.cam', 'P.psu1', 'P.psu2'].filter(has), width: 0.3 },
    { id: 'fasteners', title: 'Fasteners', parts: [], width: 0.26, extras: [] },
    { id: 'tools', title: 'Tools', supplied: true, newRow: true, parts: ['X.screwdriver', 'X.hexKey', 'X.cutter', 'X.marker'].filter(has), width: 0.2 },
  ];
  if (skip.size) {
    // arms that came assembled: what is left of the two "arm prints" groups is one small group
    const rest = groups.filter((g) => g.id === 'armL' || g.id === 'armR').flatMap((g) => g.parts);
    const at = groups.findIndex((g) => g.id === 'armL');
    groups.splice(at, 1, { id: 'armRest', title: 'For the arms', parts: rest, width: 0.3 });
    groups.splice(groups.findIndex((g) => g.id === 'armR'), 1);
  }
  if (variant === 'cart') {
    groups.push({ id: 'cart', title: 'IKEA RÅSKOG cart', supplied: true, width: 1.9,
      parts: ids.filter((id) => id.startsWith('C.')), rest: { 'C.posts*': [0, 0, 90] } });
  }
  groups.push({ id: 'compute', title: 'Computer', supplied: true, parts: ['E.pi', 'E.hub'].filter(has), width: 0.2 });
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
  const cart = variant === 'cart';
  const add = (id, pts, opts = {}) => defs.push({
    id, r: 0.00155, material: 'cableBlack',
    // Trace each arm from its gripper back to the controller.
    pts: /^[LR]\.c\d/.test(id) ? pts.reverse() : pts, ...opts,
  });
  // All numeric waypoints below are in mm. A delta at a connector rotates
  // with its link. This is a suggested route, not a harness cutting list.
  const f = (frame, x, y, z) => ({ frame, p: [x / 1000, y / 1000, z / 1000] });
  const c = (...p) => f('cart', ...p);
  const b = (...p) => f('world', ...p);
  const e = (...p) => f('E', ...p);
  const a = (id, ...delta) => ({ a: id, ...(delta.length ? { delta } : {}) });
  const port = (part, port, ...delta) => ({ part, port, ...(delta.length ? { delta } : {}) });
  const board = (s, p, ...delta) => port(s + '.board', p, ...delta);
  const servo = (s, n, i, ...delta) => a(`${s}.s${n}:socket${i}`, ...delta);
  const camera = (s, ...d) => a(`${s}.cam:usb`, ...d);
  for (const s of ['L', 'R']) {
    const m = (n, i, ...delta) => servo(s, n, i, ...delta);
    add(`${s}.c1`, [board(s, 'servoA'), board(s, 'servoA', 15, 0, 0),
      board(s, 'servoA', 19, -18, -3), m(1, 0, 12, -17, -68), m(1, 0, 0, -18, -53),
      m(1, 0, 0, -17, -7), m(1, 0)]);
    add(`${s}.c2`, [m(1, 1), m(1, 1, 3, -11, 0), m(1, 1, 17, -10, 0), m(1, 1, 29, -3, 9),
      m(2, 0, 25, -34, 2), m(2, 0, 17, 0, 5), m(2, 0)]);
    add(`${s}.c3`, [m(2, 1), m(2, 1, 31, 1, -4), m(2, 1, 35, 25, -7),
      m(3, 0, 29, -52, -7), m(3, 0, 38, -18, -4), m(3, 0, 30, -2, -1), m(3, 0)]);
    add(`${s}.c4`, [m(3, 1), m(3, 1, 30, 1, 2), m(3, 1, 37, -4, 21),
      m(4, 0, 29, -9, -70), m(4, 0, 34, -6, -22), m(4, 0, 26, -2, -6), m(4, 0)]);
    add(`${s}.c5`, [m(4, 1), m(4, 1, 23, 0, 0), m(4, 1, 32, 5, 13),
      m(5, 0, 28, 22, -16), m(5, 0, 4, 12, -18), m(5, 0)]);
    add(`${s}.c6`, [m(5, 1), m(5, 1, -2, -9, -13), m(5, 1, -11, -23, -14),
      m(5, 1, -44, -25, -2), m(6, 0, -19, -26, -41), m(6, 0, -23, -7, -14),
      m(6, 0, -17, -1, 0), m(6, 0)]);
  }
  const head = (n, i, ...d) => servo('H', n, i, ...d);
  add('H.c7', [board('L', 'servoB'), board('L', 'servoB', 15, 0, 0),
    board('L', 'servoB', 13, 11, -20), board('L', 'servoB', -64, 15, -23),
    head(7, 0, 39, -221, -58), head(7, 0, 39, -141, -53), head(7, 0, 41, -47, -51),
    head(7, 0, 43, -15, -34), head(7, 0, 32, -10, -3), head(7, 0, 6, -13, 0), head(7, 0)]);
  add('H.c8', [head(7, 1), head(7, 1, -7, -13, -2), head(7, 1, -33, -10, -6),
    head(8, 0, -34, -39, -23), head(8, 0, -34, -7, -23), head(8, 0, -28, 2, 1), head(8, 0, -18, 0, 1), head(8, 0)]);
  const wheel = (n, i, ...d) => servo(n === 9 ? 'WL' : 'WR', n, i, ...d);
  const wheelStart = cart
    ? [c(-87, 825, 22), c(-145, 814, -4), c(-225, 806, 38), c(-234, 772, 51),
      c(-234, 697, 51), c(-234, 477, 51), c(-234, 192, 51), c(-233, 136, 51), c(-214, 118, 69), c(-189, 113, 71)]
    : [b(-87, 124, -87), b(-162, 51, -125), b(-281, 17, -108), b(-371, 13, 142),
      b(-393, 8, 308), b(-431, 38, 373)];
  add('W.c10', [board('R', 'servoB'), board('R', 'servoB', 15, 0, 0), ...wheelStart,
    wheel(10, 0, 35, 33, -25), wheel(10, 0, 31, 9, -8), wheel(10, 0, 19, 0, 0), wheel(10, 0)]);
  add('W.c9', [wheel(10, 1), wheel(10, 1, 25, 0, 1),
    ...cart ? [c(-144, 75, 111), c(-120, 82, 145), c(-86, 83, 150), c(86, 83, 150), c(120, 82, 145), c(144, 75, 111)]
      : [b(-410, 60, 411), b(-282, 16, 440), b(0, 8, 445), b(301, 18, 440), b(410, 60, 411)],
    wheel(9, 0, -25, 0, 1), wheel(9, 0)]);
  const dataRun = (i) => {
    if (!cart) return [b(-245 - i * 21, 29, -115), b(-279 - i * 21, 9, 43),
      b(-281 - i * 21, 6, 262), b(-274 - i * 21, 19, 404)];
    const z = -28 - 4.6 * i;
    return [c(-200, 808, z), c(-231, 794, z), c(-239, 759, z), c(-239, 724, z),
      c(-239, 541, z), c(-231, 520, z - 24), c(-199, 508, z - 27)];
  };
  const usb = { r: 0.00205, material: 'cableWhite' };
  const pi = (n) => port('E.pi', 'usbA' + n);
  for (const [i, s] of ['L', 'R'].entries()) {
    const start = cart
      ? i ? [c(-186, 818, 8)] : [c(69, 817, -21), c(-121, 814, -24)]
      : i ? [b(-201, 101, -103)] : [b(68, 88, -139), b(-125, 39, -143)];
    add('usb.' + s, [board(s, 'usbC'), board(s, 'usbC', -23, 0, -4), ...start, ...dataRun(i),
      e(-170, 67 + i * 10, -52), e(-130, 19 + i * 10, -60), e(-94, 7 + i * 7.4, -49), pi(i + 1)], usb);
  }
  add('usb.hub', [port('E.hub', 'up'), e(-14, 6, 65), e(-19, 6, 12), e(-29, 6, -47),
    e(-62, 7, -58), e(-74, 7, -48), pi(3)], { r: 0.0017 });
  const hubEnd = (i) => [e(-161, 75 + i * 4, 24 + i * 8), e(-134, 45 + i * 8, 117 + i * 5),
    e(-1 + i * 19, 13 + i * 3, 139 + 5 * i), e(34 + i * 23, 5, 118), port('E.hub', 'p' + (i + 1))];
  const cam = { r: 0.0018 };
  for (const [i, s] of ['L', 'R'].entries()) {
    const m = (n, ...d) => servo(s, n, 1, ...d);
    add('cam.' + s, [camera(s), camera(s, 6, 0, -18), camera(s, -9, 8, -37),
      m(4, 30, 22, 2), m(4, 27, 18, -53), m(3, 33, 23, 26), m(3, 39, 14, -1),
      m(3, 31, -34, -16), m(2, 29, 55, -14), m(2, 39, 11, -19), m(2, 26, -8, -39),
      board(s, 'servoA', 14, 36, -21),
      ...cart ? (i ? [c(-129, 844, 2)] : [c(62, 855, 6), c(-93, 837, -32)]) :
        (i ? [b(-114, 136, -117)] : [b(60, 155, -109), b(-95, 112, -132)]),
      ...dataRun(i + 2), ...hubEnd(i)], cam);
  }
  add('cam.H', [camera('H'), camera('H', 0, 0, -18), camera('H', 1, -19, -48),
    head(7, 1, -22, 20, -61), head(7, 1, -32, -57, -58), head(7, 1, -32, -186, -54),
    ...cart ? [c(-59, 857, 15), c(-142, 831, -38)] : [b(-53, 168, -111), b(-176, 97, -134)],
    ...dataRun(4), ...hubEnd(2)], cam);
  for (const [i, s] of ['L', 'R'].entries()) {
    const z = 27 + i * 7;
    const via = cart
      ? [c(43, 150, 62 - i * 91), c(133, 166, 62 - i * 80), c(184, 224, z + 33),
        c(232, 239, z + 33), c(239, 286, z), c(239, 756, z), c(233, 790, z), c(195, 803, -8),
        ...i ? [c(52, 806, -41), c(-153, 805, -38), c(-205, 823, -4)] : [c(102, 806, -9)]]
      : [b(267, 15, 643 - i * 91), b(346, 16, 528 - i * 33), b(372 + i * 16, 10, 286),
        b(347 + i * 20, 13, 6), b(212, 96, -154), ...i ? [b(-85, 77, -174), b(-198, 105, -126)] : []];
    add('pwr.' + s, [port('P.psu' + (i + 1), 'dcOut'), ...via, board(s, 'dcJack', -39, -2, -16),
      board(s, 'dcJack', -28, 0, -1), board(s, 'dcJack')], { r: 0.0024 });
  }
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

const matched = (name, tool = '2.5 mm hex key') => ({
  name, note: 'Match the supplied hardware. Verify length, retention and head style.', tool,
});
export const FASTENERS = {
  'M3 nut': { name: 'M3 nut', note: 'Check for captive inserts before adding loose nuts.', tool: 'Matching spanner' },
  M2camera: matched('M2 camera screw', 'Small Phillips'),
  M2board: matched('Board fixing', 'Check board kit'),
  M2mount: matched('Motor case fixing', 'Small Phillips'),
  M3tabs: matched('M3 base joint'),
  M3shell: matched('M3 shell fixing'),
  M3neck: matched('M3 neck foot'),
  M3head: matched('M3 head fixing'),
  M3index: matched('M3 index bolt'),
  M3foot: matched('M3 arm bolt'),
  M3hub: matched('M3 hub screw'),
  M3cap: matched('M3 long cap bolt'),
  clipBolt: matched('Matched clip bolt', 'Check kit'),
  clipNut: matched('Matched clip nut', 'Check kit'),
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
  wrist: { label: 'SO-101 camera guide', title: 'Hex-nut wrist adapter for the 32 mm USB module.', href: 'https://github.com/TheRobotStudio/SO-ARM100/tree/141aea7bcac2744d92998e30268c413202a56f96/Optional/SO101_Wrist_Cam_Hex-Nut_Mount_32x32_UVC_Module' },
  bench: { label: 'Bench check', title: 'Suggested precautions and example routing. Follow the instructions supplied with your equipment.', href: 'docs/assumptions.md' },
  so101: { label: 'SO-101 guide', title: 'From the LeRobot SO-101 assembly guide.', href: 'https://huggingface.co/docs/lerobot/so101' },
  xle: { label: 'XLeRobot guide', title: 'From the XLeRobot assembly guide.', href: 'https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble.html' },
  xle2w: { label: 'XLeRobot 0.4.0 notes', title: 'From the XLeRobot dual-wheel page, which is still being written.', href: 'https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble_2wheel.html' },
  driver: { label: 'XLeRobot software', title: 'Motor IDs and boards as the XLeRobot two-wheel software expects them.', href: 'https://github.com/Vector-Wangel/XLeRobot/tree/7af6d56384391a04f5e9ec4978639eb59c0bf113/software/src/robots/xlerobot_2wheels' },
  ikea: { label: 'IKEA manual', title: 'RÅSKOG assembly manual, steps 1–5.', href: 'https://github.com/Vector-Wangel/XLeRobot/blob/7af6d56384391a04f5e9ec4978639eb59c0bf113/others/Manuals_raskog_utility_cart.pdf' },
  cad: { label: 'Check this step', check: true, title: 'Not in the written manual yet. Worked out from how the CAD parts fit together. Compare with the official assembly video.' },
  photo: { label: 'Check this step', check: true, title: 'Not in the written manual yet. Worked out from photos of finished robots. Compare with the official assembly video.' },
  listing: { label: 'Seller\'s listing', title: 'From the seller\'s listing. Kits change, so check against what you received.' },
};
