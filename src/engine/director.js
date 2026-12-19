// One set of staging and framing rules for the workbench, stills and films.
// The timeline still describes the entire build. A shot hides the storage area,
// keeps a parked assembly on screen until the cut, and starts an installation
// at the approach offset so the viewer can follow it all the way to its seat.
import * as THREE from '../../vendor/three/three.module.min.js';
import { clamp01, smooth } from './rig.js';
import { focusIds } from './timeline.js';
import { VIEWS } from './viewer.js';
import { computeLayout } from './layout.js';
import { layoutGroups } from '../../tutorial/kit.js';
import { stepHardware } from '../../tutorial/summary.js';
import { SCREWS } from '../models/dims.js';
import { LIFT } from '../models/supports.js';

const V = (...args) => new THREE.Vector3(...args);
const WORLD_UP = V(0, 1, 0);
const sheets = new Set(['p.tools', 'p.rating', 'p.isolate', 'p.label', 'p.ids', 'p.bus', 'c.fit']);

export function arrange({ rig, robot, tl, variant }) {
  const totals = {};
  for (const st of tl.steps) for (const [k, n] of stepHardware(st, variant)) totals[k] = (totals[k] || 0) + n;
  const kinds = Object.keys(totals).filter((k) => SCREWS[k]);
  const groups = layoutGroups(robot, variant, tl.prebuilt.parts);
  const fasteners = groups.find((g) => g.id === 'fasteners');
  if (fasteners) fasteners.extras = kinds.map((k) => ({ id: 'screws:' + k, w: 0.115, d: Math.max(0.03, SCREWS[k][1] + 0.022) }));
  for (const g of groups) g.parts = g.parts.filter((id) => tl.helpers.partActive.has(id));
  // Leave the back row for the tools, optional cart and computer the builder supplies.
  const layout = computeLayout({ rig, groups, maxWidth: variant === 'cart' ? 3 : 2.3, frontZ: -0.5 });
  rig.slots = layout.slots;
  return { layout, totals, kinds };
}

// Samples of each size on the parts mat. Counts come from the selected build.
export function layoutFasteners({ rig, layout, totals, kinds, materials }) {
  const meshes = [];
  const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  for (const k of kinds) {
    const cell = layout.extras.get('screws:' + k);
    if (!cell) continue;
    const n = Math.min(7, totals[k]);
    const mesh = new THREE.InstancedMesh(rig.screwGeometry(k), materials.get(k.startsWith('M2') || k === 'M3 nut' ? 'steel' : 'steelDark'), n);
    const m = new THREE.Matrix4();
    const headR = SCREWS[k][2] / 2;
    for (let i = 0; i < n; i++) {
      m.compose(V(cell.x + (i - (n - 1) / 2) * 0.014, headR + 0.0004, cell.z + SCREWS[k][1] / 2), lying, V(1, 1, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

function assembly(frame, S, robot) {
  let f = robot.frames[frame];
  while (f && f.parent && (!f.detachable || (S.get(`f.${f.id}.att`) ?? 1) >= 0.5)) f = robot.frames[f.parent];
  return f?.id;
}

function subject(st) {
  if (st.chapter === 'armL') return 'L';
  if (st.chapter === 'armR') return 'R';
  if (st.chapter === 'arms' && /[LR]$/.test(st.id)) return st.id.slice(-1);
  if (st.chapter === 'head') return 'head';
  if (st.chapter === 'top') return 'top';
  if (st.chapter === 'wheels') return st.id.startsWith('w.right') ? 'WR' : 'WL';
  if (st.chapter === 'cart' || st.chapter === 'mount') return 'cart';
  return null;
}

export function shotState({ rig, robot, tl, cables, variant }, i, u) {
  const st = tl.steps[i];
  const S = tl.stateAt(i, u);
  const now = u * st.duration;
  // In a retrofit the wrist end stays plugged in while motor 6 comes out.
  if (/^a\.(release|nuts)/.test(st.id)) S.set('x.unplugGripper', true);
  const testing = st.chapter === 'finish' && st.id !== 'f.cart';
  if (testing || (variant === 'kit' && (st.chapter === 'bench' || st.chapter === 'wiring' || ['o.intro', 'o.doneKit', 'o.explode'].includes(st.id)))) {
    S.set('x.supports', variant);
    for (const name of variant === 'cart' ? ['cart'] : ['WL', 'WR']) {
      const key = 'f.' + name + '.free';
      const free = S.get(key);
      if (free) S.set(key, { p: free.p.clone().addScaledVector(WORLD_UP, LIFT), q: free.q });
    }
  }
  if (st.overview) S.set('x.ghost', 0);
  if (st.focus === 'layout') return S;
  const sheet = sheets.has(st.id);
  if (sheet) {
    const ids = new Set(tl.helpers.expand(st.focus));
    // The motor cards in this chapter show only the units being set up.
    // The bus diagram represents IDs, including motors already in the arms.
    // Actual programming still uses only the four loose units in that build.
    for (const id of tl.helpers.partActive) if (!ids.has(id)) S.set(`p.${id}.vis`, 0);
    for (const set of rig.screwSets.keys()) S.set(`s.${set}.vis`, 0);
    for (const id of cables.items.keys()) S.set(`c.${id}.draw`, 0);
    if (st.id === 'c.fit') {
      const pose = (x, y, z) => new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(x, y, z);
      // Align the two mating faces in one plane. Comparing the loose pieces
      // at different heights would reverse their apparent pitch in perspective.
      const half = (id) => rig.assets.meshes.get(robot.parts[id].mesh).half.y;
      S.set('p.WL.mount.display', pose(0.025, 0.065 - half('WL.mount'), 0));
      S.set('p.WL.clip.display', pose(-0.077, 0.065 - half('WL.clip'), 0.029745));
    } else if (st.id === 'p.isolate') {
      S.set('x.isolate', 1);
      S.set('p.L.board.display', new THREE.Matrix4().makeTranslation(-0.048, 0.006, -0.012));
      S.set('p.H.s7.display', new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0.045, 0.0124, -0.014));
      const trace = clamp01((u - .22) / .46);
      S.set('c.H.c7.draw', smooth(trace));
      S.set('c.H.c7.hl', smooth(clamp01((.77 - u) * 10)));
    } else if (['p.label', 'p.ids', 'p.bus'].includes(st.id)) {
      const loose = tl.prebuilt.parts.size > 0 && st.id !== 'p.bus';
      for (const id of ids) {
        const { servoNum: n, bus } = robot.parts[id];
        if (st.id === 'p.bus') S.set('p.' + id + '.tag', 1);
        const order = n > 6 ? (n - 1) % 2 + (loose ? 0 : 6) : n - 1;
        const x = (bus === 1 ? -1 : 1) * 0.071 + (order % 2 - 0.5) * 0.054;
        const z = (Math.floor(order / 2) - (loose ? 0 : 1.5)) * 0.053;
        S.set(`p.${id}.display`, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, 0.0124, z));
      }
    }
    return S;
  }
  if (!st.overview) {
    // As the tool changes, let the previous part return to its real finish.
    // This keeps a new screw visible against the part it is fixing.
    const tools = st.timed.filter(({ act, setId, start }) => start <= now + 1e-7 &&
      (setId || ['place', 'attach', 'seat', 'lift', 'cable'].includes(act.do)));
    if (tools.length > 1) {
      const current = tools.at(-1);
      const previous = 1 - smooth(clamp01((now - current.start) / 0.12));
      const keys = ({ act, setId }) => new Set(setId ? ['screws:' + setId]
        : act.do === 'cable' ? ['cable:' + act.id]
        : act.do === 'attach' ? tl.helpers.ownParts(act.frame)
        : [].concat(act.parts || [], act.with || []));
      const active = keys(current), fading = keys(tools.at(-2));
      for (const id of st.touched) {
        if (active.has(id)) continue;
        const key = (id.startsWith('screws:') ? 's.' + id.slice(7) : id.startsWith('cable:') ? 'c.' + id.slice(6) : 'p.' + id) + '.hl';
        S.set(key, fading.has(id) ? (S.get(key) || 0) * previous : 0);
      }
    }
    // Bring a part in on its own axis. An assembly entering from another
    // station begins above the mounting face, never behind the camera.
    for (const { act, start, end } of st.timed) {
      const t = clamp01((now - start) / Math.max(0.001, end - start));
      const travel = smooth(clamp01((t - 0.10) / 0.84));
      if (act.do === 'place' && now + 1e-7 >= start) {
        const ids = tl.helpers.expand(act.parts);
        ids.forEach((id, index) => {
          const p = 'p.' + id;
          const tw = st.tweens.find((x) => x.key === p + '.stage');
          if (!tw || now + 1e-7 < tw.a * st.duration) return;
          S.set(p + '.stage', 1);
          const raw = clamp01(t * (1 + (ids.length - 1) * 0.3) - 0.3 * index);
          const off = S.get(p + '.off');
          if (act.overRim) {
            // Carry the electronics over the back edge of the shelf at a
            // constant height, then lower. A diagonal path cuts the metal.
            const d = off.clone();
            d.z *= 1 - smooth(clamp01((raw - .04) / .52));
            d.y *= 1 - smooth(clamp01((raw - .56) / .40));
            S.set(p + '.off', d);
            S.set(p + '.seat', raw >= .96 ? 1 : 0);
          } else if (act.hover) {
            if (off && raw < 1) S.set(p + '.off', off.clone().multiplyScalar(1 + 0.23 * (1 - smooth(raw))));
          } else if (off) {
            S.set(p + '.seat', clamp01((raw - 0.12) / 0.82));
          }
        });
      }
      if (act.do === 'attach' && (act.from || act.fromLocal)) {
        if (now + 1e-7 >= start) S.set(`f.${act.frame}.att`, 0.5 + 0.5 * t);
      }
      if (act.do === 'bench') {
        const first = st.timed[0].act.do;
        // Store off camera after inspection. For a turn or lift of the
        // cart itself we want the real rotation in the shot.
        if (act.frame !== 'cart' && first !== 'bench' && st.chapter !== 'bench') {
          S.set(`f.${act.frame}.free`, tl.snapshots[i].get(`f.${act.frame}.free`));
        } else if (st.id === 'a.check') {
          S.set(`f.${act.frame}.free`, tl.endState(i).get(`f.${act.frame}.free`));
        }
      }
      if (act.do === 'seat' && now >= start && now < end) {
        for (const id of tl.helpers.expand(act.parts)) S.set(`p.${id}.seat`, travel);
      }
    }
  }
  const root = subject(st);
  const discs = st.id === 't.tables';
  const openClip = st.id.startsWith('c.wheel') && st.timed.some(({ act, start, end }) =>
    act.kind === 'clipNut' && now >= start - 1e-6 && now <= end + 1e-6);
  if (openClip) S.set('x.cutaway', 'Lower tray hidden');
  const belongs = (frame) => !root || assembly(frame, S, robot) === root;
  for (const id of tl.helpers.partActive) {
    const part = robot.parts[id];
    if (part.loose || (S.get(`p.${id}.stage`) ?? 1) < 0.99999 || !belongs(part.frame) ||
        (discs && !id.startsWith('T.table')) || (openClip && ['C.tray0', 'C.clamp0', 'C.clamp1'].includes(id))) S.set(`p.${id}.vis`, 0);
  }
  for (const set of rig.screwSets.values()) {
    if (!belongs(robot.anchors[set.anchors[0]].frame) || S.get('x.explode') > 0.075 ||
        (discs && !set.id.startsWith('t.tables#'))) S.set(`s.${set.id}.vis`, 0);
  }
  for (const { def } of cables.items.values()) {
    if (discs || def.pts.some((wp) => wp.a ? !belongs(robot.anchors[wp.a].frame) : wp.part && !belongs(robot.parts[wp.part].frame))) {
      S.set(`c.${def.id}.draw`, 0);
    }
  }
  return S;
}

function corners(box, matrix, out) {
  if (!box || box.isEmpty()) return;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    out.push(V(x, y, z).applyMatrix4(matrix));
  }
}

// Fit projected corners of individual objects, not the largely empty box
// enclosing the entire robot. Works for portrait viewports and for macro shots.
export function fitCamera(points, dir, { aspect, frame = [1, 1], fov = 26, pad = 1.13, minimum = 0.052 }) {
  if (!points.length) throw new Error('No subject for this camera');
  const back = V(...(Array.isArray(dir) ? dir : VIEWS[dir] || VIEWS.frontRight)).normalize();
  const right = V().crossVectors(WORLD_UP, back);
  if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
  right.normalize();
  const up = V().crossVectors(back, right);
  const tan = Math.tan(fov * Math.PI / 360);
  const h = tan * frame[0] * aspect / pad;
  const v = tan * frame[1] / pad;
  let l = -Infinity, r = -Infinity, b = -Infinity, t = -Infinity, near = -Infinity, far = Infinity;
  for (const p of points) {
    const x = p.dot(right), y = p.dot(up), z = p.dot(back);
    near = Math.max(near, z);
    far = Math.min(far, z);
    l = Math.max(l, -x + z * h);
    r = Math.max(r, x + z * h);
    t = Math.max(t, y + z * v);
    b = Math.max(b, -y + z * v);
  }
  const centre = (far + near) / 2;
  const target = right.multiplyScalar((r - l) / 2).addScaledVector(up, (t - b) / 2).addScaledVector(back, centre);
  const distance = Math.max((l + r) / (2 * h), (b + t) / (2 * v), near + 0.022, centre + minimum / (2 * Math.min(h, v))) - centre;
  return { target, position: target.clone().addScaledVector(back, distance), fov };
}

export function posePoints(ctx, i, { still = false, detail = null, range = null } = {}) {
  const { rig, tl, robot, cables, layout } = ctx;
  const st = tl.steps[i];
  const points = [];
  const includeWire = st.touched.some((id) => id.startsWith('cable:'));
  const samples = new Set(range || (still || sheets.has(st.id) || st.focus === 'layout' ? [st.stillU] : [0, st.stillU, 1]));
  if (!still && st.focus !== 'layout') {
    for (const { act, start, end } of st.timed) {
      if (['place', 'attach', 'seat', 'screws', 'lift', 'refitScrews', 'removeScrews'].includes(act.do)) {
        samples.add((start + (end - start) * 0.12) / st.duration);
        if (Array.isArray(act.parts) && act.parts.length > 1) samples.add((start + (end - start) * 0.42) / st.duration);
      }
      if (act.do === 'bench' && act.frame === 'cart') {
        for (const k of [0.2, 0.35, 0.5, 0.65, 0.8]) samples.add((start + (end - start) * k) / st.duration);
      }
      if (act.do === 'joint' || act.do === 'cable') samples.add(end / st.duration);
    }
    if (st.widget === 'explode') samples.add(1);
  }
  if (st.focus === 'layout' && !detail) corners(layout.bounds, new THREE.Matrix4(), points);
  const fixed = detail || (Array.isArray(st.focus) ? tl.helpers.expand(st.focus) : null);
  for (const u of samples) {
    if (range && (u < range[0] || u > range[1])) continue;
    const S = shotState(ctx, i, u);
    rig.evaluate(S);
    const ids = fixed || (st.focus === 'layout' ? [...tl.helpers.partActive] : focusIds(st, S, robot, tl.helpers));
    for (const id of ids) {
      const item = rig.items.get(id);
      if (!item?.object.visible) continue;
      const box = item.object.userData.localBox || item.object.geometry.boundingBox;
      corners(box, item.object.matrix, points);
    }
    if (detail) continue;
    for (const key of st.touched) {
      if (!key.startsWith('screws:')) continue;
      const set = rig.screwSets.get(key.slice(7));
      if (!set || !S.get(`s.${set.id}.vis`)) continue;
      const mesh = rig.screwMeshes.get(set.kind);
      const m = new THREE.Matrix4();
      for (let j = 0; j < set.anchors.length; j++) {
        mesh.getMatrixAt(set.base + j, m);
        corners(mesh.geometry.boundingBox, m, points);
      }
    }
    if (includeWire) {
      cables.evaluate(S);
      for (const item of cables.items.values()) {
        if (item.mesh.visible && st.touched.includes('cable:' + item.def.id)) points.push(...item.mesh.geometry.parameters.path.getPoints(32));
      }
    }
    if (st.id === 'p.isolate') points.push(V(0, 0, 0.043));
  }
  if (!points.length) throw new Error('Empty shot for ' + st.id);
  return points;
}

export function shotCamera(ctx, i, opt) {
  const st = ctx.tl.steps[i];
  const pad = opt.pad ?? (st.focus === 'layout' ? 1.06 : st.pad || (st.focus === 'robot' ? 1.08 : 1.14));
  return fitCamera(opt.points || posePoints(ctx, i, opt), opt.view || st.view || 'frontRight', { ...opt, pad });
}

// The arm assembly illustrations leave the free cables out for visibility.
// Lift one example motor onto the mat to show what to connect in advance.
export function leadStudy({ tl, rig, cables }, side, { aspect, frame, view }) {
  const id = side + '.s1', lead = side + '.c1';
  const S = new Map(tl.initialState);
  for (const part of tl.helpers.partActive) S.set('p.' + part + '.vis', part === id ? 1 : 0);
  for (const set of rig.screwSets.keys()) S.set('s.' + set + '.vis', 0);
  for (const c of cables.items.keys()) S.set('c.' + c + '.draw', c === lead ? 1 : 0);
  S.set('x.singleLead', lead);
  S.set('p.' + id + '.display', new THREE.Matrix4().makeRotationY(Math.PI).setPosition(.021, .0124, -.013));
  S.set('p.' + id + '.tag', 1);
  S.set('p.' + id + '.stage', 1);
  rig.evaluate(S);
  cables.evaluate(S);
  const points = cables.items.get(lead).mesh.geometry.parameters.path.getPoints(32);
  points.push(V(-.050, 0, -.022), V(-.050, .010, -.010));
  corners(rig.boxOf([id]), new THREE.Matrix4(), points);
  const camera = fitCamera(points, view || [.3, 1, .84], { aspect, frame, pad: 1.17 });
  return { S, camera };
}

// Keep the head and both claws inside the opening shot through the full arc.
// The camera backs away as the arm lowers. Interpolate focus and distance
// independently to keep the camera on the outside of the arc.
export function greetingPoints(ctx, i = 0) {
  const close = posePoints(ctx, i, {
    detail: ['L.gripper', 'L.jaw', 'L.cam', 'L.wrist', 'R.gripper', 'R.cam',
      'R.jaw', 'H.cam', 'H.bracket', 'L.s2', 'R.s2', 'T.center', 'L.s5', 'R.s5'],
  });
  const wide = posePoints(ctx, i, { still: true });
  return { close, wide };
}

export function greetingCamera(ctx, u, { points, aspect, frame = [.94, .92], fov = 26 }) {
  const { close, wide } = points || greetingPoints(ctx);
  const k = smooth(clamp01((u - .46) / .493));
  const wideView = ctx.variant === 'kit' ? [.72, .47, 1] : [.60, .49, 1];
  const a = fitCamera(close, [.025, .091, 1], { aspect, fov, frame, pad: 1.048 });
  const b = fitCamera(wide, wideView, { aspect, fov, frame, pad: 1.045 });
  const start = a.position.clone().sub(a.target);
  const end = b.position.clone().sub(b.target);
  const distance = start.length() * (1-k) + end.length() * k;
  const target = a.target.lerp(b.target, k);
  const position = start.normalize().lerp(end.normalize(), k).normalize().multiplyScalar(distance).add(target);
  return { target, position, fov };
}
