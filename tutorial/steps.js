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
//   seat(parts)                            push hovering parts home
//   screws(kind, anchors)                  drive screws at named anchors (see robot.js)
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
const PROUD = 0.0032; // screw heads sit on the printed part, not on the horn underneath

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
  screws('M3x6', at(m, 'driveRing', [0, 1, 2, 3]), { proud: PROUD, ...o }),
  screws('M3x6', at(m, 'idlerRing', [0, 1, 2, 3]), { proud: PROUD, ...o }),
];
const caseScrews = (m, o = {}) => screws('M2x6', [...at(m, 'caseTop', [0, 1]), ...at(m, 'caseBottom', [0, 1])], o);
const HORNS = 'Press the drive horn onto the splined shaft and fix it with one M3×6 screw. Snap the second horn onto the back of the motor. It takes no screw.';
const HORNS_AGAIN = 'As before: drive horn with one M3×6 screw, second horn without.';
// The wrist camera: fitted while building an arm, or onto an arm that came assembled.
const CAMERA = 'Drop two M3 nuts into the hex pockets in the gripper body. Fix the camera mount with two M3×8 screws. Then screw the camera to the mount with four M2 screws.';
const CAMERA_TIPS = ['If motor 6 is in the way of the nut pockets, take it out, fit the nuts and put it back.', 'Focus is manual. Twist the lens once you can see the video.'];
const CAMERA_HARDWARE = [['M3x8', 2], ['M3 nut', 2], ['M2x6', 4]];
const cameraOn = (s, o = {}) => [place(`${s}.camMount`, { radial: 0.07, radialUp: [0, 0, 1], ...o }), place(`${s}.cam`, { radial: 0.06, radialUp: [0, 0, 1], dur: 1.4, ...o })];

// ------------------------------------------------------------------------------- the arm
// One SO-101 follower arm. `s` is 'L' or 'R'. Follows the LeRobot SO-101 guide joint by joint.
function armSteps(s) {
  const side = s === 'L' ? 'left' : 'right';
  const p = (n) => `${s}.${n}`;
  const m = (n) => `${s}.s${n}`;
  const up = [0, 0.1, 0];
  return [
    { group: 'Joint 1', id: `${s}.base`, title: `Start with the ${side} arm base`, view: 'frontRight',
      text: 'Clean the support material off the printed parts first. A small screwdriver under the edge lifts it off. Stand the base on the table with the motor pocket facing up.',
      tips: ['Plug a 3-pin cable into each motor before it goes into its pocket. The sockets are hard to reach afterwards.'],
      source: 'so101', actions: [place(p('base'))] },
    { group: 'Joint 1', id: `${s}.j1.horns`, title: 'Fit both horns to motor 1', view: 'frontRight',
      text: HORNS,
      source: 'so101', actions: hornsOn(m(1), up) },
    { group: 'Joint 1', id: `${s}.j1.motor`, title: 'Drop motor 1 into the base', view: 'frontRight',
      text: 'Lower the motor into the base with the shaft pointing up. Fix it with four M2×6 screws, the smallest in the kit: two from the top, two from the bottom.',
      source: 'so101', actions: [seat(m(1), { with: [m(1) + '.hd', m(1) + '.hi'] }), caseScrews(m(1))] },
    { group: 'Joint 1', id: `${s}.j1.holder`, title: 'Slide the motor holder over motor 1', view: 'frontLeft',
      text: 'Slide the holder over the motor. Fix it with two M2×6 screws, one on each side.',
      source: 'so101', actions: [place(p('baseHolder'), { from: [0, 0.1, 0] }), screws('M2x6', at(m(1), 'caseTop', [2, 3]))] },
    { group: 'Joint 1', id: `${s}.j1.shoulder`, title: 'Bolt on the shoulder', view: 'frontRight',
      text: 'Seat the shoulder on both horns of motor 1. Fix it with four M3×6 screws on top and four underneath.',
      tips: ['Turn the horn to the middle of its travel before you tighten, so the joint can move equally both ways.'],
      source: 'so101', actions: [place(p('shoulder'), { from: [0, 0.1, 0] }), ...ring(m(1))] },
    { group: 'Joint 1', id: `${s}.j1.holder2`, title: 'Add the shoulder motor holder', view: 'frontLeft',
      text: 'Fit the shoulder motor holder. It forms the pocket for motor 2.',
      source: 'so101', actions: [place(p('shoulderHolder'), { from: [0, 0.07, -0.05] })] },

    { group: 'Joint 2', id: `${s}.j2.horns`, title: 'Fit both horns to motor 2', view: 'frontRight',
      text: HORNS_AGAIN,
      source: 'so101', actions: hornsOn(m(2), up) },
    { group: 'Joint 2', id: `${s}.j2.motor`, title: 'Slide motor 2 in from the top', view: 'frontRight',
      text: 'Slide the motor into the shoulder from above. Fix it with four M2×6 screws.',
      source: 'so101', actions: [seat(m(2), { with: [m(2) + '.hd', m(2) + '.hi'] }), caseScrews(m(2))] },
    { group: 'Joint 2', id: `${s}.j2.upper`, title: 'Attach the upper arm', view: 'right',
      text: 'Lower the upper arm over motor 2. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [place(p('upper'), { from: [0, 0.14, 0] }), ...ring(m(2))] },

    { group: 'Joint 3', id: `${s}.j3.horns`, title: 'Fit both horns to motor 3', view: 'frontRight',
      text: HORNS_AGAIN,
      source: 'so101', actions: hornsOn(m(3), [0, 0.09, 0.02]) },
    { group: 'Joint 3', id: `${s}.j3.motor`, title: 'Insert motor 3 into the upper arm', view: 'frontRight',
      text: 'Push motor 3 into the top of the upper arm. Fix it with four M2×6 screws.',
      source: 'so101', actions: [seat(m(3), { with: [m(3) + '.hd', m(3) + '.hi'] }), caseScrews(m(3))] },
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
      source: 'so101', actions: [seat(m(4), { with: [m(4) + '.hd', m(4) + '.hi'] }), caseScrews(m(4))] },

    { group: 'Joint 5', id: `${s}.j5.motor`, title: 'Put motor 5 into the wrist', view: 'frontRight',
      text: 'Do this before the wrist goes on the arm. Insert motor 5 into the wrist and fix it with two M2×6 screws from the front.',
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
      source: 'so101', actions: [place(p('gripper'), { fromAnchor: m(5) + ':driveCentre', d: 0.1 }), screws('M3x6', at(m(5), 'driveRing', [0, 1, 2, 3]), { proud: PROUD })] },
    { group: 'Gripper', id: `${s}.g.motor`, title: 'Insert the gripper motor', view: 'frontRight',
      text: 'Insert motor 6 into the gripper body. Fix it with two M2×6 screws on each side.',
      source: 'so101', actions: [place(m(6), { from: [0, 0.09, 0] }), caseScrews(m(6))] },
    { group: 'Gripper', id: `${s}.g.horns`, title: 'Fit both horns to motor 6', view: 'frontRight',
      text: 'Drive horn with one M3×6 screw. Second horn on the other side, without a screw.',
      source: 'so101', actions: [
        place(m(6) + '.hd', { fromAnchor: m(6) + ':driveCentre', d: 0.04, dur: 1.3 }),
        screws('M3x6', [m(6) + ':driveCentre'], { dur: 1.1 }),
        place(m(6) + '.hi', { fromAnchor: m(6) + ':idlerCentre', d: 0.04, dur: 1.3 }),
      ] },
    { group: 'Gripper', id: `${s}.g.jaw`, title: 'Fit the moving jaw', view: 'frontRight',
      text: 'Fit the jaw over motor 6. Fix it to both horns with four M3×6 screws on each side.',
      source: 'so101', actions: [place(p('jaw'), { from: [0, -0.02, 0.1] }), ...ring(m(6))] },

    // An arm that came assembled does not have its camera on yet (the cameras are packed
    // separately), so this is not part of the pre-built arm: see the "arms" chapter below.
    { group: 'Camera and board', id: `${s}.cam`, title: 'Mount the wrist camera', view: s === 'L' ? 'frontLeft' : 'frontRight',
      text: CAMERA,
      tips: CAMERA_TIPS,
      hardware: CAMERA_HARDWARE,
      source: 'so101', actions: cameraOn(s, { unlessPrebuilt: 'arms' }) },
    { group: 'Camera and board', id: `${s}.board`, title: 'Fit the control board', view: 'rear',
      text: `Clip the mounting plate to the back of the base and screw the control board onto it. This board will run the ${side} arm and the ${s === 'L' ? 'head' : 'wheels'}.`,
      tips: ['On a Waveshare board, both jumpers must be on the B (USB) position.'],
      source: 'so101', actions: [place(p('plate'), { from: [0, 0, -0.07] }), place(p('board'), { from: [0, 0, -0.07] }), screws('M2x6', at(p('board'), 'screw', [0, 1, 2, 3]))] },
    { group: 'Camera and board', id: `${s}.chain`, title: 'Link the six motors', view: 'right', focus: [`${s}.*`],
      text: 'Join the motors with the 3-pin cables: gripper to wrist, and so on down the arm, then motor 1 to the control board. Each motor has two sockets. Either one works.',
      warn: ['Only do this once every motor has its own ID.'],
      source: 'so101', actions: [cable([`${s}.c6`, `${s}.c5`, `${s}.c4`], { dur: 1.6 }), cable([`${s}.c3`, `${s}.c2`, `${s}.c1`], { dur: 1.6 })] },
    { group: 'Camera and board', id: `${s}.done`, title: `The ${side} arm is done`, view: 'frontRight', focus: [`${s}.*`],
      text: 'Move every joint by hand through its range. Nothing should bind and no cable should pull tight. Set the arm aside.',
      source: 'so101', actions: [
        joint(s, { shoulder_lift: -0.5, elbow_flex: 0.6, wrist_flex: 0.5, gripper: 0.9 }, { dur: 1.4 }),
        joint(s, { shoulder_pan: 0.5, wrist_roll: 1.2 }, { dur: 1.2 }),
        joint(s, { shoulder_pan: 0, shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, wrist_roll: 0, gripper: 0 }, { dur: 1.4 }),
        bench(s, s === 'L' ? 'armL' : 'armR'),
      ] },
  ];
}

// The second arm repeats the first: one step per joint, played faster.
function compactArm(s) {
  const out = [];
  const speed = 0.55;
  const groups = new Map();
  for (const st of armSteps(s)) { if (!groups.has(st.group)) groups.set(st.group, []); groups.get(st.group).push(st); }
  const blurb = {
    'Joint 1': 'Base, motor 1 with both horns, motor holder, shoulder, shoulder motor holder.',
    'Joint 2': 'Motor 2 with both horns, then the upper arm.',
    'Joint 3': 'Motor 3 with both horns into the upper arm, then the forearm.',
    'Joint 4': 'Motor 4 with both horns, and the wrist motor holder.',
    'Joint 5': 'Motor 5 into the wrist with one horn, then the wrist onto motor 4.',
    Gripper: 'Gripper body, motor 6 with both horns, moving jaw.',
    'Camera and board': 'Wrist camera, control board, the six-motor cable chain, then a range check.',
  };
  for (const [g, list] of groups) {
    const actions = list.flatMap((st) => st.actions.map((a) => ({ ...a, dur: (a.dur ?? ({ place: 1.7, seat: 1.2, screws: 1.5, cable: 1.6, joint: 1.1, bench: 1.4 })[a.do] ?? 1) * speed })));
    // hardware a step lists by hand (nuts, screws without an animated anchor) carries over too
    const extra = new Map();
    for (const st of list) for (const [k, n] of st.hardware || []) extra.set(k, (extra.get(k) || 0) + n);
    out.push({ id: `${s}.${g.replace(/\W+/g, '').toLowerCase()}`, title: `Right arm · ${g.toLowerCase()}`, view: list[list.length - 1].view,
      text: `${blurb[g]} Same steps and screws as the left arm.`, source: 'so101', actions, focus: g === 'Camera and board' ? [`${s}.*`] : undefined,
      hardware: extra.size ? [...extra] : undefined,
      tips: g === 'Joint 1' ? ['The two arms are identical. Only the labels differ: this arm uses motors R1 to R6.'] : undefined });
  }
  return out;
}

const looseServos = ['H.s7', 'H.s8', 'WL.s9', 'WR.s10']; // the motors that are loose even when the arms came assembled
const allServos = ['L.s1', 'L.s2', 'L.s3', 'L.s4', 'L.s5', 'L.s6', 'R.s1', 'R.s2', 'R.s3', 'R.s4', 'R.s5', 'R.s6', 'H.s7', 'H.s8', 'WL.s9', 'WR.s10'];

// One drive-wheel module. `w` is 'WL' (motor 9) or 'WR' (motor 10).
function wheelActions(w, n) {
  const mot = `${w}.s${n}`;
  return {
    motor: [place(`${w}.mount`), place(mot, { fromAnchor: mot + ':idlerCentre', d: 0.09 }), screws('M2x6', [...at(mot, 'caseBottom', [0, 2]), ...at(mot, 'caseTop', [0, 2])])],
    horn: [place(`${w}.bearing`, { fromAnchor: mot + ':driveCentre', d: 0.06 }), place(mot + '.hd', { fromAnchor: mot + ':driveCentre', d: 0.05, dur: 1.3 }), screws('M3x6', [mot + ':driveCentre'], { dur: 1.1 })],
    hub: [place(`${w}.hub`, { fromAnchor: mot + ':driveCentre', d: 0.07 }), screws('M3x6', at(w, 'hub', [0, 1, 2, 3]))],
    wheel: [place(`${w}.wheel`, { fromAnchor: mot + ':driveCentre', d: 0.1 }), place(`${w}.cap`, { fromAnchor: mot + ':driveCentre', d: 0.11 }), screws('M3x35', at(w, 'cap', [0, 1, 2, 3, 4]), { turns: 5 })],
  };
}
const WL = wheelActions('WL', 9);
const WR = wheelActions('WR', 10);
const fast = (acts, k = 0.6) => acts.map((a) => ({ ...a, dur: (a.dur ?? ({ place: 1.7, screws: 1.5 })[a.do] ?? 1) * k }));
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
      { id: 'o.layout', title: 'Everything, laid out', view: 'top', focus: 'layout', hold: 1.2,
        text: 'Every part in the build, sorted the way you will use it. Drag to look around. Tap any part to see what it is.',
        tips: ['Groups marked "you supply" are not in the kit.'],
        actions: [wait(1.6)] },
      { id: 'o.explode', title: 'How it goes together', view: 'frontRight', focus: 'robot', widget: 'explode', pad: 1.08, hold: 1.4,
        text: 'The parts fly in, in the order you will fit them, and stop just short of their place. Drag the slider to pull the robot apart or push it together.',
        actions: [{ do: 'finale', dur: 8 }, explode(1, { par: true, dur: 0.01 }), wait(1.2)] },
      { id: 'o.done', title: 'What you are building', view: 'frontLeft', focus: 'robot', hold: 1.6,
        text: 'Two arms on turntables, a pan-tilt head on a neck, and two motor-driven wheels, all carried by an IKEA RÅSKOG cart.',
        variants: ['cart'],
        actions: [explode(0, { dur: 2.4 }), ...wave] },
      { id: 'o.doneKit', title: 'What the kit builds on its own', view: 'frontLeft', focus: 'robot', hold: 1.6,
        text: 'Without the cart you still build both arms, the head, the arm base and both wheel modules, and you can wire and test everything on a table. The cart can come later.',
        variants: ['kit'],
        actions: [explode(0, { dur: 2.4 }), ...wave] },
      { id: 'o.reset', title: 'Back to the start', view: 'top', focus: 'layout', hold: 0.8,
        text: 'Everything returns to the layout. From here on, one part at a time.',
        actions: [{ do: 'reset', dur: 3.4 }] },
    ] },

  // ======================================================================== preparation
  { id: 'prep', title: 'Before you start',
    summary: 'Check the kit, gather tools, number the motors.',
    steps: [
      { id: 'p.kit', title: 'Check what you have', view: 'top', focus: 'layout',
        text: 'Lay everything out and tick it off against this list before you start.',
        table: 'kit', widget: 'arms',
        tips: ['Kits change between batches. If this list and your packing list disagree, go by the packing list.'],
        source: 'listing', actions: [wait(1.6)] },
      { id: 'p.tools', title: 'Tools', view: 'top', focus: ['X.screwdriver', 'X.hexKey', 'X.cutter', 'X.marker'], pad: 1.9,
        text: 'A small Phillips screwdriver for the M2 screws, a 2.5 mm hex key for the M3 screws, flush cutters and a marker. They are not in the kit.',
        tips: ['Allow two to four hours from loose parts, or one to two if the arms came assembled.'],
        source: 'xle', actions: [wait(1.4)] },
      { id: 'p.label', title: 'Number the four loose motors', view: 'top', focus: looseServos, pad: 1.7, ifPrebuilt: 'arms',
        text: 'The four loose motors are identical, but each needs its own ID. Write a label on each one now: H7 and H8 for the head, W9 and W10 for the wheels. The twelve motors inside the arms already have theirs: 1 to 6 in each arm.',
        table: 'motors',
        source: 'driver', actions: [tag(looseServos.slice(0, 2), { dur: 0.9 }), tag(looseServos.slice(2), { dur: 0.9 })] },
      { id: 'p.ids', title: 'Set the four motor IDs', view: 'top', focus: looseServos, pad: 1.7, widget: 'ids', ifPrebuilt: 'arms',
        text: 'New motors all ship as ID 1. Use the control board on the back of either arm: with the board on USB and 12 V, plug one loose motor at a time into it and write the motor\'s ID: 7 and 8 for the head motors, 9 and 10 for the wheel motors. Use a Feetech configuration tool such as the Bambot motor page.',
        warn: ['Unplug the arm\'s own motor cable from the control board first. A new motor answers as ID 1, and so does the first motor of the arm.', 'Only one unconfigured motor on the board at a time.', 'Unplug the 12 V supply before you plug or unplug a motor.'],
        tips: ['The arm motors were given their IDs when the arms were built. If one does not answer later, <code>lerobot-setup-motors</code> walks you through setting them again.', 'On Linux you may need access to the serial port: add your user to the dialout group, or run <code>sudo chmod 666 /dev/ttyACM0</code>.'],
        source: 'xle', actions: [wait(1.6)] },
      { id: 'p.label', title: 'Number every motor', view: 'top', focus: allServos, pad: 1.35, unlessPrebuilt: 'arms',
        text: 'The 16 motors are identical, but each needs its own ID. Write a label on each one now: L1 to L6 and R1 to R6 for the arms, H7 and H8 for the head, W9 and W10 for the wheels.',
        table: 'motors',
        source: 'driver', actions: [tag(allServos.slice(0, 6), { dur: 0.9 }), tag(allServos.slice(6, 12), { dur: 0.9 }), tag(allServos.slice(12), { dur: 0.9 })] },
      { id: 'p.ids', title: 'Set each motor\'s ID', view: 'top', focus: allServos, pad: 1.35, widget: 'ids', unlessPrebuilt: 'arms',
        text: 'New motors all ship as ID 1. Connect one motor at a time to a control board, with the board on USB and 12 V, and write its ID. For the twelve arm motors, <code>lerobot-setup-motors</code> walks you through it. For IDs 7 to 10, use a Feetech configuration tool such as the Bambot motor page.',
        warn: ['Only one unconfigured motor on the board at a time.', 'Unplug the 12 V supply before you plug or unplug a motor.'],
        tips: ['If your arms came assembled, their motors are usually set up already. Check before taking anything apart.', 'On Linux you may need access to the serial port: add your user to the dialout group, or run <code>sudo chmod 666 /dev/ttyACM0</code>.'],
        source: 'xle', actions: [wait(1.6)] },
    ] },

  // ======================================================================== arms
  { id: 'armL', title: 'Left arm', optional: 'Did your arms come assembled? Then this chapter and the next are not for you.',
    summary: 'One arm, joint by joint.', prebuilt: 'arms', prebuiltAt: ['L', 'laidL'],
    steps: armSteps('L').map(({ group, ...s }) => ({ ...s, kicker: group })) },
  { id: 'armR', title: 'Right arm', optional: 'Did your arms come assembled? Then this chapter is not for you.',
    summary: 'The same arm again, one step per joint.', prebuilt: 'arms', prebuiltAt: ['R', 'laidR'],
    steps: compactArm('R') },

  // ======================================================================== arms that came assembled
  { id: 'arms', title: 'The assembled arms', ifPrebuilt: 'arms',
    summary: 'Check both arms and fit their wrist cameras.',
    steps: [
      { id: 'a.check', title: 'Check both arms', view: 'front', focus: ['L.*', 'R.*'],
        text: 'Your two arms came assembled. Stand them in front of you and move every joint of each arm by hand through its range. Nothing should bind and no cable should pull tight. Check that the six motors of each arm are linked by their 3-pin cables, and that the last cable is plugged into the control board on the back of the base.',
        tips: ['The two arms are the same. Decide now which is the left one and which the right, and mark them: their control boards do different jobs later.', 'On a Waveshare board, both jumpers must be on the B (USB) position.'],
        source: 'listing', actions: [
          bench('L', 'checkL', { dur: 1.6 }), bench('R', 'checkR', { par: true, dur: 1.6 }),
          joint('L', { shoulder_lift: -0.5, elbow_flex: 0.6, wrist_flex: 0.5, gripper: 0.9 }, { dur: 1.4 }), joint('R', { shoulder_lift: -0.5, elbow_flex: 0.6, wrist_flex: 0.5, gripper: 0.9 }, { par: true, dur: 1.4 }),
          joint('L', { shoulder_pan: 0.5, wrist_roll: 1.2 }, { dur: 1.2 }), joint('R', { shoulder_pan: -0.5, wrist_roll: -1.2 }, { par: true, dur: 1.2 }),
          joint('L', { shoulder_pan: 0, shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, wrist_roll: 0, gripper: 0 }, { dur: 1.4 }), joint('R', { shoulder_pan: 0, shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, wrist_roll: 0, gripper: 0 }, { par: true, dur: 1.4 }),
          bench('L', 'armL', { dur: 1.5 }), bench('R', 'armR', { par: true, dur: 1.5 }),
        ] },
      { id: 'a.camL', title: 'Fit the left wrist camera', view: 'frontRight', focus: ['L.*'],
        text: `If the wrist cameras are already on your arms, skip this step and the next. Otherwise: ${CAMERA.charAt(0).toLowerCase()}${CAMERA.slice(1)}`,
        tips: CAMERA_TIPS, hardware: CAMERA_HARDWARE,
        source: 'so101', actions: [bench('L', 'work', { dur: 1.5 }), ...cameraOn('L'), bench('L', 'armL', { dur: 1.5 })] },
      { id: 'a.camR', title: 'Fit the right wrist camera', view: 'frontRight', focus: ['R.*'],
        text: 'Do the same on the right arm.',
        hardware: CAMERA_HARDWARE,
        source: 'so101', actions: [bench('R', 'work', { dur: 1.5 }), ...cameraOn('R'), bench('R', 'armR', { dur: 1.5 })] },
    ] },

  // ======================================================================== head
  { id: 'head', title: 'Head',
    summary: 'A pan-tilt mount for the head camera.',
    steps: [
      { id: 'h.base', title: 'Yaw motor into the gimbal base', view: 'frontRight',
        text: 'The head goes together like the first joints of an arm. Fit the drive horn to motor H7 with one M3×6 screw. Lower the motor into the gimbal base, horn up, and fix it with four M2×6 screws.',
        source: 'xle', actions: [place('H.gimbalBase'), place('H.s7', { from: [0, 0.1, 0], hover: true }), place('H.s7.hd', { fromAnchor: 'H.s7:driveCentre', d: 0.04, ride: 'H.s7', dur: 1.3 }), screws('M3x6', ['H.s7:driveCentre'], { ride: 'H.s7', dur: 1.1 }), seat('H.s7', { with: ['H.s7.hd'] }), caseScrews('H.s7')] },
      { id: 'h.yaw', title: 'Yaw link onto the horn', view: 'frontRight',
        text: 'Seat the yaw link on the horn of motor H7. Fix it with four M3×6 screws.',
        source: 'xle', actions: [place('H.gimbalYaw', { from: [0, 0.09, 0] }), screws('M3x6', at('H.s7', 'driveRing', [0, 1, 2, 3]), { proud: 0.004 })] },
      { id: 'h.pitch', title: 'Pitch motor into the yaw link', view: 'frontLeft',
        text: 'Fit both horns to motor H8, the drive horn with one M3×6 screw. Slide the motor into the yaw link and fix it with four M2×6 screws.',
        source: 'xle', actions: [place('H.s8', { from: [0, 0.03, 0.1], hover: true }), place('H.s8.hd', { fromAnchor: 'H.s8:driveCentre', d: 0.04, ride: 'H.s8', dur: 1.3 }), screws('M3x6', ['H.s8:driveCentre'], { ride: 'H.s8', dur: 1.1 }), place('H.s8.hi', { fromAnchor: 'H.s8:idlerCentre', d: 0.04, ride: 'H.s8', dur: 1.3 }), seat('H.s8', { with: ['H.s8.hd', 'H.s8.hi'] }), caseScrews('H.s8')] },
      { id: 'h.bracket', title: 'Camera bracket onto the pitch motor', view: 'frontRight',
        text: 'Spring the bracket over motor H8 so each ear sits on a horn. Fix it with four M3×6 screws on each side.',
        source: 'cad', actions: [place('H.bracket', { from: [0, 0.09, 0.03] }), screws('M3x6', at('H.bracket', 'drive', [0, 1, 2, 3])), screws('M3x6', at('H.bracket', 'idler', [0, 1, 2, 3]))] },
      { id: 'h.cam', title: 'Head camera', view: 'frontRight',
        text: 'Screw the third camera to the bracket with four M2 screws, lens facing forward, cable through the cut-out. Link the two head motors with a 3-pin cable.',
        source: 'cad', actions: [place('H.cam', { from: [0, 0, 0.08] }), screws('M2x6', at('H.cam', 'screw', [0, 1, 2, 3])), cable('H.c8'), joint(null, { 'head.yaw': 0.6 }, { dur: 0.9 }), joint(null, { 'head.yaw': 0, 'head.pitch': -0.3 }, { dur: 0.9 }), joint(null, { 'head.pitch': 0 }, { dur: 0.7 }), bench('head', 'head')] },
    ] },

  // ======================================================================== arm base
  { id: 'top', title: 'Arm base',
    summary: 'The platform that carries both arms and the neck.',
    steps: [
      { id: 't.join', title: 'Join the two halves of the arm base', view: 'frontRight',
        text: 'Push the halves together so their tabs overlap. Screw through the tabs with M3 screws, from above and from below.',
        tips: ['Turn the halves upside down to reach the screws underneath.'],
        source: 'xle', actions: [place('T.baseL'), place('T.baseR', { from: [-0.14, 0, 0] }), screws('M3x8', ['top:joinA0', 'top:joinA1', 'top:joinA2']), screws('M3x8', ['top:joinB0', 'top:joinB1', 'top:joinB2'], { dur: 1.2 })] },
      { id: 't.centre', title: 'Fit the centre shell', view: 'frontRight',
        text: 'Lower the centre shell across the joint. Screw it into both halves with M3 screws, three per side.',
        source: 'xle', actions: [place('T.center', { from: [0, 0.12, 0] }), screws('M3x8', ['top:centre0', 'top:centre1', 'top:centre2', 'top:centre3', 'top:centre4', 'top:centre5'])] },
      { id: 't.neck', title: 'Stand the neck on the centre shell', view: 'frontLeft',
        text: 'Set the neck on the centre shell. Fix its four feet with M3 screws.',
        source: 'xle', actions: [place('H.neck', { from: [0, 0.16, 0] }), screws('M3x8', ['top:neck0', 'top:neck1', 'top:neck2', 'top:neck3'])] },
      { id: 't.head', title: 'Bolt the head to the neck', view: 'frontRight', focus: ['H.*'],
        text: 'Sit the gimbal base on top of the neck. Fix it with four M3×12 screws into four M3 nuts under the neck\'s top plate. Feed the motor and camera cables down through the neck.',
        hardware: [['M3 nut', 4]],
        source: 'xle', actions: [attach('head', { from: [0, 0.14, 0] }), screws('M3x12', ['head:neck0', 'head:neck1', 'head:neck2', 'head:neck3'])] },
      { id: 't.tables', title: 'Drop in the two turntables', view: 'high',
        text: 'Seat a turntable on each half of the base. They let you choose which way each arm faces.',
        source: 'cad', actions: [place(['T.tableL', 'T.tableR'], { from: [0, 0.09, 0] })] },
      { id: 't.armL', title: 'Left arm onto its turntable', view: 'frontRight', focus: ['L.*', 'T.*'],
        text: 'Stand the left arm on the left turntable, facing forward, and screw its base down.',
        tips: ['Left and right mean the robot\'s own left and right, seen from behind it.'],
        source: 'cad', actions: [attach('L', { from: [0, 0.16, 0] }), screws('M3x12', at('L', 'foot', [0, 1, 2, 3]))] },
      { id: 't.armR', title: 'Right arm onto its turntable', view: 'frontLeft', focus: ['R.*', 'T.*'],
        text: 'Do the same on the right.',
        source: 'cad', actions: [attach('R', { from: [0, 0.16, 0] }), screws('M3x12', at('R', 'foot', [0, 1, 2, 3]))] },
      { id: 't.turn', title: 'Choose the arm direction', view: 'high', focus: ['L.*', 'R.*', 'T.*', 'H.*'],
        text: 'Turn each turntable to point the arm where you want it, then tighten. Forward is the usual choice. Angled outward gives the arms more room.',
        source: 'xle2w', actions: [joint(null, { tableL: 0.6, tableR: -0.6 }, { dur: 1.3 }), wait(0.5), joint(null, { tableL: 0, tableR: 0 }, { dur: 1.3 }), bench('top', 'top', { variants: ['cart'] }), bench('top', 'kitTop', { variants: ['kit'] })] },
    ] },

  // ======================================================================== drive wheels
  { id: 'wheels', title: 'Drive wheels',
    summary: 'Two motor-driven wheel modules.',
    steps: [
      { id: 'w.motor', title: 'Motor W9 into the left wheel mount', view: 'frontRight',
        text: 'Slide motor W9 into the pocket of the left wheel mount, shaft toward the round opening. Fix it with four M2×6 screws.',
        source: 'cad', actions: WL.motor },
      { id: 'w.horn', title: 'Bearing and horn', view: 'frontRight',
        text: 'Press the 30×37×4 mm bearing into its seat around the shaft. Fit the drive horn with one M3×6 screw.',
        tips: ['The bearing carries the robot\'s weight so the motor shaft does not have to.'],
        source: 'xle2w', actions: WL.horn },
      { id: 'w.hub', title: 'Hub onto the horn', view: 'frontRight',
        text: 'Push the hub on. Its collar slides into the bearing and its face sits on the horn. Fix it to the horn with four M3×6 screws.',
        source: 'cad', actions: WL.hub },
      { id: 'w.wheel', title: 'Wheel and cap', view: 'frontRight',
        text: 'Slide the wheel onto the hub and add the cap. Clamp the wheel with five long M3 screws that pass between the spokes into the hub.',
        tips: ['This joint can work loose with use. Check the screws now and then.'],
        warn: ['The screw length shown (about 35 mm) is measured from the CAD. Use the long screws that came with the wheel parts.'],
        source: 'cad', actions: [...WL.wheel, joint(null, { 'WL.spin': 6.283 }, { dur: 1.6 }), bench('WL', 'wheelL', { variants: ['cart'] }), bench('WL', 'kitWheelL', { variants: ['kit'] })] },
      { id: 'w.right', title: 'Build the right wheel the same way', view: 'frontLeft',
        text: 'Motor W10 into the right mount, then bearing, horn, hub, wheel and cap. The right mount is a mirror image of the left.',
        source: 'cad', actions: [...fast(WR.motor), ...fast(WR.horn), ...fast(WR.hub), ...fast(WR.wheel), joint(null, { 'WR.spin': 6.283 }, { dur: 1.2 }), bench('WR', 'wheelR', { variants: ['cart'] }), bench('WR', 'kitWheelR', { variants: ['kit'] })] },
    ] },

  // ======================================================================== cart
  { id: 'cart', title: 'The cart', variants: ['cart'],
    summary: 'IKEA RÅSKOG, with drive wheels in place of two castors.',
    steps: [
      { id: 'c.frame', title: 'Frame and uprights', view: 'frontRight',
        text: 'Build the cart from its own manual. Join the upright sections and stand them in the base frame (IKEA steps 1 and 2).',
        source: 'ikea', actions: [place('C.frame'), place(['C.postsA', 'C.postsB'], { from: [0, 0.3, 0] })] },
      { id: 'c.trays', title: 'Hang the three trays', view: 'frontRight',
        text: 'Hook each tray onto the uprights, bottom tray first. Lock each one with a clamp plate, bolt and cap nut at both ends (IKEA steps 3 to 5).',
        source: 'ikea', actions: [
          place('C.tray0', { from: [0, 0.22, 0] }), place(['C.clamp0', 'C.clamp1'], { radial: 0.09, radialAxis: 'x', dur: 1.3 }),
          place('C.tray1', { from: [0, 0.22, 0] }), place(['C.clamp2', 'C.clamp3'], { radial: 0.09, radialAxis: 'x', dur: 1.3 }),
          place('C.tray2', { from: [0, 0.22, 0] }), place(['C.clamp4', 'C.clamp5'], { radial: 0.09, radialAxis: 'x', dur: 1.3 }),
        ] },
      { id: 'c.castors', title: 'Fit only two castors', view: 'front', focus: ['C.frame', 'C.castor.rl', 'C.castor.rr', 'C.tray0'],
        text: 'Lay the cart on its back. Screw the two locking castors into the two rear corners. Leave the two front corners empty: the drive wheels go there. Keep the other two castors as spares.',
        source: 'photo', actions: [bench('cart', 'cartOnBack', { dur: 1.8 }), place(['C.castor.rl', 'C.castor.rr'], { fromLocal: [0, -0.12, 0] })] },
      { id: 'c.wheelL', title: 'Left wheel module onto the frame', view: 'frontRight', focus: ['WL.*', 'C.frame'],
        text: 'Hold the left wheel module up to the front-left corner so the bent tube drops into its channel, with the wheel outside the short end of the cart. Close the clip over the tube and fix it with two M3 screws.',
        tips: ['The hole in the floor of the channel lines up with the castor thread in the frame. An M8×20 bolt through it locks the module in place (not in the kit).'],
        source: 'photo', actions: [attach('WL', { fromLocal: [0, -0.2, 0] }), place('WL.clip', { fromLocal: [0, -0.06, 0] }), screws('M3x12', ['WL:clip0', 'WL:clip1'])] },
      { id: 'c.wheelR', title: 'Right wheel module onto the frame', view: 'frontLeft', focus: ['WR.*', 'C.frame'],
        text: 'Do the same at the front-right corner.',
        source: 'photo', actions: [attach('WR', { fromLocal: [0, -0.2, 0] }), place('WR.clip', { fromLocal: [0, -0.06, 0] }), screws('M3x12', ['WR:clip0', 'WR:clip1'])] },
      { id: 'c.stand', title: 'Stand the cart up', view: 'frontRight', focus: ['C.*', 'WL.*', 'WR.*'],
        text: 'Set the cart back on its wheels: two drive wheels at the front, two castors at the back. It should sit level and not rock.',
        tips: ['If a drive wheel carries no weight, loosen its clip, press the module up against the tube and tighten again.'],
        source: 'photo', actions: [bench('cart', 'cart', { dur: 1.8 })] },
    ] },

  // ======================================================================== mounting
  { id: 'mount', title: 'Onto the cart', variants: ['cart'],
    summary: 'Arms on top, computer and power below.',
    steps: [
      { id: 'm.top', title: 'Seat the arm base in the top tray', view: 'frontRight', focus: ['T.*', 'C.tray2', 'L.*', 'R.*', 'H.*'],
        text: 'Lift the whole top assembly into the top tray, tight against the front wall, with the arms above the drive wheels.',
        warn: ['The written manual does not yet say exactly where the base sits or how it is fixed. This placement follows photos of finished robots. Check the official assembly video before you drill or cut anything.'],
        tips: ['Tidy the cables under the centre shell first. They are hard to reach once the base is in the tray.'],
        source: 'photo', actions: [attach('top', { from: [0, 0.3, 0] })] },
      { id: 'm.mesh', title: 'Open the mesh for cables', view: 'high', focus: ['C.tray2', 'T.center'],
        text: 'Where a cable has to pass down through a tray, snip out the centre of one mesh cell with flush cutters. Remove only the centre "x" so the mesh stays strong.',
        source: 'xle', actions: [wait(1.4)] },
      { id: 'm.compute', title: 'Computer in the middle tray', view: 'frontLeft', focus: ['E.*', 'C.tray1'],
        text: 'Put the Raspberry Pi, in its case, and the USB hub in the middle tray. A laptop works too.',
        source: 'xle', actions: [attach('E', { dur: 0.05 }), place(['E.pi', 'E.hub'], { from: [0, 0.14, 0.2] })] },
      { id: 'm.power', title: 'Power in the bottom tray', view: 'frontLeft', focus: ['P.*', 'C.tray0'],
        text: 'Lay the two 12 V supplies in the bottom tray to keep the weight low.',
        tips: ['To drive without a mains lead, use a USB-C power station here instead, with two USB-C to 12 V cables.'],
        source: 'xle', actions: [attach('P', { dur: 0.05 }), place(['P.psu1', 'P.psu2'], { from: [0, 0.14, 0.2] })] },
    ] },

  // ======================================================================== table (kit only)
  { id: 'bench', title: 'Set up on the table', variants: ['kit'],
    summary: 'Computer and power next to the robot.',
    steps: [
      { id: 'b.compute', title: 'Computer and power beside the arm base', view: 'frontLeft', focus: ['E.*', 'P.*', 'T.*'],
        text: 'Set the Raspberry Pi (or a laptop) and the USB hub beside the arm base, with the two 12 V supplies next to them.',
        source: 'xle', actions: [bench('E', 'kitCompute', { dur: 0.05 }), bench('P', 'kitPower', { dur: 0.05 }), place(['E.pi', 'E.hub'], { from: [0, 0.14, 0] }), place(['P.psu1', 'P.psu2'], { from: [0, 0.14, 0] })] },
    ] },

  // ======================================================================== wiring
  { id: 'wiring', title: 'Wiring',
    summary: 'Motors, cameras, then power last.',
    steps: [
      { id: 'x.head', title: 'Connect the head motors', view: 'frontRight', focus: ['H.*', 'L.board', 'L.base', 'T.center'],
        text: 'Plug the cable from the head motors into the spare motor port on the LEFT arm\'s control board.',
        source: 'driver', actions: [cable('H.c7', { dur: 1.8 })] },
      { id: 'x.wheels', title: 'Connect the wheel motors', view: 'front', focus: ['WL.*', 'WR.*', 'R.board', 'R.base'],
        text: 'Run a long 3-pin cable from the spare motor port on the RIGHT arm\'s control board to motor W10. Run a second one from W10 on to W9.',
        tips: ['The standard motor cables are too short for this run. Use the long cables or an extension kit.', 'If you extend a cable yourself, keep the three wires in the same order at both ends.'],
        source: 'driver', actions: [cable('W.c10', { dur: 2 }), cable('W.c9', { dur: 1.8 })] },
      { id: 'x.usb', title: 'USB: boards to the computer', view: 'frontLeft', focus: ['L.board', 'R.board', 'E.*'],
        text: 'Run one USB-C cable from each control board to the computer.',
        source: 'xle', actions: [cable('usb.L', { dur: 1.7 }), cable('usb.R', { dur: 1.7 })] },
      { id: 'x.cams', title: 'Cameras', view: 'frontLeft', focus: ['L.cam', 'R.cam', 'H.cam', 'E.*'],
        text: 'Plug the two wrist cameras and the head camera into the hub, and the hub into the computer.',
        source: 'xle', actions: [cable(['cam.L', 'cam.R'], { dur: 1.8 }), cable('cam.H', { dur: 1.6 }), cable('usb.hub', { dur: 1.0 })] },
      { id: 'x.power', title: 'Power, last', view: 'frontLeft', focus: ['P.*', 'L.board', 'R.board'],
        text: 'Plug a 12 V supply into each control board. Do this last.',
        warn: ['Connect power only after every other cable is in. Unplug power before you plug or unplug anything else. This protects the control boards.'],
        source: 'xle', actions: [cable('pwr.L', { dur: 1.8 }), cable('pwr.R', { dur: 1.8 })] },
    ] },

  // ======================================================================== finish
  { id: 'finish', title: 'Finish',
    summary: 'Checks before first power-up.',
    steps: [
      { id: 'f.check', title: 'Check it over', view: 'frontRight', focus: 'robot',
        text: 'Turn every joint by hand once more and look for pinched cables. Then power up and check that every motor answers: the left board should see IDs 1 to 8, the right board IDs 1 to 6, 9 and 10. Last, calibrate each arm with <code>lerobot-calibrate</code>.',
        tips: ['The first time the motors are powered, keep your hands clear and the drive wheels off the ground.'],
        source: 'xle', actions: [
          joint('L', { shoulder_lift: -0.6, elbow_flex: 0.7, wrist_flex: 0.4, gripper: 1.0 }, { dur: 1.3 }), joint('R', { shoulder_lift: -0.6, elbow_flex: 0.7, wrist_flex: 0.4, gripper: 1.0 }, { par: true, dur: 1.3 }),
          joint(null, { 'head.yaw': -0.5, 'head.pitch': -0.3 }, { dur: 1.0 }), joint(null, { 'head.yaw': 0.5 }, { dur: 1.2 }), joint(null, { 'head.yaw': 0, 'head.pitch': 0 }, { dur: 1.0 }),
          joint(null, { 'WL.spin': 12.566, 'WR.spin': -12.566 }, { dur: 1.8 }),
          joint('L', { shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, gripper: 0 }, { dur: 1.2 }), joint('R', { shoulder_lift: 0, elbow_flex: 0, wrist_flex: 0, gripper: 0 }, { par: true, dur: 1.2 }),
        ] },
      { id: 'f.cart', title: 'Lift it, never push it', view: 'frontLeft', focus: 'robot', variants: ['cart'],
        text: 'The robot weighs about 12 kg. Pushing it like a cart with the motors off forces the wheel motors backwards and can strip their gears. Lift it when you need to move it by hand.',
        source: 'xle', actions: [wait(2.0)] },
      { id: 'f.kit', title: 'Adding the cart later', view: 'frontLeft', focus: 'robot', variants: ['kit'],
        text: 'Everything you built carries over unchanged. Switch to "With IKEA cart" at the top and continue from the chapter "The cart".',
        source: 'xle2w', actions: [wait(2.0)] },
    ] },
];
