// Compiles the authored steps (tutorial/steps.js) into tweens over a flat channel state and
// answers "what does the scene look like at step i, progress u?" for any (i, u). There is no
// hidden simulation state: stateAt() starts from a snapshot taken at the step boundary and
// applies that step's tweens, so scrubbing backwards, jumping chapters and rendering
// a video frame by frame all go through the same pure function.
import * as THREE from '../../vendor/three/three.module.min.js';
import { smooth, clamp01 } from './rig.js';

// Default action lengths in seconds. A step's duration is the sum of its sequential actions.
export const DUR = {
  place: 1.7, seat: 1.2, unplace: 1.5, screws: 1.5, attach: 2.0, detach: 1.8, bench: 1.4, joint: 1.1,
  show: 0.5, hide: 0.5, wait: 0.7, explode: 2.2, finale: 7.0, reset: 3.2, tag: 0.9, cable: 1.6, spin: 1.6,
};
const HOLD = 0.55; // quiet time at the end of every step

const EASE = {
  linear: (t) => t,
  sine: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  smooth,
  out: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

const asArray = (x) => (Array.isArray(x) ? x : [x]);
const D2R = Math.PI / 180;

function lerpValue(a, b, t) {
  if (typeof b === 'number') return (a ?? 0) + (b - (a ?? 0)) * t;
  if (b && b.isVector3) return (a || new THREE.Vector3()).clone().lerp(b, t);
  if (b && b.p) {
    const from = a || b;
    return { p: from.p.clone().lerp(b.p, t), q: from.q.clone().slerp(b.q, t) };
  }
  return t >= 1 ? b : a;
}

export class Timeline {
  constructor() {
    this.steps = [];
    this.chapters = [];
    this.snapshots = [];
    this.total = 0;
    this.warnings = [];
    this.finalState = null;
    this.initialState = null;
  }

  stateAt(i, u) {
    const step = this.steps[i];
    const S = new Map(this.snapshots[i]);
    if (!step) return S;
    for (const tw of step.tweens) {
      if (u < tw.a) continue;
      const span = tw.b - tw.a;
      const t = span <= 1e-9 ? 1 : clamp01((u - tw.a) / span);
      S.set(tw.key, lerpValue(tw.from, tw.to, (EASE[tw.ease] || EASE.smooth)(t)));
    }
    return S;
  }

  endState(i) { return this.stateAt(i, 1); }

  // global time (seconds) <-> (step, u)
  locate(time) {
    const t = Math.max(0, Math.min(this.total, time));
    let lo = 0;
    let hi = this.steps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.steps[mid].t0 <= t) lo = mid; else hi = mid - 1;
    }
    const s = this.steps[lo];
    return { index: lo, u: s.duration > 0 ? clamp01((t - s.t0) / s.duration) : 1 };
  }

  timeOf(i, u = 0) { const s = this.steps[i]; return s.t0 + s.duration * u; }
}

// Which parts the camera should frame for a step, given the state S at the moment of interest.
// `focus: 'robot'` is everything fitted so far; a list names parts (those already fitted, or
// all of them if none is: a step may point at parts still lying in the layout); with no
// focus it is what the step touches. Returns [] only when there is nothing to look at.
export function focusIds(step, S, robot, helpers) {
  const { expand, partActive } = helpers;
  const fitted = (id) => (S.get(`p.${id}.stage`) ?? 1) >= 1;
  const robotParts = () => Object.keys(robot.parts).filter((id) => partActive.has(id) && !robot.parts[id].loose && fitted(id) && (S.get(`p.${id}.vis`) ?? 1) > 0);
  if (step.focus === 'robot') return robotParts();
  if (Array.isArray(step.focus)) {
    const listed = expand(step.focus).filter((id) => partActive.has(id));
    const present = listed.filter((id) => fitted(id) || step.touched.includes(id));
    return present.length ? present : listed;
  }
  const ids = step.touched.filter((id) => !id.includes(':'));
  return ids.length ? ids : robotParts();
}

// ---------------------------------------------------------------------------------- compile
// `have` names what the builder's kit came with already assembled (for example ['arms']). A
// chapter marked `prebuilt: 'arms'` is then not shown: its steps are applied silently before
// the build starts, so the build begins with that sub-assembly finished and waiting. A step
// in such a chapter marked `prebuilt: false` is not part of what comes assembled and is left
// out of that silent run. Chapters, steps and actions can also be limited with
// `ifPrebuilt: 'arms'` and `unlessPrebuilt: 'arms'`.
export function compileTimeline({ chapters, variant, have = [], rig, spots = {}, dims }) {
  const robot = rig.robot;
  const tl = new Timeline();
  const haveSet = new Set(have);
  const inVariant = (x) => (!x.variants || x.variants.includes(variant)) && (!x.ifPrebuilt || haveSet.has(x.ifPrebuilt)) && (!x.unlessPrebuilt || !haveSet.has(x.unlessPrebuilt));

  // Baseline: everything seated, so "upright" for any sub-assembly is its final orientation.
  rig.evaluate(new Map());
  const asmWorld = new Map();
  for (const id of rig.frameOrder) asmWorld.set(id, rig.frameWorld.get(id).clone());

  // frame -> descendant frames / parts
  const childFrames = new Map();
  for (const f of Object.values(robot.frames)) {
    if (!f.parent) continue;
    if (!childFrames.has(f.parent)) childFrames.set(f.parent, []);
    childFrames.get(f.parent).push(f.id);
  }
  const descendants = (id, stopAt = () => false) => {
    const out = [id];
    for (const c of childFrames.get(id) || []) if (!stopAt(c)) out.push(...descendants(c, stopAt));
    return out;
  };
  const partsByFrame = new Map();
  for (const p of Object.values(robot.parts)) {
    if (!partsByFrame.has(p.frame)) partsByFrame.set(p.frame, []);
    partsByFrame.get(p.frame).push(p.id);
  }
  const detachable = new Set(Object.values(robot.frames).filter((f) => f.detachable).map((f) => f.id));
  // parts carried by a frame, not crossing into other detachable sub-assemblies
  const ownParts = (frameId) => descendants(frameId, (c) => detachable.has(c)).flatMap((f) => partsByFrame.get(f) || []);
  const allParts = (frameId) => descendants(frameId).flatMap((f) => partsByFrame.get(f) || []);

  // Footprint of a sub-assembly in its upright orientation, relative to the frame origin.
  const footCache = new Map();
  const corners = (box) => {
    const out = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.push(new THREE.Vector3(x, y, z));
    return out;
  };
  const uprightCorners = (frameId) => {
    if (footCache.has(frameId)) return footCache.get(frameId);
    rig.evaluate(new Map());
    const ids = ownParts(frameId).filter((id) => partActive.has(id));
    const box = rig.boxOf(ids.length ? ids : ownParts(frameId));
    const o = new THREE.Vector3().setFromMatrixPosition(asmWorld.get(frameId));
    const pts = box.isEmpty() ? [new THREE.Vector3()] : corners(box).map((c) => c.sub(o));
    footCache.set(frameId, pts);
    return pts;
  };
  const uprightQuat = (frameId) => new THREE.Quaternion().setFromRotationMatrix(asmWorld.get(frameId));

  // { x, z, y, rot:[rx,ry,rz] deg } -> world pose that rests the sub-assembly on the bench there
  const benchPose = (frameId, spot) => {
    let s = typeof spot === 'string' ? spots[spot] : spot;
    if (!s) { tl.warnings.push(`unknown bench spot "${spot}" for ${frameId}`); s = spots.work || { x: 0, z: 0 }; }
    const rot = s.rot || [0, 0, 0];
    const qr = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R, 'YXZ'));
    const pts = uprightCorners(frameId).map((c) => c.clone().applyQuaternion(qr));
    const box = new THREE.Box3().setFromPoints(pts);
    const p = new THREE.Vector3(s.x - (box.min.x + box.max.x) / 2, (s.y || 0) - box.min.y, s.z - (box.min.z + box.max.z) / 2);
    return { p, q: qr.multiply(uprightQuat(frameId)) };
  };

  // ------------------------------------------------------------------ which parts take part
  const steps = [];
  const pre = [];      // steps of chapters that came assembled
  const preSpots = []; // [frame, spot] pairs: where each such sub-assembly waits
  for (const ch of chapters) {
    if (!inVariant(ch)) continue;
    if (ch.prebuilt && haveSet.has(ch.prebuilt)) {
      // came assembled: remember the steps that built it, and where it waits at the start
      pre.push(...(ch.steps || []).filter((st) => inVariant(st) && st.prebuilt !== false).map((st) => ({ ...st, chapter: ch.id })));
      if (ch.prebuiltAt) preSpots.push(ch.prebuiltAt);
      continue;
    }
    const kept = (ch.steps || []).filter(inVariant);
    if (!kept.length) continue;
    tl.chapters.push({ id: ch.id, title: ch.title, summary: ch.summary, optional: ch.optional, prebuilt: ch.prebuilt, overview: !!ch.overview, first: steps.length, count: kept.length });
    kept.forEach((st, k) => steps.push({ ...st, chapter: ch.id, chapterIndex: tl.chapters.length - 1, indexInChapter: k, overview: !!ch.overview }));
  }
  const expand = (sel) => {
    // 'L.s1' exact, 'L.*' prefix, or a function
    const out = [];
    for (const s of asArray(sel)) {
      if (typeof s !== 'string') continue;
      if (s.endsWith('*')) { const pre = s.slice(0, -1); for (const id of Object.keys(robot.parts)) if (id.startsWith(pre)) out.push(id); }
      else if (robot.parts[s]) out.push(s);
      else tl.warnings.push(`unknown part "${s}"`);
    }
    return out;
  };
  const partActive = new Set();
  for (const p of Object.values(robot.parts)) if (!p.variants || p.variants.includes(variant)) partActive.add(p.id);

  // ------------------------------------------------------------------------- initial state
  const S0 = new Map();
  S0.set('x.explode', 0);
  for (const p of Object.values(robot.parts)) {
    if (!partActive.has(p.id)) { S0.set(`p.${p.id}.vis`, 0); continue; }
    S0.set(`p.${p.id}.vis`, 1);
    S0.set(`p.${p.id}.stage`, 0);
    S0.set(`p.${p.id}.seat`, 0);
    if (p.kind === 'servo') S0.set(`p.${p.id}.tag`, 0);
  }
  for (const id of detachable) {
    const f = robot.frames[id];
    S0.set(`f.${id}.att`, 0);
    S0.set(`f.${id}.free`, benchPose(id, f.park || 'work'));
  }
  for (const f of Object.values(robot.frames)) if (f.joint) S0.set(`f.${f.id}.q`, 0);
  let origin = S0; // where the build starts: S0, or S0 plus whatever came assembled

  // --------------------------------------------------------------------------- step compile
  const placedAt = new Map(); // part id -> order index of first placement
  let placeCounter = 0;
  let screwCounter = 0;

  const compileStep = (st, R, pass) => {
    const tweens = [];
    const touched = new Set();
    const touchedFrames = new Set();
    const placed = [];   // parts that leave the layout for the first time in this step
    const attached = []; // finished sub-assemblies this step brings in
    const tween = (key, to, a, b, ease = 'smooth') => {
      tweens.push({ key, from: R.get(key), to, a, b, ease });
      R.set(key, to);
    };
    const set = (key, to, a) => tween(key, to, a, a);

    // lay actions out on the step's clock
    const acts = (st.actions || []).filter(inVariant);
    let cursor = 0;
    let prevStart = 0;
    const timed = acts.map((act) => {
      const d = act.dur ?? DUR[act.do] ?? 1;
      const start = act.par ? prevStart : cursor;
      const end = start + d;
      prevStart = start;
      cursor = Math.max(cursor, end);
      return { act, start, end };
    });
    const duration = Math.max(st.minDuration || 0, cursor) + (st.hold ?? HOLD);
    const norm = (t) => (duration > 0 ? t / duration : 1);
    const fadeOutA = norm(Math.max(cursor, 0.001));

    const worldToFrame = (frameId, v) => {
      // a world-space offset at the current pose of the frame's parent chain -> frame coordinates
      rig.evaluate(R);
      const q = new THREE.Quaternion().setFromRotationMatrix(rig.frameWorld.get(frameId));
      return v.clone().applyQuaternion(q.invert());
    };
    const offsetFor = (frameId, act, part) => {
      if (act.fromLocal) return new THREE.Vector3(...act.fromLocal);
      if (act.radial && part) {
        // straight out from the frame's own vertical axis, horizontally (frame coordinates)
        const v = new THREE.Vector3().setFromMatrixPosition(part.local);
        const up = act.radialUp || [0, 1, 0];
        const u = new THREE.Vector3(...up);
        v.addScaledVector(u, -v.dot(u));
        if (act.radialAxis === 'x') { v.y = 0; v.z = 0; }
        return v.lengthSq() < 1e-10 ? null : v.normalize().multiplyScalar(act.radial);
      }
      if (act.fromAnchor) {
        const an = robot.anchors[act.fromAnchor];
        if (!an) { tl.warnings.push(`step ${st.id}: unknown anchor ${act.fromAnchor}`); return null; }
        const v = an.dir.clone().multiplyScalar(-(act.d ?? 0.05));
        if (an.frame === frameId) return v;
        // express the anchor direction in the target frame
        rig.evaluate(R);
        const qa = new THREE.Quaternion().setFromRotationMatrix(rig.frameWorld.get(an.frame));
        const qf = new THREE.Quaternion().setFromRotationMatrix(rig.frameWorld.get(frameId));
        return v.applyQuaternion(qa).applyQuaternion(qf.invert());
      }
      if (act.from) return worldToFrame(frameId, new THREE.Vector3(...act.from));
      return null;
    };

    for (const timing of timed) {
      const { act, start, end } = timing;
      const a = norm(start);
      const b = norm(end);
      switch (act.do) {
        case 'place': {
          const ids = expand(act.parts).filter((id) => partActive.has(id));
          const n = ids.length;
          const w = (b - a) / (1 + 0.3 * Math.max(0, n - 1));
          ids.forEach((id, i) => {
            const part = robot.parts[id];
            const ai = a + 0.3 * w * i;
            const bi = ai + w;
            const off = offsetFor(part.frame, act, part);
            if (off) set(`p.${id}.off`, off, ai);
            if (act.spin) set(`p.${id}.spin`, act.spin, ai);
            if (act.ride) set(`p.${id}.ride`, act.ride, ai);
            if ((R.get(`p.${id}.vis`) ?? 1) < 1) tween(`p.${id}.vis`, 1, ai, ai + w * 0.15);
            tween(`p.${id}.hl`, 1, ai, ai + w * 0.12);
            if (off && act.hover) {
              // fly to the approach position and wait there; a later "seat" action pushes it home
              tween(`p.${id}.stage`, 1, ai, bi, 'inOut');
            } else if (off) {
              tween(`p.${id}.stage`, 1, ai, ai + w * 0.52, 'inOut');
              tween(`p.${id}.seat`, 1, ai + w * 0.5, bi, 'inOut');
            } else {
              set(`p.${id}.seat`, 1, ai);
              tween(`p.${id}.stage`, 1, ai, bi, 'inOut');
            }
            touched.add(id);
            if (!placedAt.has(id)) { placedAt.set(id, placeCounter++); placed.push(id); }
          });
          break;
        }
        case 'lift':
        case 'seat': {
          const ids = expand(act.parts).filter((id) => partActive.has(id));
          ids.forEach((id) => {
            if (act.do === 'lift') set(`p.${id}.off`, offsetFor(robot.parts[id].frame, act, robot.parts[id]), a);
            tween(`p.${id}.hl`, 1, a, a + (b - a) * 0.12);
            tween(`p.${id}.seat`, act.do === 'lift' ? 0 : 1, a, b);
            touched.add(id);
          });
          for (const id of expand(act.with || [])) { tween(`p.${id}.hl`, 0.6, a, a + (b - a) * 0.12); touched.add(id); }
          break;
        }
        case 'unplace': {
          const ids = expand(act.parts).filter((id) => partActive.has(id));
          ids.forEach((id) => {
            const part = robot.parts[id];
            const off = offsetFor(part.frame, act);
            if (off) set(`p.${id}.off`, off, a);
            tween(`p.${id}.hl`, 1, a, a + (b - a) * 0.12);
            tween(`p.${id}.seat`, 0, a, a + (b - a) * 0.5, 'inOut');
            tween(`p.${id}.stage`, 0, a + (b - a) * 0.45, b, 'inOut');
            if (act.hide) tween(`p.${id}.vis`, 0, b - (b - a) * 0.15, b);
            touched.add(id);
          });
          break;
        }
        case 'removeScrews':
        case 'refitScrews': {
          const id = act.id;
          timing.setId = id;
          if (!rig.screwSets.has(id)) { tl.warnings.push(`step ${st.id}: missing fasteners ${id}`); break; }
          const refit = act.do === 'refitScrews';
          const fade = 0.12 * (b - a);
          tween(`s.${id}.hl`, 1, a, a + fade);
          tween(`s.${id}.vis`, refit ? 1 : 0, refit ? a : b - fade, refit ? a + fade : b);
          tween(`s.${id}.seat`, refit ? 1 : 0, refit ? a + fade : a, refit ? b : b - fade, 'linear');
          touched.add('screws:' + id);
          break;
        }
        case 'screws': {
          const anchors = asArray(act.at).filter((x) => { if (!robot.anchors[x]) { tl.warnings.push(`step ${st.id}: unknown anchor ${x}`); return false; } return true; });
          if (!anchors.length) break;
          if (dims && !dims[act.kind]) { tl.warnings.push(`step ${st.id}: unknown screw size "${act.kind}"`); break; }
          const id = act.id || `${st.id}#${screwCounter++}`;
          timing.setId = id;
          rig.ensureScrewSet({ id, kind: act.kind, anchors, turns: act.turns, proud: act.proud, approach: act.approach });
          if (act.ride) set(`s.${id}.ride`, act.ride, a);
          tween(`s.${id}.vis`, 1, a, a + (b - a) * 0.12);
          tween(`s.${id}.hl`, 1, a, a + (b - a) * 0.12);
          tween(`s.${id}.seat`, 1, a + (b - a) * 0.08, b, 'linear');
          touched.add('screws:' + id);
          break;
        }
        case 'attach': {
          const fid = act.frame;
          const f = robot.frames[fid];
          const off = offsetFor(f.parent, act);
          set(`f.${fid}.off`, off, a);
          tween(`f.${fid}.att`, 1, a, b, 'linear');
          attached.push(fid);
          for (const id of ownParts(fid)) if (partActive.has(id) && (R.get(`p.${id}.stage`) ?? 1) >= 1) { tween(`p.${id}.hl`, 0.55, a, a + (b - a) * 0.1); touched.add(id); }
          touchedFrames.add(fid);
          break;
        }
        case 'detach': {
          const fid = act.frame;
          set(`f.${fid}.off`, null, a);
          set(`f.${fid}.free`, benchPose(fid, act.to), a);
          tween(`f.${fid}.att`, 0, a, b, 'linear');
          touchedFrames.add(fid);
          break;
        }
        case 'bench': {
          const fid = act.frame;
          tween(`f.${fid}.free`, benchPose(fid, act.to), a, b, 'inOut');
          touchedFrames.add(fid);
          for (const id of ownParts(fid)) if (partActive.has(id) && (R.get(`p.${id}.stage`) ?? 1) >= 1) touched.add(id);
          break;
        }
        case 'joint': {
          for (const [name, q] of Object.entries(act.q)) {
            const targets = act.frame
              ? Object.values(robot.frames).filter((f) => f.id === name || (f.jointName === name && f.id.startsWith(act.frame)))
              : Object.values(robot.frames).filter((f) => f.id === name);
            if (!targets.length) tl.warnings.push(`step ${st.id}: unknown joint ${name}`);
            for (const f of targets) tween(`f.${f.id}.q`, q, a, b, act.ease || 'inOut');
          }
          break;
        }
        case 'show': for (const id of expand(act.parts)) { tween(`p.${id}.vis`, 1, a, b); touched.add(id); } break;
        case 'hide': for (const id of expand(act.parts)) tween(`p.${id}.vis`, 0, a, b); break;
        case 'tag': for (const id of expand(act.parts)) { tween(`p.${id}.tag`, 1, a, b); tween(`p.${id}.hl`, 1, a, a + (b - a) * 0.2); touched.add(id); } break;
        case 'cable': for (const id of asArray(act.id)) { tween(`c.${id}.hl`, 1, a, a + (b - a) * 0.12); tween(`c.${id}.draw`, act.to ?? 1, a, b, 'linear'); touched.add('cable:' + id); } break;
        case 'explode': tween('x.explode', act.to, a, b, 'inOut'); break;
        case 'wait': break;
        case 'finale':
        case 'reset': {
          const target = act.do === 'finale' ? tl.finalState : origin;
          if (!target) break;
          const keys = new Set([...target.keys(), ...R.keys()]);
          const nParts = Math.max(1, placeCounter);
          // channels the target never mentions: highlights, cables and screws go back to nothing
          // (the layout has no cables or screws in it), everything else is left alone
          const clears = (key) => key.endsWith('.hl') || /^c\..+\.draw$/.test(key) || /^s\..+\.(vis|seat)$/.test(key);
          for (const key of keys) {
            const to = target.has(key) ? target.get(key) : (clears(key) ? 0 : undefined);
            const from = R.get(key);
            if (to === undefined || to === from) continue;
            if (key.endsWith('.hl')) continue;
            let ka = a;
            let kb = b;
            const m = /^p\.(.+)\.(stage|seat|vis|tag)$/.exec(key);
            if (m && act.do === 'finale') {
              // parts leave the layout in build order, each taking a third of the window
              const order = placedAt.get(m[1]) ?? 0;
              const span = (b - a) * 0.36;
              ka = a + (b - a - span) * (order / nParts);
              kb = ka + span;
              if (m[2] === 'seat') { ka += span * 0.5; }
              else if (m[2] === 'stage') { kb -= span * 0.45; }
            } else if (m && act.do === 'reset') {
              const order = placedAt.get(m[1]) ?? 0;
              const span = (b - a) * 0.5;
              ka = a + (b - a - span) * (1 - order / nParts);
              kb = ka + span;
            }
            // cables and screws only make sense once the parts they join have arrived
            if (/^c\./.test(key)) {
              if (act.do === 'finale') ka = b - (b - a) * 0.1; else kb = a + (b - a) * 0.08;
            } else if (/^s\./.test(key)) {
              if (act.do === 'finale') ka = a + (b - a) * 0.72; else kb = a + (b - a) * 0.2;
            }
            if (typeof to === 'number' || (to && (to.isVector3 || to.p))) {
              if (to && to.isVector3 || key.endsWith('.spin')) set(key, to, a);
              else tween(key, to, ka, kb, 'inOut');
            } else set(key, to, a);
          }
          break;
        }
        default: tl.warnings.push(`step ${st.id}: unknown action "${act.do}"`);
      }
    }
    // drop highlights at the end of the step
    for (const id of touched) {
      if (id.startsWith('screws:')) tween(`s.${id.slice(7)}.hl`, 0, fadeOutA, 1);
      else if (id.startsWith('cable:')) tween(`c.${id.slice(6)}.hl`, 0, fadeOutA, 1);
      else if ((R.get(`p.${id}.hl`) || 0) > 0) tween(`p.${id}.hl`, 0, fadeOutA, 1);
    }
    // If a step ends by carrying its sub-assembly away to a parking spot, the interesting part
    // is what happened before that: frame the camera on the moment just before the move.
    let focusU = 1;
    const lastIdx = timed.length - 1;
    if (lastIdx > 0 && timed[lastIdx].act.do === 'bench' && timed.slice(0, lastIdx).some((t) => t.act.do !== 'bench' && t.act.do !== 'wait')) {
      focusU = Math.max(0, norm(timed[lastIdx].start) - 1e-4);
    }
    // The moment that sums the step up in one picture: every action done, what is new still
    // highlighted, and (if the step ends by parking its sub-assembly) before it is carried away.
    const stillU = Math.max(0, Math.min(focusU, fadeOutA - 1e-4));
    return { ...st, actions: acts, timed, tweens, duration, touched: [...touched], touchedFrames: [...touchedFrames], placed, attached, pass, focusU, stillU };
  };

  // pass 0: whatever came assembled is built without being shown
  tl.prebuilt = { parts: new Set(), frames: new Set() };
  if (pre.length) {
    const P = new Map(S0);
    for (const st of pre) {
      const c = compileStep(st, P, 0);
      for (const id of c.placed) tl.prebuilt.parts.add(id);
      for (const f of c.touchedFrames) tl.prebuilt.frames.add(f);
    }
    for (const key of [...P.keys()]) if (key.endsWith('.hl')) P.set(key, 0);
    for (const id of tl.prebuilt.parts) if (robot.parts[id].kind === 'servo') P.set(`p.${id}.tag`, 1); // its ID is already on it
    for (const [frame, spot] of preSpots) P.set(`f.${frame}.free`, benchPose(frame, spot));
    origin = P;
  }
  tl.initialState = origin;

  // pass 1: the build itself (everything that is not the overview) from the initial state
  const build = steps.filter((s) => !s.overview);
  const overview = steps.filter((s) => s.overview);
  let R = new Map(origin);
  const buildCompiled = [];
  const buildSnaps = [];
  for (const st of build) {
    buildSnaps.push(new Map(R));
    buildCompiled.push(compileStep(st, R, 1));
  }
  tl.finalState = new Map(R);
  for (const key of [...tl.finalState.keys()]) if (key.endsWith('.hl')) tl.finalState.set(key, 0);

  // explode vectors come from the approach offsets used during the build
  rig.explodeVec.clear();
  for (const [key, v] of tl.finalState) {
    const m = /^(p|f)\.(.+)\.off$/.exec(key);
    if (!m || !v) continue;
    if (m[1] === 'p' && tl.prebuilt.parts.has(m[2])) continue; // what came assembled stays in one piece
    const len = v.length();
    if (len < 1e-6) continue;
    const gain = m[1] === 'f' ? 1.0 : 1.15;
    rig.explodeVec.set(m[2], v.clone().multiplyScalar(Math.min(0.2, len * gain) / len));
  }

  // pass 2: the overview chapter(s), which may fly to the finished state and back
  R = new Map(origin);
  const overCompiled = [];
  const overSnaps = [];
  for (const st of overview) {
    overSnaps.push(new Map(R));
    overCompiled.push(compileStep(st, R, 2));
  }
  // if the overview does not end on the initial state, force it so the build starts clean
  let dirty = false;
  for (const [k, v] of origin) if (R.get(k) !== v && !(k.endsWith('.hl') && !R.get(k))) { dirty = true; break; }
  if (dirty && overCompiled.length) tl.warnings.push('overview chapter does not end with a "reset" action; the build snaps back to the layout');

  // stitch: overview steps keep their authored position (they are first by convention)
  const firstBuildIndex = steps.findIndex((s) => !s.overview);
  const ordered = [];
  const snaps = [];
  let oi = 0;
  let bi = 0;
  steps.forEach((s) => {
    if (s.overview) { ordered.push(overCompiled[oi]); snaps.push(overSnaps[oi]); oi++; }
    else { ordered.push(buildCompiled[bi]); snaps.push(buildSnaps[bi]); bi++; }
  });
  void firstBuildIndex;

  let t = 0;
  ordered.forEach((s, i) => { s.index = i; s.t0 = t; t += s.duration; });
  tl.steps = ordered;
  tl.snapshots = snaps;
  tl.total = t;

  // parts that never get placed are almost always an authoring slip
  for (const id of partActive) {
    const p = robot.parts[id];
    if (p.loose || p.optional) continue;
    if (!placedAt.has(id)) tl.warnings.push(`part ${id} is never placed`);
  }
  tl.placedAt = placedAt;
  tl.helpers = { ownParts, allParts, benchPose, expand, partActive };
  rig.buildScrewMeshes(dims);
  return tl;
}
