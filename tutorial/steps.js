// THE ASSEMBLY SEQUENCE. This is the file to edit after a review.
//
// A chapter has steps; a step has text and a list of actions that run one after another
// (add `par: true` to start an action together with the previous one). Every action:
//
//   place(parts, { from: [x, y, z] })      fly parts from the layout and push them home.
//                                          `from` is the approach offset in WORLD axes
//                                          (x right, y up, z toward you), in metres.
//          { fromAnchor: 'L.s1:driveCentre', d: 0.04 }   approach along a motor/screw axis
//          { hover: true }                 stop at the approach position (seat it later)
//          { ride: 'L.s1' }                travel with another part that is still hovering
//   seat(parts), lift(parts, { from })    seat or withdraw a motor and its riders
//   removeScrews, refitScrews              reuse a named screw set on a built arm
//   screws(kind, anchors, {approach})      drive screws at named anchors, optional travel in metres
//   attach(frame, { from })                move a finished sub-assembly onto its parent
//   bench(frame, spot)                     move a sub-assembly to a named spot (kit.js SPOTS)
//   joint(arm, { shoulder_lift: 0.4 })     move joints (radians)
//   cable(ids), tag(parts), explode(v), wait()
//
// Step fields: id, title, text, tips[], warn[], source (key of SOURCES in kit.js),
// table ('kit' | 'motors') and widget ('explode' | 'ids') for the extras in the step sheet,
// view (camera direction: frontRight | frontLeft | front | right | left | rear | top | high |
// low | under | [x, y, z]), focus (parts to frame; defaults to what the step touches), pad,
// variants (['kit'] / ['cart'] to limit a step to one build), dur on any action to retime it.
//
// Kits whose arms came assembled: a chapter with `prebuilt: 'arms'` is left out for them, and
// the build starts with what that chapter makes already finished, waiting at `prebuiltAt`
// ([sub-assembly, spot]). `ifPrebuilt: 'arms'` and `unlessPrebuilt: 'arms'` limit a chapter, a
// step or a single action to one of the two cases.
//
// Writing style for step text: short sentences, one instruction each, plain words. Say what
// to do and how many screws; put the "why" in a tip.
//
// Durations, camera and highlights are derived; nothing else needs editing to retime or
// reorder a step. Run with ?tweak=1 to get the on-screen editor and the anchor/part ids.

const place = (parts, o = {}) => ({ do: 'place', parts, ...o });
const seat = (parts, o = {}) => ({ do: 'seat', parts, ...o });
const screws = (kind, at, o = {}) => ({ do: 'screws', kind, at, ...o });
const attach = (frame, o = {}) => ({ do: 'attach', frame, ...o });
const bench = (frame, to, o = {}) => ({ do: 'bench', frame, to, ...o });
const joint = (frame, q, o = {}) => ({ do: 'joint', frame, q, ...o });
const cable = (id, o = {}) => ({ do: 'cable', id, ...o });
const tag = (parts, o = {}) => ({ do: 'tag', parts, ...o });
const wait = (dur = 0.7) => ({ do: 'wait', dur });
const explode = (to, o = {}) => ({ do: 'explode', to, ...o });
const at = (id, name, idx) => idx.map((i) => `${id}:${name}${i}`);
const nuts = (at, o = {}) => screws('M3 nut', at, { turns: 0, ...o });

// Both horns onto a loose motor, which then waits above its pocket.
function hornsOn(m, from, { idler = true } = {}) {
  const a = [
    place(m, { from, hover: true }),
    place(m + '.hd', { fromAnchor: m + ':driveCentre', d: 0.04, ride: m, dur: 1.3 }),
    screws('M3x6', [m + ':driveCentre'], { ride: m, dur: 1.1 }),
  ];
  if (idler) a.push(place(m + '.hi', { fromAnchor: m + ':idlerCentre', d: 0.04, ride: m, dur: 1.3 }));
  return a;
}
const ring = (m, o = {}) => [
  screws('M3x6', at(m, 'driveRing', CROSS), { proud: m.endsWith('4') ? 0.003 : 0.0035, ...o }),
  screws('M3x6', at(m, 'idlerRing', CROSS), { proud: m.endsWith('4') ? 0.0028 : 0.0035, ...o }),
];
const caseScrews = (m, id) => ['caseTop', 'caseBottom'].map((face, i) =>
  screws('M2x6', at(m, face, [0, 1]), { dur: 1.3, ...(id ? { id: id + '.' + i } : {}) }));
const HORNS = 'Push the drive horn onto the splined shaft. Secure its centre with one M3×6 screw. Press the free idler onto the other side. Leave its centre empty.';
const HORNS_AGAIN = 'Fit the drive horn to the splined side with one M3×6 centre screw. Press the idler onto the opposite side without a screw.';
const FOUR = [0, 1, 2, 3];
const CROSS = [0, 3, 1, 2];  // Opposite corners on a row-major four-hole pattern.
const motor6 = (s) => [`${s}.s6.hd`, `${s}.s6.hi`, `${s}.jaw`];

// The same wrist adapter is fitted in both builds. Fitting the two captive
// nuts first saves removing motor 6 again on the loose-parts path.
function cameraSteps(s, assembled = false) {
  const side = s === 'L' ? 'left' : 'right';
  const m = `${s}.s6`;
  const bracket = `${s}.camMount`;
  const cam = `${s}.cam`;
  const tip = [`${s}.gripper`, m, bracket];
  const group = 'Wrist camera';
  const move = { parts: m, with: motor6(s), dur: 1.6 };
  const reuse = (op) => [0, 1].map((i) => ({ do: op, id: `${s}.motor6.${i}`, dur: 1.3 }));
  const preparation = assembled ? [
    { id: `a.release${s}`, group, title: `Open the ${side} gripper`, view: 'frontRight', focus: tip,
      text: 'If the camera is already fitted, skip to its inspection. Support the jaw. Unplug motor 6. Remove two case screws from one side, then the two opposite them. Lift the motor and jaw together.',
      warn: ['Disconnect USB and servo power first. Stop if your mount differs from the hex-nut type.'],
      source: 'wrist', actions: [cable(`${s}.c6`, { to: 0, dur: 1 }), ...reuse('removeScrews'), { do: 'lift', from: [0, 0.077, 0], ...move }] },
    { id: `a.nuts${s}`, group, title: `Capture the ${side} camera nuts`, view: 'frontLeft', focus: tip,
      text: 'Seat two M3 nuts inside the fixed jaw. Hold them flat. Lower motor 6 into its original position. Refit the first two case screws, then the pair on the other side. Reconnect the lead.',
      source: 'wrist', actions: [nuts(at(bracket, 'nut', [0, 1])), { do: 'seat', ...move }, ...reuse('refitScrews'), cable(`${s}.c6`, { dur: 1.2 })] },
  ] : [];
  return [
    ...preparation,
    { group, id: assembled ? `a.mount${s}` : `${s}.camMount`, prebuilt: false, title: `Secure the ${side} camera mount`, view: 'frontRight', focus: tip,
      text: 'Line up the two recessed holes with the captive nuts. Start both M3×8 screws by hand, then tighten alternately until the mount sits flat.',
      tips: ['A spinning screw usually means a nut has slipped out of its pocket. Reseat it before continuing.'],
      source: 'wrist', actions: [place(bracket, { fromAnchor: bracket + ':bolt0', d: 0.042 }), screws('M3x8', at(bracket, 'bolt', [0, 1]))] },
    { group, id: assembled ? `a.cam${s}` : `${s}.cam`, prebuilt: false, title: `Fit the ${side} wrist camera`, view: 'rearRight', focus: [cam, bracket, `${s}.gripper`],
      text: 'Pass the lens through the opening from behind. Fit the four M2 screws. Check that the lens faces the fingertips and that the cable clears the moving jaw.',
      tips: ['Use the camera hardware that matches your board. Check the screw depth. Adjust a manual-focus lens later with the live image.'],
      source: 'wrist', actions: [place(cam, { fromAnchor: cam + ':screw0', d: 0.044 }), screws('M2camera', at(cam, 'screw', CROSS))] },
  ];
}

// ------------------------------------------------------------------------------- the arm
// One SO-101 follower arm. `s` is 'L' or 'R'. Follows the LeRobot SO-101 guide joint by joint.
function armSteps(s) {
  const side = s === 'L' ? 'left' : 'right';
  const p = (n) => `${s}.${n}`;
  const m = (n) => `${s}.s${n}`;
  const up = [0, 0.1, 0];
  return [
    { group: 'Joint 1', id: `${s}.base`, title: `Start with the ${side} arm base`, view: 'frontRight',
      text: 'Remove print supports and loose plastic from every pocket and hole. Set the base flat with its motor pocket facing up.',
      tips: ['With power off, fit one 3-pin lead on each motor before closing its pocket. Keep the other end free. Cable paths appear in the link step.'],
      source: 'so101', actions: [place(p('base'))] },
    { group: 'Joint 1', id: `${s}.j1.horns`, title: 'Fit both horns to motor 1', view: 'frontRight',
      text: HORNS,
      source: 'so101', actions: hornsOn(m(1), up) },
    { group: 'Joint 1', id: `${s}.j1.motor`, title: 'Seat motor 1 in the base', view: 'frontRight',
      text: 'Lower the motor into the base with the shaft pointing up. Fix it with four M2×6 screws. Insert two from the top and two from below.',
      source: 'so101', actions: [seat(m(1), { with: [m(1) + '.hd', m(1) + '.hi'] }), ...caseScrews(m(1))] },
    { group: 'Joint 1', id: `${s}.j1.holder`, title: 'Slide the motor holder over motor 1', view: 'frontLeft',
      text: 'Slide the holder over the motor. Fix it with two M2×6 screws, one on each side.',
      source: 'so101', actions: [place(p('baseHolder'), { from: [0, 0.1, 0] }), ...[0, 1].map((i) => screws('M2x6', at(p('baseHolder'), 'side', [i]), { dur: 1.2 }))] },
    { group: 'Joint 1', id: `${s}.j1.shoulder`, title: 'Bolt on the shoulder', view: 'frontRight',
      text: 'Seat the shoulder on both horns of motor 1. Fix it with four M3×6 screws on top and four underneath.',
      tips: ['Match the neutral pose in the SO-101 instructions. Start opposing screws first. Never force a joint against a stop.'],
      source: 'so101', actions: [place(p('shoulder'), { from: [0, 0.1, 0] }), ...ring(m(1))] },
    { group: 'Joint 1', id: `${s}.j1.holder2`, title: 'Add the shoulder motor holder', view: 'frontLeft',
      text: 'Fit the shoulder motor holder. It forms the pocket for motor 2.',
      source: 'so101', actions: [place(p('shoulderHolder'), { from: [0, 0.07, -0.05] })] },

    { group: 'Joint 2', id: `${s}.j2.horns`, title: 'Fit both horns to motor 2', view: 'frontRight',
      text: HORNS_AGAIN,
      source: 'so101', actions: hornsOn(m(2), up) },
    { group: 'Joint 2', id: `${s}.j2.motor`, title: 'Slide motor 2 in from the top', view: 'frontRight',
      text: 'Slide the motor into the shoulder from above. Fix it with four M2×6 screws.',
      source: 'so101', actions: [seat(m(2), { with: [m(2) + '.hd', m(2) + '.hi'] }), ...caseScrews(m(2))] },
    { group: 'Joint 2', id: `${s}.j2.upper`, title: 'Attach the upper arm', view: 'right',
      text: 'Lower the upper arm over motor 2. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [place(p('upper'), { from: [0, 0.14, 0] }), ...ring(m(2))] },

    { group: 'Joint 3', id: `${s}.j3.horns`, title: 'Fit both horns to motor 3', view: 'frontRight',
      text: HORNS_AGAIN,
      source: 'so101', actions: hornsOn(m(3), [0, 0.09, 0.02]) },
    { group: 'Joint 3', id: `${s}.j3.motor`, title: 'Insert motor 3 into the upper arm', view: 'frontRight',
      text: 'Push motor 3 into the top of the upper arm. Fix it with four M2×6 screws.',
      source: 'so101', actions: [seat(m(3), { with: [m(3) + '.hd', m(3) + '.hi'] }), ...caseScrews(m(3))] },
    { group: 'Joint 3', id: `${s}.j3.forearm`, title: 'Connect the forearm', view: 'right',
      text: 'Bring the forearm onto motor 3. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [place(p('forearm'), { from: [0, 0.02, 0.14] }), ...ring(m(3))] },

    { group: 'Joint 4', id: `${s}.j4.horns`, title: 'Fit both horns to motor 4', view: 'frontRight',
      text: HORNS_AGAIN,
      source: 'so101', actions: hornsOn(m(4), [0, 0.09, 0]) },
    { group: 'Joint 4', id: `${s}.j4.holder`, title: 'Slide on the wrist motor holder', view: 'frontRight',
      text: 'Slide the holder over the end of the forearm.',
      source: 'so101', actions: [place(p('wristHolder'), { from: [0, 0, 0.09] })] },
    { group: 'Joint 4', id: `${s}.j4.motor`, title: 'Slide in motor 4', view: 'frontRight',
      text: 'Slide motor 4 into the holder. Fix it with four M2×6 screws.',
      source: 'so101', actions: [seat(m(4), { with: [m(4) + '.hd', m(4) + '.hi'] }), ...caseScrews(m(4))] },

    { group: 'Joint 5', id: `${s}.j5.motor`, title: 'Put motor 5 into the wrist', view: 'frontRight',
      text: 'Keep the wrist off the forearm. Slide motor 5 into it with the shaft towards the gripper. Fit the two front M2×6 screws.',
      source: 'so101', actions: [
        place(p('wrist'), { from: [0, 0.03, 0.16], hover: true }),
        place(m(5), { from: [0, 0.08, 0], ride: p('wrist') }),
        screws('M2x6', at(m(5), 'caseTop', [0, 1]), { ride: p('wrist') }),
      ] },
    { group: 'Joint 5', id: `${s}.j5.horn`, title: 'One horn on motor 5', view: 'frontRight',
      text: 'This motor gets a single horn, on the shaft. Fix it with one M3×6 screw.',
      source: 'so101', actions: [
        place(m(5) + '.hd', { fromAnchor: m(5) + ':driveCentre', d: 0.045, ride: m(5), dur: 1.3 }),
        screws('M3x6', [m(5) + ':driveCentre'], { ride: m(5), dur: 1.1 }),
      ] },
    { group: 'Joint 5', id: `${s}.j5.wrist`, title: 'Fix the wrist to motor 4', view: 'right',
      text: 'Fit the wrist onto motor 4. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [seat(p('wrist'), { with: [m(5), m(5) + '.hd'] }), ...ring(m(4))] },

    { group: 'Gripper', id: `${s}.g.body`, title: 'Attach the gripper', view: 'frontRight',
      text: 'Push the gripper body onto the wrist horn. Fix it with four M3×6 screws.',
      source: 'so101', actions: [place(p('gripper'), { fromAnchor: m(5) + ':driveCentre', d: 0.1 }), screws('M3x6', at(m(5), 'driveRing', CROSS), { proud: 0.003 })] },
    { group: 'Gripper', id: `${s}.g.nuts`, prebuilt: false, title: 'Seat the two camera nuts', view: 'frontLeft', focus: [p('gripper')],
      text: 'For the hex-nut camera mount, press two M3 nuts into the pockets inside the fixed jaw. Check that both sit flat before fitting motor 6.',
      tips: ['Skip this operation if your camera mount has no captive nuts.'],
      source: 'wrist', actions: [nuts(at(p('camMount'), 'nut', [0, 1]))] },
    { group: 'Gripper', id: `${s}.g.motor`, title: 'Insert the gripper motor', view: 'frontRight',
      text: 'Insert motor 6 into the gripper body. Fix it with two M2×6 screws on each side.',
      source: 'so101', actions: [place(m(6), { from: [0, 0.09, 0] }), ...caseScrews(m(6), `${s}.motor6`)] },
    { group: 'Gripper', id: `${s}.g.horns`, title: 'Fit both horns to motor 6', view: 'frontRight',
      text: 'Secure the drive horn with one M3×6 screw. Fit the idler horn on the other side without a screw.',
      source: 'so101', actions: [
        place(m(6) + '.hd', { ride: m(6), fromAnchor: m(6) + ':driveCentre', d: 0.04, dur: 1.3 }),
        screws('M3x6', [m(6) + ':driveCentre'], { ride: m(6), dur: 1.1 }),
        place(m(6) + '.hi', { ride: m(6), fromAnchor: m(6) + ':idlerCentre', d: 0.04, dur: 1.3 }),
      ] },
    { group: 'Gripper', id: `${s}.g.jaw`, title: 'Fit the moving jaw', view: 'frontRight',
      text: 'Fit the jaw over motor 6. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [place(p('jaw'), { from: [0, -0.02, 0.1], ride: m(6) }), ...ring(m(6), { ride: m(6) })] },

    ...cameraSteps(s),
    { group: 'Camera and board', id: `${s}.board`, title: 'Fit the control board', view: 'rear',
      text: `Seat the rear plate. Mount the ${side} controller on its supports with the ports exposed. Check all four fixings. This board runs the ${side} arm and the ${s === 'L' ? 'head' : 'wheels'}.`,
      tips: ['On a Waveshare board, both jumpers must be on the B (USB) position.'],
      source: 'cad', actions: [place(p('plate'), { from: [0, 0, -0.07] }), place(p('board'), { from: [0, 0, -0.07] }), screws('M2board', at(p('board'), 'screw', CROSS))] },
    { group: 'Camera and board', id: `${s}.chain`, title: 'Link the six motors', view: 'right', focus: [`${s}.*`],
      text: 'Connect motor 6 to 5 at the wrist. Join 5 to 4, then 4 to 3 along the forearm. Continue down the arm from 3 to 2. Connect 2 to 1 at the base. Connect motor 1 to this arm’s board. Leave the second motor port free.',
      warn: ['Disconnect power and USB. Confirm all six IDs first. Match the 3-pin plug orientation at both ends.'],
      source: 'so101', actions: [6, 5, 4, 3, 2, 1].map((n) => cable(`${s}.c${n}`, { dur: 1.25 })) },
    { group: 'Camera and board', id: `${s}.done`, title: `The ${side} arm is done`, view: 'frontRight', focus: [`${s}.*`],
      text: 'Support the unpowered arm. Gently check each joint and the jaw for free movement. Reroute any cable that pulls tight or touches a horn. Set the arm aside.',
      source: 'so101', actions: [
        joint(s, { shoulder_lift: -0.5, elbow_flex: 0.6, wrist_flex: 0.5, gripper: 0.9 }, { dur: 1.4 }),
        joint(s, { shoulder_pan: 0.5, wrist_roll: 1.2 }, { dur: 1.2 }),
        joint(s, { shoulder_pan: 0, shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, wrist_roll: 0, gripper: 0 }, { dur: 1.4 }),
        bench(s, s === 'L' ? 'armL' : 'armR'),
      ] },
  ];
}

// Old links to the abbreviated right arm still land on the matching joint.
export const STEP_ALIASES = {
  'o.reset': 'o.layout',
  'R.joint1': 'R.base', 'R.joint2': 'R.j2.horns', 'R.joint3': 'R.j3.horns',
  'R.joint4': 'R.j4.horns', 'R.joint5': 'R.j5.motor',
  'R.gripper': 'R.g.body', 'R.cameraandboard': 'R.camMount',
};

const looseServos = ['H.s7', 'H.s8', 'WL.s9', 'WR.s10']; // the motors that are loose even when the arms came assembled
const allServos = ['L.s1', 'L.s2', 'L.s3', 'L.s4', 'L.s5', 'L.s6', 'R.s1', 'R.s2', 'R.s3', 'R.s4', 'R.s5', 'R.s6', 'H.s7', 'H.s8', 'WL.s9', 'WR.s10'];

// Same operation and pace on the two mirrored modules.
function wheelSteps(s, n) {
  const left = s === 'L';
  const side = left ? 'left' : 'right';
  const w = `W${s}`;
  const mot = `${w}.s${n}`;
  const id = (op) => left ? `w.${op}` : op === 'motor' ? 'w.right' : `w.right.${op}`;
  const view = left ? 'frontRight' : 'frontLeft';
  const along = (d) => ({ fromAnchor: mot + ':driveCentre', d });
  const focus = [w + '.mount', mot];
  const step = (op, title, text, actions, extra = {}) => ({ id: id(op), group: `Motor W${n}`, title, view, text, actions, source: 'cad', ...extra });
  return [
    step('motor', `Seat W${n} in the ${side} mount`,
      `Choose the ${side} mount. Route the 3-pin lead first. Insert W${n} with its shaft centred in the large circular recess. Secure the case through the matching holes.`,
      [place(w + '.mount'), place(mot, { from: [0, 0, -0.075] }), screws('M2mount', at(mot, 'caseBottom', [0, 1])), screws('M2mount', at(mot, 'caseTop', [0, 1]))],
      { view: left ? 'rearRight' : 'rearLeft', focus, warn: ['Verify the hole pair, screw length and thread engagement against your mount. Keep both sockets accessible.'] }),
    step('horn', `Seat the ${side} bearing and horn`,
      'Press the 30 × 37 × 4 mm bearing squarely into the outer seat by its outer race. Centre the drive horn on the spline and fit one M3×6 screw.',
      [place(w + '.bearing', along(0.044)), place(mot + '.hd', along(0.038)), screws('M3x6', [mot + ':driveCentre'])],
      { tips: ['Stop if the bearing tilts or binds. Check the seat for support material.'] }),
    step('hub', `Align the ${side} hub`,
      'Guide the hub collar into the bearing. Align all four holes with the horn. Start four matching screws in opposite pairs. Check that the hub sits flush.',
      [place(w + '.hub', along(0.043)), screws('M3hub', at(w, 'hub', FOUR))],
      { warn: ['Verify screw reach through the hub. The centre screw must stay clear of the hub.'] }),
    step('wheel', `Clamp the ${side} wheel`,
      'Centre the 127 mm wheel on the hub. Align the five cap holes with the spaces between spokes. Start the five long bolts, then tighten evenly in a star pattern.',
      [place(w + '.wheel', along(0.075)), place(w + '.cap', along(0.074)), screws('M3cap', at(w, 'cap', [0, 2, 3, 1, 4]), { turns: 4, dur: 2.4 })],
      { warn: ['Confirm the cap hardware and retention method for your wheel. No bolt should press on a spoke or rub the mount.'] }),
    step('check', `Check the ${side} wheel`,
      'Sight along the axle. Check for an even gap around the tyre, a square cap and secure fasteners. Support the module when setting it aside.',
      [wait(1.5), bench(w, `wheel${s}`, { variants: ['cart'] }), bench(w, `kitWheel${s}`, { variants: ['kit'] })],
      { focus: [w + '.*'], view: left ? 'right' : 'left', tips: ['Avoid spinning the unpowered gearbox by hand.'] }),
  ];
}

// The greeting only animates the illustration. No servo commands are sent.
// Radians, in the same joint order as the SO-101 follower URDF.
function hello(dur, pan, lift, elbow, flex, roll, gap, yaw, pitch) {
  return [
    joint('L', { shoulder_pan: pan, shoulder_lift: lift, elbow_flex: elbow,
      wrist_flex: flex, wrist_roll: roll, gripper: gap }, { dur, ease: 'sine' }),
    joint(null, { 'head.yaw': yaw, 'head.pitch': pitch }, { par: true, dur, ease: 'sine' }),
  ];
}

const greeting = [
  // Spot the viewer. Lift the arm and wave twice.
  ...hello(.38, -.04, .05, .03, .02, .03, .14, .18, .11),
  ...hello(1.14, -.99, .09, -.86, -1.01, -.28, .85, .36, -.08),
  ...hello(.44, -1.08, .11, -.59, -.69, .16, .93, .27, .01),
  ...hello(.44, -.92, .08, -.93, -1.03, -.33, .78, .15, -.05),
  ...hello(.44, -1.08, .11, -.59, -.69, .16, .93, .12, .02),
  ...hello(.44, -.92, .08, -.91, -1.03, -.33, .78, .11, -.04),
  // Two quick jaw taps and a nod. Finish exactly at the build pose.
  ...hello(.3, -1, .09, -.61, -1, -.11, .06, .12, .06),
  ...hello(.27, -1, .09, -.61, -1, -.11, .70, .14, .17),
  ...hello(.27, -1, .09, -.61, -1, -.11, .06, .16, .03),
  ...hello(.31, -1, .09, -.61, -1, -.11, .50, .17, -.04),
  ...hello(1.20, 0, 0, 0, 0, 0, 0, 0, 0),
];

const wave = [
  joint('L', { shoulder_lift: -0.4, elbow_flex: 0.5, gripper: 0.8 }, { dur: 1.2 }), joint('R', { shoulder_lift: -0.4, elbow_flex: 0.5, gripper: 0.8 }, { par: true, dur: 1.2 }),
  joint(null, { 'head.yaw': 0.5, 'head.pitch': -0.25 }, { dur: 1.1 }), joint(null, { 'head.yaw': 0, 'head.pitch': 0 }, { dur: 1.1 }),
  joint('L', { shoulder_lift: 0, elbow_flex: 0, gripper: 0 }, { dur: 1.0 }), joint('R', { shoulder_lift: 0, elbow_flex: 0, gripper: 0 }, { par: true, dur: 1.0 }),
];

export const chapters = [
  // ======================================================================== overview
  { id: 'overview', title: 'Overview', overview: true,
    summary: 'Every part, the exploded view, and the finished build.',
    steps: [
      { id: 'o.intro', title: 'Meet XLeRobot', view: [0.60, 0.49, 1], focus: 'robot', hold: 3.47,
        text: 'Assemble the 0.4.0 two-wheel servo kit, from motor IDs to the first motion checks. Choose the build that matches your parts.',
        tips: ['Use this guide alongside the official video. Check each flagged fit against your hardware before tightening.'],
        actions: [{ do: 'finale', dur: 0 }, ...greeting] },
      { id: 'o.explode', title: 'How it goes together', view: 'frontRight', focus: 'robot', widget: 'explode', pad: 1.08, hold: 1.4,
        text: 'Trace the main assemblies from the drive wheels to the head. The spread view shows where parts belong. Follow the build steps for the installation order.',
        actions: [explode(1, { dur: 3.2 }), wait(1.2)] },
      { id: 'o.done', title: 'What you are building', view: 'frontLeft', focus: 'robot', hold: 1.6,
        text: 'The front is the side with the drive wheels. Left and right are the robot’s own sides, as you see them from behind.',
        variants: ['cart'],
        actions: [explode(0, { dur: 2.4 }), ...wave] },
      { id: 'o.doneKit', title: 'What the kit builds on its own', view: 'frontLeft', focus: 'robot', hold: 1.6,
        text: 'Build two arms, the head and two independent wheel modules. Support them on the bench. Left and right are the robot’s sides as seen from behind.',
        variants: ['kit'],
        actions: [explode(0, { dur: 2.4 }), ...wave] },
      { id: 'o.layout', title: 'Everything, laid out', view: [0, 1, 0.16], focus: 'layout', hold: 1.2,
        text: 'Sort the kit into motors, printed parts, hardware and electronics. Set aside anything you supply separately.',
        tips: ['Groups marked "you supply" are not in the kit.'],
        actions: [{ do: 'reset', dur: 0 }, wait(2)] },
    ] },

  { id: 'prep', title: 'Before you start',
    summary: 'Inventory, tools, power checks and motor IDs.',
    steps: [
      { id: 'p.kit', title: 'Check what you have', view: 'top', focus: 'layout',
        text: 'Compare the parts with your packing list. Confirm the servo version, the arm option and the camera brackets before opening the screw bags.',
        tips: ['A complete arm here includes its board and linked motors. Use the loose-arm chapters for any missing operation.'],
        table: 'kit', widget: 'arms', source: 'listing', actions: [wait(2)] },
      { id: 'p.tools', title: 'Set up a clear bench', view: 'top', focus: ['X.screwdriver', 'X.hexKey', 'X.cutter', 'X.marker'], pad: 1.25,
        text: 'Gather a small Phillips driver, a 2.5 mm hex key, a marker and cutters for print supports. Separate screws by diameter and length under the head.',
        tips: ['Match the bit to each head. Keep the supplied spanner, soft supports, cable ties and eye protection nearby.'],
        source: 'bench', actions: [wait(2)] },
      { id: 'p.rating', title: 'Match the electrical ratings', view: 'rear', focus: ['P.psu1', 'P.psu2'],
        text: 'Read the voltage on every motor, both controllers and both supplies. Check polarity, connector fit and current capacity against the kit instructions.',
        warn: ['This example uses 12 V servos. A 7.4 V motor can be damaged by 12 V. Stop if a rating is missing or different.'],
        tips: ['The computer and a powered USB hub need their own suitable power sources. Keep all supplies disconnected.'],
        source: 'bench', actions: [wait(2)] },
      { id: 'p.label', title: 'Label the four loose motors', view: 'top', focus: looseServos, pad: 1.25, ifPrebuilt: 'arms',
        text: 'Mark H7 for pan, H8 for tilt, W9 for the left wheel and W10 for the right. Confirm the installed motors already use IDs 1 to 6 on each arm.',
        table: 'motors', source: 'driver', actions: [tag(looseServos.slice(0, 2)), tag(looseServos.slice(2))] },
      { id: 'p.label', title: 'Number every motor', view: 'top', focus: allServos, pad: 1.2, unlessPrebuilt: 'arms',
        text: 'Mark the two follower sets L1 to L6 and R1 to R6. Mark the head H7 and H8. Mark the left wheel W9 and the right wheel W10.',
        tips: ['Each controller has its own bus. The two sets of arm IDs can repeat only because the buses stay separate.'],
        table: 'motors', source: 'driver', actions: [tag(allServos.slice(0, 6)), tag(allServos.slice(6, 12)), tag(allServos.slice(12))] },
      { id: 'p.isolate', title: 'Isolate one motor', view: [0.25, 1, 0.57], focus: ['L.board', 'H.s7'],
        text: 'With USB and supply power off, disconnect every chain from the controller. Set both Waveshare jumpers to B. Connect one labelled motor only. H7 is shown as an example.',
        warn: ['A new motor can answer as ID 1. Never write an ID with an arm chain still attached.'],
        tips: ['Check each three-pin connector against its ground, voltage and signal markings. Use the manual for your board revision.'],
        source: 'so101', actions: [wait(2)] },
      { id: 'p.ids', title: 'Set the four motor IDs', view: 'top', focus: looseServos, pad: 1.3, widget: 'ids', ifPrebuilt: 'arms',
        text: 'Power the isolated setup. Use a compatible Feetech utility to write the labelled ID and matching bus baud rate. Read them back before ticking the motor off.',
        warn: ['Disconnect servo power and USB before swapping leads. Repeat for H7, H8, W9 and W10 only.'],
        tips: ['Keep the original arm IDs. After setup, with power disconnected, restore each arm cable to its original board.'],
        source: 'driver', actions: [wait(2.4)] },
      { id: 'p.ids', title: 'Set each motor’s ID', view: 'top', focus: allServos, pad: 1.25, widget: 'ids', unlessPrebuilt: 'arms',
        text: 'Power the isolated setup. Write the labelled ID and matching bus baud rate with a compatible Feetech utility. Read both back and tick the motor off.',
        warn: ['Disconnect servo power and USB before changing leads. Repeat with only one motor attached each time.'],
        tips: ['With LeRobot, use the SO-101 follower setup for IDs 1–6 on each arm. Use the two-wheel driver mapping for 7–10. Follow the motor names in the prompts.'],
        source: 'driver', actions: [wait(2.4)] },
      { id: 'p.bus', title: 'Verify the two ID lists', view: 'top', focus: allServos, table: 'motors',
        text: 'Check both lists. The left board uses IDs 1–6 for the arm and 7–8 for the head. The right board uses 1–6 for the arm and 9–10 for the wheels.',
        tips: ['Set aside any motor that failed readback. Complete ID setup before assembly.'],
        warn: ['Disconnect all supplies and USB. Leave them off throughout the mechanical build.'],
        source: 'driver', actions: [wait(2.2)] },
    ] },

  ...['L', 'R'].map((s) => ({
    id: 'arm' + s, title: s === 'L' ? 'Left arm' : 'Right arm',
    optional: 'Skip the joint assembly if both arms arrived built.',
    summary: `Build the ${s === 'L' ? 'left' : 'right'} SO-101 follower from its base to the wrist camera.`,
    prebuilt: 'arms', prebuiltAt: [s, 'laid' + s], steps: armSteps(s),
  })),

  { id: 'arms', title: 'The assembled arms', ifPrebuilt: 'arms',
    summary: 'Inspect both chains and fit the two wrist cameras.',
    steps: [
      { id: 'a.check', title: 'Check both arms', view: 'front', focus: ['L.*', 'R.*'],
        text: 'Support both arms with power off. Verify six motors, one continuous chain and one mounted controller per arm. Check each joint gently for binding and cable tension.',
        tips: ['If the cameras are already installed, inspect each mount and continue to the head. Keep any existing calibration files.'],
        source: 'bench', actions: [
          bench('L', 'checkL', { dur: 1.6 }), bench('R', 'checkR', { par: true, dur: 1.6 }),
          ...wave.filter((a) => a.frame),
        ] },
      ...cameraSteps('L', true), ...cameraSteps('R', true),
      { id: 'a.inspect', title: 'Inspect both wrist cameras', view: 'frontRight', focus: ['L.*', 'R.*'],
        text: 'Check that both lenses face the fingertips. Confirm the gripper leads are back in place. Leave slack for wrist roll and secure both arms on the bench.',
        source: 'wrist', actions: [wait(1.5), bench('L', 'armL'), bench('R', 'armR', { par: true })] },
    ] },

  { id: 'head', title: 'Head', summary: 'Pan, tilt and the forward-facing USB camera.',
    steps: [
      { id: 'h.base', title: 'Prepare the pan motor', view: 'frontRight',
        text: 'Locate the gimbal base and H7. Fit the drive horn on the splined side with one M3×6 centre screw. Route the leads before closing the pocket.',
        source: 'cad', actions: [place('H.gimbalBase'), ...hornsOn('H.s7', [0, 0.075, 0], { idler: false })] },
      { id: 'h.seat', title: 'Seat H7 with the horn up', view: 'rearRight', focus: ['H.gimbalBase', 'H.s7'],
        text: 'Slide H7 into the base with the horn facing up. Match the case holes and secure the motor. Keep the rim clear of the moving horn.',
        warn: ['Confirm the entry side and all case fixings on your print. Only the upper pair is shown.'],
        source: 'cad', actions: [seat('H.s7', { with: ['H.s7.hd'] }), screws('M2mount', at('H.s7', 'caseTop', [0, 1]))] },
      { id: 'h.yaw', title: 'Fasten the pan link', view: 'high', focus: ['H.gimbalYaw', 'H.gimbalBase'],
        text: 'Centre H7. Lower the link onto the horn. Line up the four recessed holes and tighten the M3 screws in opposing pairs.',
        tips: ['The pan link should clear the base throughout its permitted travel.'],
        source: 'cad', actions: [place('H.gimbalYaw', { from: [0, 0.06, 0] }), screws('M3x6', at('H.s7', 'driveRing', CROSS), { proud: 0.003 })] },
      { id: 'h.pitch', title: 'Fit both horns to H8', view: 'frontRight',
        text: HORNS, source: 'cad', actions: hornsOn('H.s8', [0, 0.066, 0]) },
      { id: 'h.tilt', title: 'Fit H8 in the pan link', view: 'rearLeft', focus: ['H.gimbalYaw', 'H.s8'],
        text: 'Feed the cables clear of the link. Seat H8 with its shaft horizontal and secure it at the matching case holes.',
        warn: ['Check your print for the correct fastener pattern. The drawing shows the rear pair.'],
        source: 'cad', actions: [seat('H.s8', { with: ['H.s8.hd', 'H.s8.hi'] }), screws('M2mount', at('H.s8', 'caseBottom', [0, 1]))] },
      { id: 'h.bracket', title: 'Fit the camera bracket', view: 'frontRight',
        text: 'Centre H8. Seat one ear on each horn with the camera plate facing forward. Start four M3 screws on each side. Check the bracket moves freely.',
        warn: ['This is the RGB bracket. Stop if the ears need to be forced or your depth camera uses a different holder.'],
        source: 'cad', actions: [place('H.bracket', { from: [0, 0.072, 0.02] }), screws('M3x6', at('H.bracket', 'drive', CROSS)), screws('M3x6', at('H.bracket', 'idler', CROSS))] },
      { id: 'h.cam', title: 'Fit the head camera', view: 'frontRight', focus: ['H.bracket', 'H.cam'],
        text: 'Feed the lead through the opening and seat the board with the lens forward. Align the four corners. Tighten the small camera screws evenly without bending the board.',
        source: 'cad', actions: [place('H.cam', { fromAnchor: 'H.cam:screw0', d: 0.042 }), screws('M2camera', at('H.cam', 'screw', CROSS))] },
      { id: 'h.link', title: 'Link H7 to H8', view: 'rearLeft', focus: ['H.gimbalBase', 'H.gimbalYaw', 'H.s7', 'H.s8', 'H.bracket', 'H.cam'],
        text: 'Join the head motors with one 3-pin lead. Keep a free socket on H7 for the controller cable. Check for slack in both pan and tilt.',
        tips: ['Limit movement to the available cable slack. Store the head upright.'],
        source: 'driver', actions: [cable('H.c8'), joint(null, { 'head.yaw': 0.5 }, { dur: 1 }), joint(null, { 'head.yaw': 0, 'head.pitch': -0.3 }), joint(null, { 'head.pitch': 0 }), bench('head', 'head')] },
    ] },

  { id: 'top', title: 'Arm base', summary: 'Join the platform, align the neck and secure the two turntables.',
    steps: [
      { id: 't.join', title: 'Join the two base halves', view: 'frontRight',
        text: 'Interlock the tabs. Align the three lower holes and the single upper hole. Fit one matching fastener through each pair of tabs and secure the opposite side.',
        warn: ['Check all platform hardware against the kit. The model assumes M3 through-bolts and nuts. Use the retention method supplied for your revision.'],
        source: 'cad', actions: [place('T.baseL'), place('T.baseR', { from: [-0.095, 0, 0] }),
          screws('M3tabs', at('top', 'join', FOUR)), nuts(at('top', 'join', FOUR).map((a) => a + 'Nut'))] },
      { id: 't.centre', title: 'Bridge the seam', view: 'high',
        text: 'Seat the centre shell across the seam. Start three bolts through the right flange. Repeat on the left. Secure all six fixings underneath. Keep the four upper holes free for the neck.',
        source: 'cad', actions: [place('T.center', { from: [0, 0.09, 0] }),
          screws('M3shell', at('top', 'centre', [0, 1, 2])), screws('M3shell', at('top', 'centre', [3, 4, 5])),
          nuts(at('top', 'centre', [0, 1, 2, 3, 4, 5]).map((a) => a + 'Nut'))] },
      { id: 't.neck', title: 'Stand the neck upright', view: 'frontLeft', focus: ['H.neck', 'T.center'],
        text: 'Align the four foot holes on the shell. Leave a path for the cables. Start opposite corners first and secure all four from below. Check that the neck stands square without rocking.',
        source: 'cad', actions: [place('H.neck', { from: [0, 0.08, 0] }), screws('M3neck', at('top', 'neck', CROSS)), nuts(at('top', 'neck', CROSS).map((a) => a + 'Nut'), { approach: 0.0055 })] },
      { id: 't.head', title: 'Set the head on the neck', view: 'frontRight', focus: ['H.gimbalBase', 'H.bracket', 'H.cam'],
        text: 'Route the motor and camera leads down the neck, keeping a loop for movement. Face the lens forward. Align all four flange holes. Support the head and secure the fixings underneath.',
        tips: ['Support the head while starting the fasteners. Check pan and tilt clearance with power disconnected.'],
        source: 'cad', actions: [attach('head', { from: [0, 0.085, 0] }), screws('M3head', at('head', 'neck', CROSS)), nuts(at('head', 'nut', CROSS), { approach: 0.003 })] },
      { id: 't.tables', title: 'Load the turntable pockets', view: 'under', focus: ['T.tableL', 'T.tableR'],
        text: 'Inspect the underside of each disc. For the hex-pocket version, seat four M3 nuts in the deep recesses. Hold them in place while turning the discs over.',
        warn: ['Check your discs for captive nuts or inserts. Leave the three outer indexing holes free.'],
        source: 'cad', actions: [place(['T.tableL', 'T.tableR'], { from: [0, 0.125, 0], hover: true }),
          nuts(at('L', 'nut', FOUR), { ride: 'T.tableL' }), nuts(at('R', 'nut', FOUR), { ride: 'T.tableR' })] },
      { id: 't.index', title: 'Choose the arm directions', view: 'high', focus: ['T.baseL', 'T.tableL', 'T.baseR', 'T.tableR'],
        text: 'Lower each turntable onto its centre boss. For forward reach, the wider pair of arm holes goes towards the rear. Align the three outer holes with the matching index holes.',
        tips: ['Choose the angle before tightening. Rotate an unloaded disc to another matching set only if your build requires it.'],
        source: 'cad', actions: [seat(['T.tableL', 'T.tableR']), joint(null, { tableL: Math.PI / 6, tableR: -Math.PI / 6 }), wait(0.5), joint(null, { tableL: 0, tableR: 0 })] },
      ...['L', 'R'].map((s) => ({
        id: 't.lock' + s, title: `Lock the ${s === 'L' ? 'left' : 'right'} turntable`, view: s === 'L' ? 'frontRight' : 'frontLeft', focus: ['T.table' + s],
        text: 'Secure the three outer holes through the base. Hold the fasteners underneath as needed. Check that the disc is fully seated and can no longer turn.',
        warn: ['Confirm the locking hardware and underside access before installing the arm.'],
        source: 'cad', actions: [screws('M3index', at('table' + s, 'index', [0, 1, 2])), nuts(at('table' + s, 'lock', [0, 1, 2]))],
      })),
      ...['L', 'R'].map((s) => ({
        id: 't.arm' + s, title: `Mount the ${s === 'L' ? 'left' : 'right'} arm`, view: s === 'L' ? 'frontRight' : 'frontLeft', focus: [s + '.*', 'T.table' + s],
        text: `Support the ${s === 'L' ? 'left' : 'right'} arm with the board at the back. Fit the ribs into the slots. Align all four feet and start the mounting bolts. Tighten in a cross pattern.`,
        warn: ['Check that each bolt engages its captive nut and clears the base below. Never pull a misaligned foot down with the bolts.'],
        source: 'cad', actions: [attach(s, { from: [0, 0.12, 0] }), screws('M3foot', at(s, 'foot', CROSS), { turns: 3 })],
      })),
      { id: 't.turn', title: 'Check the two arm bases', view: 'high', focus: ['L.*', 'R.*', 'T.*', 'H.*'],
        text: 'Look down from above. Confirm both bases are secure, the boards are accessible and neither arm fouls the head or its neighbour. Support the assembly before moving it.',
        source: 'bench', actions: [wait(2), bench('top', 'top', { variants: ['cart'] }), bench('top', 'kitTop', { variants: ['kit'] })] },
    ] },

  { id: 'wheels', title: 'Drive wheels', summary: 'Mirror the two servo mounts and check the running clearance.',
    steps: [...wheelSteps('L', 9), ...wheelSteps('R', 10)] },

  { id: 'cart', title: 'The cart', variants: ['cart'],
    summary: 'Build the RÅSKOG frame, then fit two rear castors and two front drives.',
    steps: [
      { id: 'c.fit', title: 'Compare the clamp holes', view: [0, 1, 0.001], focus: ['WL.mount', 'WL.clip'],
        text: 'Measure between the hole centres on both pairs. The reference CAD shows 35.6 mm on the clip and 33.6 mm on the mount. The next views assume matching parts.',
        warn: ['Stop if the patterns differ. Get a compatible set and the specified hardware. Do not force or drill the parts.'],
        source: 'cad', actions: [wait(3)] },
      { id: 'c.frame', title: 'Assemble the uprights', view: 'frontRight',
        text: 'Follow steps 1 and 2 in your cart manual. Join the post sections with the supplied screws. Fit each pair into the sockets on its end of the frame.',
        tips: ['Check the tray holes line up before tightening. The illustration groups each post pair and its fittings.'],
        source: 'ikea', actions: [place('C.frame'), place(['C.postsA', 'C.postsB'], { from: [0, 0.16, 0] })] },
      ...['bottom', 'middle', 'top'].map((level, i) => ({
        id: ['c.trays', 'c.middle', 'c.upper'][i], title: `Fit the ${level} tray`, view: 'frontRight',
        focus: [`C.tray${i}`, `C.clamp${2 * i}`, `C.clamp${2 * i + 1}`],
        text: `Hang the ${level} tray between the uprights. Fit one clamp plate, bolt and cap nut at each end. Level the tray, then tighten both ends with the supplied spanner.`,
        tips: [`RÅSKOG manual, step ${i + 3}. Check the tray is seated on both sides.`],
        source: 'ikea', actions: [place('C.tray' + i, { from: [0, 0.125, 0] }), place(['C.clamp' + (2 * i), 'C.clamp' + (2 * i + 1)], { radial: 0.075, radialAxis: 'x', dur: 1.7 })],
      })),
      { id: 'c.castors', title: 'Fit the two rear castors', view: 'front', focus: ['C.frame', 'C.castor.rl', 'C.castor.rr'],
        text: 'Support the empty cart on its back on a padded surface. Fit the locking castors to the two rear corners. Leave both front corners clear for the drive modules.',
        tips: ['The stock IKEA build takes four castors. Store the two unused ones with the original hardware.'],
        source: 'photo', actions: [bench('cart', 'cartOnBack', { dur: 2 }), place(['C.castor.rl', 'C.castor.rr'], { fromLocal: [0, -0.1, 0] })] },
      ...['L', 'R'].map((s, i) => ({
        id: 'c.wheel' + s, title: `Clamp the ${i ? 'right' : 'left'} drive`, view: i ? 'frontLeft' : 'frontRight', focus: ['W' + s + '.*'],
        text: `Seat W${i + 9} on the front-${i ? 'right' : 'left'} bend, tyre outside. Keep the lead clear. Hold both nuts in the matched clip. Seat the clip against the tube. Start both bolts from below.`,
        warn: ['Verify the clip fit, all retainers and any stem fixing against your servo kit. Stop if the holes need forcing or the module can twist.'],
        source: 'photo', actions: [attach('W' + s, { fromLocal: [0, -0.122, 0] }),
          place('W' + s + '.clip', { fromLocal: [0, -0.008, 0], hover: true }),
          screws('clipNut', at('W' + s, 'lock', [0, 1]), { ride: 'W' + s + '.clip', turns: 0 }),
          seat('W' + s + '.clip'), screws('clipBolt', at('W' + s, 'clip', [0, 1]))],
      })),
      { id: 'c.stand', title: 'Check all four contact points', view: 'frontRight', focus: ['C.*', 'WL.*', 'WR.*'],
        text: 'Stand the cart upright with help. Lock the rear castors and chock the drive wheels. Check that all four wheels touch a level floor without rocking.',
        warn: ['Stop if a mount shifts, a tyre rubs a tray or a lead can reach the tread.'],
        source: 'bench', actions: [bench('cart', 'cart', { dur: 2.2 })] },
    ] },

  { id: 'mount', title: 'Onto the cart', variants: ['cart'],
    summary: 'Secure the top assembly, computer and unpowered supplies.',
    steps: [
      { id: 'm.mesh', title: 'Plan a protected cable path', view: 'high', focus: ['C.tray2', 'C.postsA', 'C.postsB'],
        text: 'Check the open path around the tray rims and down the uprights. Plan strain relief and edge protection wherever a cable meets metal.',
        warn: ['This route needs no cutting. Confirm the mounting method for your cart before making any permanent modification.'],
        source: 'bench', actions: [wait(2)] },
      { id: 'm.top', title: 'Secure the top assembly', view: 'frontRight', focus: ['T.*', 'C.tray2', 'L.*', 'R.*', 'H.*'],
        text: 'With a helper, support the base and lower it into the upper tray. The arms face the drive wheels. Secure the base with the specified retainers for your cart and kit.',
        warn: ['The image shows placement only. Verify the retention method in the official build. Stop if the platform can lift, slide or tip.'],
        source: 'photo', actions: [attach('top', { from: [0, 0.22, 0] })] },
      { id: 'm.compute', title: 'Secure the computer and hub', view: [0.27, 0.53, -1], focus: ['E.*', 'C.tray1'],
        text: 'Secure the cased computer and hub to the middle tray. Keep ports accessible and leave room around the cooling vents. Provide separate rated power for the host.',
        tips: ['A laptop can replace the Pi. Count two controller links and three camera links when choosing a hub.'],
        source: 'bench', actions: [attach('E', { dur: 0.05 }), place(['E.pi', 'E.hub'], { from: [0, 0.123, -0.325], overRim: true, dur: 2.8 })] },
      { id: 'm.power', title: 'Keep the supplies low', view: [0.27, 0.53, -1], focus: ['P.*', 'C.tray0'],
        text: 'Secure both disconnected servo supplies on the lower tray. Separate them for cooling and keep the disconnects accessible. Label one for each controller.',
        warn: ['Mains adapters are for stationary use. Never drive the cart with a trailing mains lead.'],
        source: 'bench', actions: [attach('P', { dur: 0.05 }), place(['P.psu1', 'P.psu2'], { from: [0, 0.123, -0.325], overRim: true, dur: 2.8 })] },
    ] },

  { id: 'bench', title: 'On the bench', variants: ['kit'], summary: 'Secure each assembly for a stationary test.',
    steps: [
      { id: 'b.compute', title: 'Support the separate modules', view: 'frontRight', focus: 'robot',
        text: 'Secure the arm platform against tipping. Restrain each loose wheel module with its tyre clear of the bench. Set the computer, hub and disconnected supplies within reach.',
        warn: ['Provide stable fixtures before energising. The illustrated supports are schematic. Verify load rating and secure the mounts.'],
        source: 'bench', actions: [bench('E', 'kitCompute', { dur: 0.05 }), bench('P', 'kitPower', { dur: 0.05 }), place(['E.pi', 'E.hub'], { from: [0, 0.115, 0] }), place(['P.psu1', 'P.psu2'], { from: [0, 0.115, 0] })] },
    ] },

  { id: 'wiring', title: 'Wiring', summary: 'Keep the two motor buses separate. Connect data, check clearances and add power last.',
    steps: [
      { id: 'x.head', title: 'Left board to the head', view: 'rearRight', focus: ['H.*', 'L.board', 'L.base', 'T.center'],
        text: 'Run a 3-pin lead from the spare port of the left controller to H7. Check the short link from H7 to H8. Leave a pan loop and support the cable down the neck.',
        warn: ['Keep servo power and USB disconnected when handling motor leads.'],
        source: 'driver', actions: [cable('H.c7', { dur: 2.1 })] },
      { id: 'x.wheels', title: 'Right board to W10', view: 'rearLeft', focus: ['WR.*', 'R.board', 'R.base'],
        text: 'Connect the spare motor port of the right controller to W10 on the right wheel. Secure the long 3-pin lead at intervals, clear of wheel travel.',
        tips: ['Match connector keying and pin order at both ends of every extension.'],
        source: 'driver', actions: [cable('W.c10', { dur: 2.35 })] },
      { id: 'x.axle', title: 'W10 to W9', view: [0.07, -0.6, 1], focus: ['WL.*', 'WR.*'],
        text: 'Use the free W10 socket to reach W9 on the left. Secure this cross-link clear of the tyres. Both wheel motors now share the right controller.',
        warn: ['Never join the two controller buses. Both have an arm with IDs 1 to 6.'],
        source: 'driver', actions: [cable('W.c9', { dur: 2.1 })] },
      { id: 'x.usb', title: 'Connect the two controllers', view: 'rear', focus: ['L.board', 'R.board', 'E.*'],
        text: 'Label the controller USB data cables left and right. Route each to its own computer port. Record which port belongs to each board.',
        tips: ['Use data-capable cables. A charge-only lead can light the board without creating a serial port.'],
        source: 'bench', actions: [cable('usb.L', { dur: 1.9 }), cable('usb.R', { dur: 1.9 })] },
      { id: 'x.cams', title: 'Route both wrist cameras', view: 'frontRight', focus: ['L.cam', 'R.cam', 'E.*', 'L.wrist', 'R.wrist'],
        text: 'Run both wrist-camera leads back along the arms to the hub. Leave a service loop at each moving joint. Keep the leads clear of horns and fingers.',
        tips: ['Use soft ties on the stationary parts of each link. Allow movement at both ends.'],
        source: 'bench', actions: [cable('cam.L', { dur: 2.2 }), cable('cam.R', { dur: 2.2 })] },
      { id: 'x.hub', title: 'Head camera and USB hub', view: 'rearLeft', focus: ['H.*', 'E.*', 'T.center'],
        text: 'Connect the head camera to the hub. Connect the hub upstream lead to the computer. Supply separate compatible power if required by the hub.',
        tips: ['Check that the host and hub can power three cameras and sustain all three streams.'],
        source: 'bench', actions: [cable('cam.H', { dur: 2.1 }), cable('usb.hub', { dur: 1.5 })] },
      { id: 'x.clear', title: 'Check clearance without power', view: 'frontRight', focus: 'robot',
        text: 'With all power off, support each arm and slowly check joint and head travel. Check strain relief, slack at both extremes and wheel clearance. Secure any loose hardware.',
        warn: ['Stop at resistance. Check for pinched wires, exposed conductors and connectors under tension.'],
        source: 'bench', actions: [...wave] },
      { id: 'x.power', title: 'Connect the DC leads last', view: 'rearLeft', focus: ['P.*', 'L.board', 'R.board'],
        text: 'Keep both supplies unplugged from mains. Recheck voltage and polarity. Connect one DC output to the left controller and the other to the right. Leave mains power off until the safety check.',
        warn: ['The computer needs its own rated input. Never connect a servo supply to the Pi.'],
        source: 'bench', actions: [cable('pwr.L', { dur: 2 }), cable('pwr.R', { dur: 2 })] },
    ] },

  { id: 'finish', title: 'First power-up', summary: 'Confirm the IDs, calibrate the correct hardware and test the three camera feeds.',
    steps: [
      { id: 'f.check', title: 'Make the first test safe', view: 'frontRight', focus: 'robot',
        text: 'Secure the base and support the arms. Keep the drive tyres clear of the surface on stable supports. Clear the reach of both grippers. Keep the power disconnect within reach.',
        warn: ['Software can enable torque. The supports are schematic. Stop if anything can fall, roll or snag. Cut power on unexpected movement.'],
        source: 'bench', actions: [wait(2)] },
      { id: 'f.read', title: 'Check all sixteen responses', view: 'rearRight', focus: 'robot', table: 'motors',
        text: 'Power the host and controllers using the kit procedure. With motion disabled, scan each bus separately. Expect 1–8 on the left and 1–6, 9 and 10 on the right.',
        warn: ['If a response is missing, switch off and disconnect before inspecting ID conflicts, baud rate, jumpers, leads and port assignment.'],
        source: 'driver', actions: [wait(2.4)] },
      { id: 'f.calibrate', title: 'Calibrate the two-wheel build', view: 'front', focus: 'robot',
        text: 'Select the XLeRobot two-wheel profile for your software version. Follow its centre and range prompts for both arms and the head. Save the calibration under this robot’s ID.',
        tips: ['Keep the wheels clear. The driver treats them as velocity motors. Follow the two-wheel instructions for direction checks.'],
        warn: ['Do not run a six-motor arm setup across a complete bus. Never force a joint past a stop.'],
        source: 'driver', actions: [wait(2)] },
      { id: 'f.focus', title: 'Check all three views', view: 'front', focus: ['H.cam', 'L.cam', 'R.cam', 'L.gripper', 'R.gripper'],
        text: 'Open the head, left wrist and right wrist feeds. Identify each by covering one lens at a time. Adjust manual focus with a target between the fingertips and a separate target ahead.',
        tips: ['For dropouts, test one stream at a time and check USB bandwidth and hub power.'],
        source: 'wrist', actions: [wait(2)] },
      { id: 'f.test', title: 'Test one movement at a time', view: 'frontRight', focus: 'robot',
        text: 'Test one joint at a time at minimum speed. Check the left arm and the right arm separately. Check the head for free movement. Run the left wheel, W9, then the right wheel, W10. Confirm direction and clearance. Stop and isolate power on any fault.',
        warn: ['Keep both tyres raised. Clear the reach of both arms and keep hands away. These movements are examples.'],
        source: 'bench', actions: [
          joint('L', { gripper: 0.75 }), joint('L', { gripper: 0 }), joint('R', { gripper: 0.75 }), joint('R', { gripper: 0 }),
          joint(null, { 'head.yaw': -0.4 }), joint(null, { 'head.yaw': 0 }),
          joint(null, { 'WL.spin': Math.PI / 2 }, { dur: 1.4 }), joint(null, { 'WR.spin': -Math.PI / 2 }, { dur: 1.4 }),
        ] },
      { id: 'f.cart', title: 'Park and isolate the cart', view: 'frontLeft', focus: 'robot', variants: ['cart'],
        text: 'Park the arms safely. Stop commands and power down before removing supports. Recheck all mounts and cable ties. Lift with help to move the unpowered robot.',
        warn: ['Pushing the cart can damage the drive gears. Keep mains leads disconnected for mobile use.'],
        source: 'xle', actions: [wait(3)] },
      { id: 'f.kit', title: 'Finish the bench build', view: 'frontLeft', focus: 'robot', variants: ['kit'],
        text: 'Park the arms, stop commands and isolate the supplies. Keep loose modules supported. For mobile assembly, switch to the cart build and start at the cart frame.',
        tips: ['Recheck all wiring and repeat the first-power checks after moving the assemblies.'],
        source: 'bench', actions: [wait(3)] },
    ] },
];
