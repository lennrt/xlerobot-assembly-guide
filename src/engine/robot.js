// The finished robot as data: a tree of frames, the parts that live in each frame with their
// seated ("home") pose, and named fastener anchors. Nothing here says *when* a part goes on —
// that is tutorial/steps.js. Poses come from three sources:
//   * SO-101 arms: the upstream URDF (exact link/visual transforms)
//   * XLeRobot printed parts: their positions in the upstream STEP files
//   * everything joining the two (arm on turntable, top assembly in the cart, wheel modules on
//     the cart frame): derived below from CAD features and the dimensions in models/dims.js
import * as THREE from '../../vendor/three/three.module.min.js';
import { CART, WHEEL, BEARING } from '../models/dims.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const I4 = () => new THREE.Matrix4();
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const TV = (v) => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);
const mul = (...ms) => ms.reduce((a, b) => a.clone().multiply(b));
const inv = (m) => m.clone().invert();
const rowMajor = (a) => new THREE.Matrix4().set(...a);
const rotX = (a) => new THREE.Matrix4().makeRotationX(a);
const rotY = (a) => new THREE.Matrix4().makeRotationY(a);
const rotZ = (a) => new THREE.Matrix4().makeRotationZ(a);
// basis(x, y, z): rotation whose columns are the images of the local axes
const basis = (x, y, z) => new THREE.Matrix4().makeBasis(V(...x), V(...y), V(...z));

function urdfOrigin(xyz, rpy) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  m.setPosition(xyz[0], xyz[1], xyz[2]);
  return m;
}

// Servo-frame constants (metres), measured on the upstream servo mesh. +Z is the drive horn.
export const SERVO = {
  axis: V(0.0125, 0, 0),
  driveFace: 0.0187, // outer face of the drive horn
  idlerFace: -0.0177, // outer face of the idler horn
  topFace: 0.0159,
  bottomFace: -0.0159,
  caseTop: [[-0.0165, -0.01025], [-0.0165, 0.01025], [0.0042, -0.01025], [0.0042, 0.01025]],
  caseBottom: [[-0.0203, -0.01025], [-0.0203, 0.01025], [0.0042, -0.01025], [0.0042, 0.01025]],
  hornRing: [[0.00755, -0.00495], [0.00755, 0.00495], [0.01745, -0.00495], [0.01745, 0.00495]],
  sockets: [[-0.00155, -0.0052], [-0.00155, 0.0052]], // the two 3-pin bus sockets, on the bottom face
};
// drive-horn mesh -> idler position: flip about the X-parallel line through the origin, then
// shift so the outer faces line up (the idler disc is 0.4 mm thinner in the source mesh)
const IDLER_FROM_DRIVE = mul(T(0, 0, SERVO.idlerFace + SERVO.driveFace), rotX(Math.PI));

const ARM_LINKS = ['base_link', 'shoulder_link', 'upper_arm_link', 'lower_arm_link', 'wrist_link', 'gripper_link', 'moving_jaw_so101_v1_link'];
const LINK_SHORT = {
  base_link: '', shoulder_link: '.shoulder', upper_arm_link: '.upper', lower_arm_link: '.lower',
  wrist_link: '.wristL', gripper_link: '.grip', moving_jaw_so101_v1_link: '.jawL',
  wrist_camera_mount_link: '.camMountL', wrist_camera_link: '.camL',
};
// which servo number sits in which URDF link, in URDF visual order
const LINK_SERVO = { base_link: 1, shoulder_link: 2, upper_arm_link: 3, lower_arm_link: 4, wrist_link: 5, gripper_link: 6 };
const MESH_PART = {
  so101_base: 'base', so101_base_motor_holder: 'baseHolder', so101_board_plate: 'plate',
  so101_shoulder: 'shoulder', so101_shoulder_motor_holder: 'shoulderHolder', so101_upper_arm: 'upper',
  so101_forearm: 'forearm', so101_wrist_motor_holder: 'wristHolder', so101_wrist: 'wrist',
  so101_gripper: 'gripper', so101_jaw: 'jaw', so101_cam_mount: 'camMount', uvc_camera: 'cam',
};
export const JOINTS = ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'];

function findCyl(analytic, pred) {
  return (analytic?.cylinders || []).filter(pred);
}

export function buildRobot({ meshes, cad }, cartParts) {
  const frames = {};
  const parts = {};
  const anchors = {};
  const meta = {};

  const frame = (id, parent, home, extra = {}) => { frames[id] = { id, parent, home: home.clone(), ...extra }; return frames[id]; };
  // A mesh part whose native-frame transform inside `frameId` is `native`.
  const meshPart = (id, frameId, meshName, native, material, extra = {}) => {
    const m = meshes.get(meshName);
    if (!m) throw new Error('missing mesh ' + meshName);
    parts[id] = { id, frame: frameId, mesh: meshName, local: mul(native, TV(m.center)), native: native.clone(), material, ...extra };
    return parts[id];
  };
  const modelPart = (id, frameId, model, local, extra = {}) => {
    parts[id] = { id, frame: frameId, model, local: local.clone(), ...extra };
    return parts[id];
  };
  const anchor = (id, frameId, pos, dir) => { anchors[id] = { id, frame: frameId, pos: pos.clone(), dir: dir.clone().normalize() }; };

  // Adds a servo (body + horns) with its anchors. `S` = servo frame -> `frameId` coordinates.
  // `hornFrame` optionally puts the drive horn (and what bolts to it) in the rotating child frame.
  const addServo = (id, frameId, S, { horns = 'both', num, bus } = {}) => {
    meshPart(id, frameId, 'servo_body', S, 'servoBody', { kind: 'servo', servoNum: num, bus, servoFrame: S.clone() });
    if (horns === 'both' || horns === 'drive') meshPart(id + '.hd', frameId, 'servo_horn', S, 'brass', { kind: 'horn' });
    if (horns === 'both') meshPart(id + '.hi', frameId, 'servo_horn', mul(S, IDLER_FROM_DRIVE), 'brass', { kind: 'horn' });
    const p = (x, y, z) => V(x, y, z).applyMatrix4(S);
    const d = (x, y, z) => V(x, y, z).transformDirection(S);
    SERVO.caseTop.forEach(([x, y], i) => anchor(`${id}:caseTop${i}`, frameId, p(x, y, SERVO.topFace), d(0, 0, -1)));
    SERVO.caseBottom.forEach(([x, y], i) => anchor(`${id}:caseBottom${i}`, frameId, p(x, y, SERVO.bottomFace), d(0, 0, 1)));
    SERVO.hornRing.forEach(([x, y], i) => {
      anchor(`${id}:driveRing${i}`, frameId, p(x, y, SERVO.driveFace), d(0, 0, -1));
      anchor(`${id}:idlerRing${i}`, frameId, p(x, y, SERVO.idlerFace), d(0, 0, 1));
    });
    anchor(`${id}:driveCentre`, frameId, p(SERVO.axis.x, 0, SERVO.driveFace), d(0, 0, -1));
    anchor(`${id}:idlerCentre`, frameId, p(SERVO.axis.x, 0, SERVO.idlerFace), d(0, 0, 1));
    SERVO.sockets.forEach(([x, y], i) => anchor(`${id}:socket${i}`, frameId, p(x, y, SERVO.bottomFace - 0.002), d(0, 0, 1)));
    anchor(`${id}:label`, frameId, p(-0.008, 0, 0), d(0, 0, 1));
  };

  frame('world', null, I4());

  // ---------------------------------------------------------------- cart (user supplied)
  frame('cart', 'world', I4(), { detachable: true, park: 'cart' });
  if (cartParts) {
    const put = (id, e, extra = {}) => modelPart(id, 'cart', e.model, new THREE.Matrix4().compose(
      V(...e.position), new THREE.Quaternion(...e.quaternion), V(1, 1, 1)), { opts: e.opts || {}, group: 'cart', variants: ['cart'], ...extra });
    put('C.frame', cartParts.frame);
    cartParts.posts.forEach((e, i) => put(i === 0 ? 'C.postsA' : 'C.postsB', e));
    cartParts.trays.forEach((e, i) => put('C.tray' + i, e));
    cartParts.clamps.forEach((e, i) => put('C.clamp' + i, e));
    // the two front castors make way for the drive wheels and stay in the parts layout as spares
    cartParts.castors.forEach((e) => put('C.' + e.id, e, /\.f[lr]$/.test(e.id) ? { loose: true, spare: true } : {}));
  }

  // ---------------------------------------------------------------- top assembly (STEP coords)
  // STEP axes: Z up, Y along the row of the two arm bases, +X the flush face of the three boxes.
  // World: STEP Y -> +X (cart long axis), STEP Z -> +Y, STEP X -> +Z (front).
  const P_TOP = basis([0, 0, 1], [1, 0, 0], [0, 1, 0]); // columns = images of STEP x, y, z
  const baseA = meshes.get('xle_armbase_a');
  const baseB = meshes.get('xle_armbase_b');
  const stepMinZ = baseA.center.z - baseA.half.z;
  const stepMidY = ((baseA.center.y + baseA.half.y) + (baseB.center.y - baseB.half.y)) / 2;
  const stepFlushX = baseA.center.x + baseA.half.x;
  const trayInnerFrontZ = CART.trayFloorZ / 2 - 0.004;
  const TOP_HOME = mul(T(0, CART.trayFloorY[2], trayInnerFrontZ), P_TOP, T(-stepFlushX, -stepMidY, -stepMinZ));
  frame('top', 'cart', TOP_HOME, { detachable: true, park: 'work' });
  meta.top = { stepMinZ, stepMidY, stepFlushX, footprint: [baseA.half.x * 2, (baseA.center.y + baseA.half.y) - (baseB.center.y - baseB.half.y)] };

  const stepPart = (id, meshName, material, frameId = 'top', toLocal = I4(), extra = {}) => meshPart(id, frameId, meshName, toLocal, material, extra);
  stepPart('T.baseL', 'xle_armbase_a', 'pla');
  stepPart('T.baseR', 'xle_armbase_b', 'pla');
  stepPart('T.center', 'xle_center_base', 'plaAlt');
  stepPart('H.neck', 'xle_neck', 'pla');
  stepPart('H.gimbalBase', 'xle_gimbal_base', 'plaAlt');

  // turntables rotate about their own axis so the arm direction can be chosen
  const tableDefs = [['L', 'xle_turntable_a'], ['R', 'xle_turntable_b']];
  for (const [side, meshName] of tableDefs) {
    const tm = meshes.get(meshName);
    const pivot = T(tm.center.x, tm.center.y, tm.center.z + tm.half.z); // centre of the top face
    frame('table' + side, 'top', pivot, { joint: 'z', q: 0 });
    stepPart('T.table' + side, meshName, 'plaAlt', 'table' + side, inv(pivot));
  }

  // ---------------------------------------------------------------- head (gimbal on the neck)
  const S7 = rowMajor(cad.gimbal.yawServo);
  const S8 = rowMajor(cad.gimbal.pitchServo);
  // snap the registered rotations to the nearest axis-aligned rotation (they are within ~1.5 deg)
  for (const m of [S7, S8]) {
    const e = m.elements;
    for (const c of [0, 1, 2]) {
      const col = [e[c * 4], e[c * 4 + 1], e[c * 4 + 2]];
      const k = col.map(Math.abs).indexOf(Math.max(...col.map(Math.abs)));
      for (let r = 0; r < 3; r++) e[c * 4 + r] = r === k ? Math.sign(col[k]) : 0;
    }
  }
  // the gimbal is built on the bench as one sub-assembly and then bolted to the neck
  const gb = meshes.get('xle_gimbal_base');
  const headHome = T(gb.center.x, gb.center.y, gb.center.z - gb.half.z);
  const toHead = inv(headHome);
  frame('head', 'top', headHome, { detachable: true, park: 'work' });
  parts['H.gimbalBase'].frame = 'head';
  parts['H.gimbalBase'].local = mul(toHead, parts['H.gimbalBase'].local);
  addServo('H.s7', 'head', mul(toHead, S7), { horns: 'drive', num: 7, bus: 1 });
  const yawPivot = mul(toHead, S7, TV(SERVO.axis));
  frame('head.yaw', 'head', yawPivot, { joint: 'z', q: 0 });
  // the drive horn turns with the output shaft
  parts['H.s7.hd'].frame = 'head.yaw';
  parts['H.s7.hd'].local = mul(inv(yawPivot), parts['H.s7.hd'].local);
  const S8h = mul(toHead, S8);
  stepPart('H.gimbalYaw', 'xle_gimbal_yaw', 'pla', 'head.yaw', mul(inv(yawPivot), toHead));
  addServo('H.s8', 'head.yaw', mul(inv(yawPivot), S8h), { num: 8, bus: 1 });
  const pitchPivot = mul(inv(yawPivot), S8h, TV(SERVO.axis));
  frame('head.pitch', 'head.yaw', pitchPivot, { joint: 'z', q: 0 });
  for (const h of ['H.s8.hd', 'H.s8.hi']) {
    parts[h].frame = 'head.pitch';
    parts[h].local = mul(inv(pitchPivot), parts[h].local);
  }
  // gimbal base -> neck: four M3x12 through the base flange corners, nuts under the neck top
  const neck = meshes.get('xle_neck');
  const flange = findCyl(cad.analytic.xle_gimbal_base, (c) => Math.abs(c.dir[2]) > 0.99 && c.r > 0.0014 && c.r < 0.0021);
  const seenHole = [];
  for (const c of flange) {
    if (seenHole.some((h) => Math.hypot(h[0] - c.foot[0], h[1] - c.foot[1]) < 0.002)) continue;
    seenHole.push(c.foot);
  }
  seenHole.slice(0, 4).forEach((h, i) => {
    anchor(`head:neck${i}`, 'top', V(h[0], h[1], gb.center.z - gb.half.z + 0.004), V(0, 0, -1));
    anchor(`head:nut${i}`, 'top', V(h[0], h[1], neck.center.z + neck.half.z - 0.004), V(0, 0, 1));
  });
  meta.headHoles = seenHole.length;

  // RGB head bracket (the variant with the 28 mm hole pattern for a 32x32 UVC camera module).
  // The STEP file stores it loose, so it is seated here: its ear axis on the pitch servo axis,
  // the two ear faces on the two horn faces, camera plate up and forward.
  const br = cad.analytic.xle_head_bracket_a;
  const ear = findCyl(br, (c) => Math.abs(c.r - 0.0101) < 2e-4 && Math.abs(c.dir[1]) > 0.99)[0];
  const earMid = (ear.span[0] + ear.span[1]) / 2;
  const hornMid = (SERVO.driveFace + SERVO.idlerFace) / 2;
  const bracketToPitch = mul(T(0, 0, hornMid), basis([1, 0, 0], [0, 0, -1], [0, 1, 0]), T(-ear.foot[0], -earMid, -ear.foot[2]));
  stepPart('H.bracket', 'xle_head_bracket_a', 'pla', 'head.pitch', bracketToPitch);
  const brMesh = meshes.get('xle_head_bracket_a');
  const plateX = brMesh.center.x - brMesh.half.x; // front face of the camera plate (STEP -X side)
  const camHoles = findCyl(br, (c) => Math.abs(c.r - 0.0015) < 3e-4 && Math.abs(c.dir[0]) > 0.99);
  const plateZ = brMesh.center.z + brMesh.half.z - 0.0164;
  const camNative = mul(bracketToPitch, T(plateX - 0.0016, earMid, plateZ), basis([0, -1, 0], [0, 0, 1], [-1, 0, 0]));
  meshPart('H.cam', 'head.pitch', 'uvc_camera', camNative, 'camera');
  [[-0.014, -0.014], [0.014, -0.014], [-0.014, 0.014], [0.014, 0.014]].forEach(([x, y], i) =>
    anchor(`H.cam:screw${i}`, 'head.pitch', V(x, y, 0.0).applyMatrix4(camNative), V(0, 0, -1).transformDirection(camNative)));
  // bracket-to-horn screws go in from outside each ear
  SERVO.hornRing.forEach(([x, y], i) => {
    const toP = mul(inv(pitchPivot), mul(inv(yawPivot), S8h));
    anchor(`H.bracket:drive${i}`, 'head.pitch', V(x, y, SERVO.driveFace + 0.004).applyMatrix4(toP), V(0, 0, -1).transformDirection(toP));
    anchor(`H.bracket:idler${i}`, 'head.pitch', V(x, y, SERVO.idlerFace - 0.004).applyMatrix4(toP), V(0, 0, 1).transformDirection(toP));
  });
  void camHoles;
  meta.head = { S7, S8, yawPivot, pitchPivot };

  // ---------------------------------------------------------------- SO-101 arms (URDF)
  const urdf = cad.urdf;
  const jointByChild = {};
  for (const [name, j] of Object.entries(urdf.joints)) jointByChild[j.child] = { name, ...j };

  // base footprint in base_link coordinates, used to seat the arm on its turntable
  const baseVis = urdf.links.base_link.visuals.find((v) => v.mesh === 'so101_base');
  const baseMesh = meshes.get('so101_base');
  const baseBox = new THREE.Box3(baseMesh.half.clone().negate(), baseMesh.half.clone())
    .applyMatrix4(mul(urdfOrigin(baseVis.xyz, baseVis.rpy), TV(baseMesh.center)));
  const baseFoot = V((baseBox.min.x + baseBox.max.x) / 2, (baseBox.min.y + baseBox.max.y) / 2, baseBox.min.z);
  meta.armBaseBox = baseBox;

  for (const side of ['L', 'R']) {
    // URDF base_link: Z up, the arm reaches toward +X... the seat puts the base footprint centre on
    // the turntable centre; turntable rotation picks the facing.
    const seat = mul(rotZ(0), T(-baseFoot.x, -baseFoot.y, -baseFoot.z));
    frame(side, 'table' + side, seat, { kind: 'arm', detachable: true, park: 'work' });
    const fid = (link) => side + LINK_SHORT[link];
    for (const link of Object.keys(urdf.links)) {
      if (!(link in LINK_SHORT)) continue;
      const j = jointByChild[link];
      if (link !== 'base_link') {
        if (!j) continue;
        frame(fid(link), fid(j.parent), urdfOrigin(j.xyz, j.rpy), j.type === 'revolute' ? { joint: 'z', q: 0, jointName: j.name, limit: j.limit } : {});
      }
      let servoSeen = false;
      for (const v of urdf.links[link].visuals) {
        const native = urdfOrigin(v.xyz, v.rpy);
        if (v.mesh === 'servo' || v.mesh === 'servo1') {
          if (servoSeen) continue;
          servoSeen = true;
          const n = LINK_SERVO[link];
          addServo(`${side}.s${n}`, fid(link), native, { horns: v.mesh === 'servo' ? 'both' : 'drive', num: n, bus: side === 'L' ? 1 : 2 });
        } else if (MESH_PART[v.mesh]) {
          const name = MESH_PART[v.mesh];
          const scale = v.mesh === 'so101_cam_mount' ? native : native; // mesh already scaled to metres in the pack
          meshPart(`${side}.${name}`, fid(link), v.mesh, scale, name === 'cam' ? 'camera' : (['baseHolder', 'shoulderHolder', 'wristHolder', 'plate', 'camMount'].includes(name) ? 'plaAlt' : 'pla'));
        }
      }
    }
  }

  // The horn that drives the next link belongs, mechanically, to the child link. Re-home each
  // arm servo's horns into the child frame so they turn with it.
  const hornChild = { 1: 'shoulder_link', 2: 'upper_arm_link', 3: 'lower_arm_link', 4: 'wrist_link', 5: 'gripper_link', 6: 'moving_jaw_so101_v1_link' };
  const linkOfServo = Object.fromEntries(Object.entries(LINK_SERVO).map(([l, n]) => [n, l]));
  for (const side of ['L', 'R']) {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const childFrame = side + LINK_SHORT[hornChild[n]];
      const parentFrame = side + LINK_SHORT[linkOfServo[n]];
      if (!frames[childFrame]) continue;
      const toChild = inv(frames[childFrame].home);
      // only valid at q = 0 (home is the joint origin); the rig rotates the child about its Z afterwards
      for (const suffix of ['.hd', '.hi']) {
        const p = parts[`${side}.s${n}${suffix}`];
        if (!p || p.frame !== parentFrame) continue;
        p.frame = childFrame;
        p.local = mul(toChild, p.local);
      }
    }
  }

  // ---------------------------------------------------------------- drive wheel modules
  // dual-wheel STEP axes: +Y is DOWN, the axle runs along X, the cart tube bends from X into Z.
  // Module "a" carries its wheel on the -X side; both modules map with a half-turn about Z, which
  // puts module a on the front (+Z) corner at +X and module b on the front corner at -X.
  const R_WHEEL = basis([-1, 0, 0], [0, -1, 0], [0, 0, 1]);
  const wheelDefs = [
    { id: 'WL', s: 'a', servo: 9, sign: +1 }, // robot's left = +X
    { id: 'WR', s: 'b', servo: 10, sign: -1 },
  ];
  meta.wheels = {};
  for (const w of wheelDefs) {
    const an = cad.analytic['xle_wheel_mount_' + w.s];
    const tori = an.tori.filter((t) => Math.abs(t.r - 0.010) < 1e-4);
    const bend = tori.reduce((acc, t) => acc.add(V(...t.at)), V()).multiplyScalar(1 / tori.length);
    const bendWorld = V(w.sign * (CART.frameHalfX - CART.bendR), CART.tubeY, CART.frameHalfZ - CART.bendR);
    const home = mul(TV(bendWorld), R_WHEEL, TV(bend.clone().negate()));
    frame(w.id, 'cart', home, { kind: 'wheelModule', detachable: true, park: 'work' });
    stepPart(`${w.id}.mount`, 'xle_wheel_mount_' + w.s, 'pla', w.id);
    stepPart(`${w.id}.clip`, 'xle_clip_' + w.s, 'plaAlt', w.id, I4(), { optional: true }); // only used once there is a cart

    // The STEP file stores hub, cap and clip spread out along the axle. Seat them:
    //  * the servo sits against the pocket's back wall (the wall the two M2 bottom screws pass through)
    //  * the hub's shallow dia 19.4 recess sits on the drive horn, its dia 30.4 boss inside the bearing
    //  * the cap keeps its CAD distance from the hub (that gap is the wheel)
    //  * the clip drops onto the top face of the mount, over the cart tube
    const seat = findCyl(an, (c) => Math.abs(c.r - 0.0185) < 2e-4 && Math.abs(c.dir[0]) > 0.99)[0];
    const hubAn = cad.analytic['xle_hub_' + w.s];
    const recess = findCyl(hubAn, (c) => Math.abs(c.r - 0.0097) < 3e-4 && Math.abs(c.dir[0]) > 0.99)[0];
    const axisY = seat.foot[1];
    const axisZ = seat.foot[2];
    const out = w.s === 'a' ? -1 : 1; // direction from the servo toward the wheel along STEP X
    const pick = (span, towardWheel) => ((out < 0) === towardWheel ? Math.min(...span) : Math.max(...span));
    const hub = meshes.get('xle_hub_' + w.s);
    const cap = meshes.get('xle_cap_' + w.s);
    const backWall = findCyl(an, (c) => Math.abs(c.r - 0.0019) < 1.5e-4 && Math.abs(c.dir[0]) > 0.99)[0];
    const servoBottomX = pick(backWall.span, true);
    const hornFaceX = servoBottomX + out * (SERVO.driveFace - SERVO.bottomFace);
    const axial = hornFaceX - pick(recess.span, true); // shift that seats the hub on the horn
    // servo frame -> STEP: +Z_servo (drive horn) points out toward the wheel, +X_servo along STEP +Z
    const servoBasis = basis([0, 0, 1], out < 0 ? [0, 1, 0] : [0, -1, 0], [out, 0, 0]);
    const S = mul(T(hornFaceX, axisY, axisZ), servoBasis, T(-SERVO.axis.x, 0, -SERVO.driveFace));
    addServo(`${w.id}.s${w.servo}`, w.id, S, { horns: 'drive', num: w.servo, bus: 2 });
    const spinPivot = mul(T(hornFaceX, axisY, axisZ), servoBasis);
    frame(w.id + '.spin', w.id, spinPivot, { joint: 'z', q: 0 });
    const toSpin = inv(spinPivot);
    const hd = parts[`${w.id}.s${w.servo}.hd`];
    hd.frame = w.id + '.spin';
    hd.local = mul(toSpin, hd.local);
    const seated = mul(toSpin, T(axial, 0, 0));
    stepPart(`${w.id}.hub`, 'xle_hub_' + w.s, 'plaAlt', w.id + '.spin', seated);
    stepPart(`${w.id}.cap`, 'xle_cap_' + w.s, 'plaAlt', w.id + '.spin', seated);
    const hubOuter = (out < 0 ? hub.center.x - hub.half.x : hub.center.x + hub.half.x) + axial;
    const capInner = (out < 0 ? cap.center.x + cap.half.x : cap.center.x - cap.half.x) + axial;
    const wheelX = (hubOuter + capInner) / 2;
    // procedural wheel + bearing have their axle along local X
    modelPart(`${w.id}.wheel`, w.id + '.spin', 'wheel.walker', mul(toSpin, T(wheelX, axisY, axisZ)), { group: 'wheels' });
    const seatBack = pick(seat.span, false);
    modelPart(`${w.id}.bearing`, w.id, 'bearing', T(seatBack + out * BEARING.width / 2, axisY, axisZ), { group: 'wheels' });
    const mount = meshes.get('xle_wheel_mount_' + w.s);
    const clip = meshes.get('xle_clip_' + w.s);
    const clipDrop = (mount.center.y - mount.half.y) - (clip.center.y + clip.half.y); // STEP +Y is down
    parts[`${w.id}.clip`].local = mul(T(0, clipDrop, 0), parts[`${w.id}.clip`].local);

    // fastener anchors
    const capAn = cad.analytic['xle_cap_' + w.s];
    const capBores = findCyl(capAn, (c) => Math.abs(c.r - 0.0035) < 2e-4 && Math.abs(c.dir[0]) > 0.99);
    capBores.forEach((c, i) => anchor(`${w.id}:cap${i}`, w.id + '.spin',
      V(pick(c.span, false) + axial, c.foot[1], c.foot[2]).applyMatrix4(toSpin), V(-out, 0, 0).transformDirection(toSpin)));
    SERVO.hornRing.forEach(([x, y], i) => anchor(`${w.id}:hub${i}`, w.id + '.spin',
      V(x, y, SERVO.driveFace + 0.008).applyMatrix4(mul(toSpin, S)), V(0, 0, -1).transformDirection(mul(toSpin, S))));
    const clipAn = cad.analytic['xle_clip_' + w.s];
    findCyl(clipAn, (c) => c.r < 0.0025 && Math.abs(c.dir[1]) > 0.99).forEach((c, i) =>
      anchor(`${w.id}:clip${i}`, w.id, V(c.foot[0], clip.center.y - clip.half.y + clipDrop, c.foot[2]), V(0, 1, 0)));
    // castor-stem hole through the mount floor (dia 9), on the bend
    const stem = findCyl(an, (c) => Math.abs(c.r - 0.0045) < 2e-4 && Math.abs(c.dir[1]) > 0.99)[0];
    if (stem) anchor(`${w.id}:stem`, w.id, V(stem.foot[0], mount.center.y + mount.half.y, stem.foot[2]), V(0, -1, 0));
    meta.wheels[w.id] = { bend, axisY, axisZ, hornFaceX, wheelX, out, S, axial };
  }

  // ---------------------------------------------------------------- control boards on the arm bases
  // The SO-101 base carries a mounting plate at its rear; the bus-servo board screws onto it.
  const plateVis = urdf.links.base_link.visuals.find((v) => v.mesh === 'so101_board_plate');
  const plateNative = urdfOrigin(plateVis.xyz, plateVis.rpy);
  const plateMesh = meshes.get('so101_board_plate');
  for (const side of ['L', 'R']) {
    // the plate's rear face is its native z = min side; the board sits on it, components facing rearward
    const local = mul(plateNative, T(0, 0, plateMesh.center.z - plateMesh.half.z - 0.0005), basis([1, 0, 0], [0, 0, -1], [0, 1, 0]));
    modelPart(`${side}.board`, side, 'board.busServo', local, { group: 'electronics', kind: 'board', bus: side === 'L' ? 1 : 2 });
    [[-0.018, -0.014], [0.018, -0.014], [-0.018, 0.014], [0.018, 0.014]].forEach(([x, z], i) =>
      anchor(`${side}.board:screw${i}`, side, V(x, 0.0018, z).applyMatrix4(local), V(0, -1, 0).transformDirection(local)));
    // plate -> base: two screws through the plate's face
    [[-0.019, 0], [0.019, 0]].forEach(([x, y], i) =>
      anchor(`${side}.plate:screw${i}`, side, V(x, y, plateMesh.center.z + plateMesh.half.z).applyMatrix4(plateNative), V(0, 0, -1).transformDirection(plateNative)));
  }

  // USB connector on each camera module (back of the PCB)
  for (const id of ['L.cam', 'R.cam', 'H.cam']) {
    const c = parts[id];
    if (c) anchor(`${id}:usb`, c.frame, V(0.0065, 0.012, -0.0066).applyMatrix4(c.native), V(0, 0, 1).transformDirection(c.native));
  }

  // ---------------------------------------------------------------- computer and power shelves
  frame('E', 'cart', T(0, CART.trayFloorY[1], 0), { detachable: true, park: 'work' });
  modelPart('E.pi', 'E', 'pi.case', mul(T(-0.07, 0, 0.03), rotY(Math.PI / 2)), { group: 'electronics', supplied: true });
  modelPart('E.hub', 'E', 'usb.hub', mul(T(0.07, 0, 0.07), rotY(0)), { group: 'electronics', supplied: true });
  frame('P', 'cart', T(0, CART.trayFloorY[0], 0), { detachable: true, park: 'work' });
  modelPart('P.psu1', 'P', 'power.adapter12v', mul(T(-0.09, 0, 0.06), rotY(0)), { group: 'electronics' });
  modelPart('P.psu2', 'P', 'power.adapter12v', mul(T(-0.09, 0, -0.03), rotY(0)), { group: 'electronics' });

  // ---------------------------------------------------------------- top-assembly fastener anchors
  // Hole positions are read from the printed parts' CAD; all are vertical (STEP Z).
  const vertical = (name, rMin, rMax) => findCyl(cad.analytic[name], (c) => Math.abs(c.dir[2]) > 0.99 && c.r >= rMin && c.r <= rMax);
  const uniqueXY = (list) => { const out = []; for (const c of list) if (!out.some((h) => Math.hypot(h.foot[0] - c.foot[0], h.foot[1] - c.foot[1]) < 0.002)) out.push(c); return out; };
  const centre = meshes.get('xle_center_base');
  // centre shell onto the two arm bases (holes in its two flanges)
  uniqueXY(vertical('xle_center_base', 0.0014, 0.0022)).forEach((c, i) =>
    anchor(`top:centre${i}`, 'top', V(c.foot[0], c.foot[1], Math.max(...c.span)), V(0, 0, -1)));
  // neck foot onto the centre shell
  uniqueXY(vertical('xle_neck', 0.0014, 0.0022)).filter((c) => Math.min(...c.span) < neck.center.z - neck.half.z + 0.02).forEach((c, i) =>
    anchor(`top:neck${i}`, 'top', V(c.foot[0], c.foot[1], Math.min(...c.span) + 0.006), V(0, 0, -1)));
  // the two arm bases to each other (tabs at the joint), from above and from below
  const joinY = (baseA.center.y - baseA.half.y + baseB.center.y + baseB.half.y) / 2;
  const nearJoint = (c) => Math.abs(c.foot[1] - joinY) < 0.03;
  uniqueXY(vertical('xle_armbase_a', 0.0014, 0.0022).filter(nearJoint)).forEach((c, i) =>
    anchor(`top:joinA${i}`, 'top', V(c.foot[0], c.foot[1], Math.max(...c.span)), V(0, 0, -1)));
  uniqueXY(vertical('xle_armbase_b', 0.0014, 0.0022).filter(nearJoint)).forEach((c, i) =>
    anchor(`top:joinB${i}`, 'top', V(c.foot[0], c.foot[1], Math.min(...c.span)), V(0, 0, 1)));
  // turntable centre screw and the arm base bolted to its turntable
  for (const side of ['L', 'R']) {
    anchor(`table${side}:centre`, 'table' + side, V(0, 0, 0.002), V(0, 0, -1));
    [[0.03, 0.028], [0.03, -0.028], [-0.035, 0.028], [-0.035, -0.028]].forEach(([x, y], i) =>
      anchor(`${side}:foot${i}`, 'table' + side, V(x, y, 0.004), V(0, 0, -1)));
  }
  meta.topAnchors = Object.keys(anchors).filter((k) => k.startsWith('top:'));
  void centre;

  return { frames, parts, anchors, meta, SERVO };
}

// World-space helpers used by the rig -------------------------------------------------------
export function frameChain(frames, id) {
  const chain = [];
  for (let f = frames[id]; f; f = f.parent ? frames[f.parent] : null) chain.unshift(f);
  return chain;
}

export { V, T, mul, inv, rotX, rotY, rotZ, basis, urdfOrigin };
