#!/usr/bin/env node
// Check the shot list, task clock and cameras without a GPU. Visibility is
// measured from each moving fixing towards its actual film camera.
import assert from 'node:assert/strict';
import { Raycaster, DoubleSide, Matrix4, Vector3, PerspectiveCamera } from '../vendor/three/three.module.min.js';
import { loadAssets, BUILDS, compile } from './lib/build.mjs';
import { arrange, shotState, shotCamera } from '../src/engine/director.js';
import { fixingViews, fixingPoints, fixingCamera, clampPitches } from '../src/engine/inspection.js';
import { inspect, benchCamera, benchState } from '../src/engine/workbench.js';
import { FILMS, shotsFor } from '../tutorial/media.js';
import { SCREWS } from '../src/models/dims.js';
import { motorChecklist } from '../tutorial/summary.js';

function visibleHeads(ctx, index, k, view, request) {
  const { rig } = ctx;
  const pose = fixingCamera(ctx, index, k, { aspect: 1664 / 1440, view: request.view, frame: [.94, .82] });
  const { heads } = fixingPoints(ctx, index, view);
  const set = rig.screwSets.get(view.setId);
  const screw = rig.screwMeshes.get(set.kind);
  const m = new Matrix4();
  const models = [];
  rig.root.updateMatrixWorld(true);
  for (const [id, item] of rig.items) {
    item.object.traverseVisible((o) => {
      if (!o.isMesh) return;
      o.userData.modelId = id;
      o.material.side = DoubleSide;
      models.push(o);
    });
  }
  // The centre of a nut is hollow. Check part geometry with a ray, and
  // keep the angular outlines of the moving fasteners clear of each other.
  const ray = new Raycaster();
  // A long approach may start behind a flange even with all seated
  // heads in view. Test the entry, staggered travel and final seating.
  for (const fraction of [.16, .35, .49, .6, .72, .8, .88, view.remove ? 0 : 1]) {
    rig.evaluate(shotState(ctx, index, view.start + fraction * (view.end - view.start)));
    rig.root.updateMatrixWorld(true);
    const projected = [];
    for (const [j] of heads.entries()) {
      screw.getMatrixAt(set.base + j, m);
      const head = new Vector3(0, screw.geometry.boundingBox.max.y, 0).applyMatrix4(m);
      const direction = pose.position.clone().sub(head).normalize();
      const radius = SCREWS[set.kind][2] / (2 * pose.position.distanceTo(head));
      for (const other of projected) {
        assert(direction.distanceTo(other.direction) > radius + other.radius,
          `${view.setId} heads ${j} and ${other.j} overlap at ${fraction}`);
      }
      projected.push({ direction, radius, j });
      ray.set(head.clone().addScaledVector(direction, .00012), direction);
      ray.far = ray.ray.origin.distanceTo(pose.position);
      const [blocker] = ray.intersectObjects(models, false);
      assert(!blocker, `${view.setId} head ${j} at ${fraction} hidden by ${blocker?.object.userData.modelId}`);
    }
  }
  return heads.length;
}

// Each connection gets a dedicated cut. For removals the full lead is
// visible at the start. Check the slack and both endpoints in film space.
function checkLeads(ctx, st, cuts) {
  const aspect = 1664 / 1440;
  for (const { act, start, end } of st.timed) {
    if (act.do !== 'cable') continue;
    const at = (start + end) / (2 * st.duration);
    const shot = cuts.find(({ range }) => range && range[0] <= at && at <= range[1]);
    assert(shot, `Missing cable view for ${act.id}`);
    const { position, target, fov } = shotCamera(ctx, st.index, { ...shot, aspect, frame: [.94, .82] });
    const lens = new PerspectiveCamera(fov, aspect, .001, 100);
    lens.position.copy(position);
    lens.lookAt(target);
    lens.updateMatrixWorld();
    const pose = shotState(ctx, st.index, shot.range[act.to === 0 ? 0 : 1]);
    ctx.rig.evaluate(pose);
    ctx.cables.evaluate(pose);
    const wire = ctx.cables.items.get(act.id);
    assert(wire.mesh.visible, `Hidden cable ${act.id}`);
    for (const p of wire.mesh.geometry.parameters.path.getPoints(64)) {
      p.project(lens);
      assert(Math.max(Math.abs(p.x), Math.abs(p.y)) <= .96 && Math.abs(p.z) < 1,
        `Cable ${act.id} out of view`);
    }
  }
}

function sample(ctx, st, position) {
  const detail = position < 0 ? null : inspect(ctx, st.index, position);
  assert(position < 0 || detail, `Missing cut ${position}`);
  if (detail) assert(detail.start >= 0 && detail.start <= detail.end && detail.end <= 1, 'Invalid inspection clock');
  Object.assign(ctx, { index: st.index, detail });
  for (const fraction of [0, .08, .35, .75, 1]) {
    if (detail) detail.u = detail.start + fraction * (detail.end - detail.start);
    ctx.u = fraction;
    ctx.state = benchState(ctx);
    ctx.rig.evaluate(ctx.state);
    ctx.cables.evaluate(ctx.state);
    const pose = benchCamera(ctx, st.index, fraction, { detail });
    const distance = pose.position.distanceTo(pose.target);
    assert(Number.isFinite(distance) && distance > .01, 'Invalid camera position');
    assert([...ctx.rig.items.values()].some(({ object }) => object.visible), `No visible parts at ${fraction}`);
    if (st.id === 'c.fit' && !detail) {
      assert.deepEqual(clampPitches(ctx).map(({ label }) => label), ['Clip · 35.6 mm', 'Mount · 33.6 mm']);
    }
  }
}

const assets = loadAssets();
for (const { key, variant, arms } of BUILDS) {
  const viewer = { camera: { aspect: 1.28, fov: 26 }, frame: [.94, .86] };
  const ctx = { ...compile(assets, variant, arms), viewer, variant, arms, poseCache: new Map() };
  Object.assign(ctx, arrange(ctx));
  ctx.rig.ghostOn = false;
  const film = FILMS[key];
  assert.deepEqual(Object.keys(film.steps), ctx.tl.steps.map((s) => s.id), `${key} differs from the film`);
  const ids = motorChecklist(ctx.robot, ctx.tl);
  assert.deepEqual(ids.map((b) => b.motors.map((m) => m.label)), [
    ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'H7', 'H8'], ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'W9', 'W10'],
  ]);
  assert.equal(ids.flatMap((b) => b.motors.filter((m) => !m.installed)).length, arms === 'assembled' ? 4 : 16);
  let frame = 0, angles = 0, operations = 0, heads = 0;
  for (const st of ctx.tl.steps) {
    try {
      const times = film.steps[st.id], cuts = shotsFor(key, st.id);
      assert.equal(times.length, cuts.length + 1);
      assert.equal(times[0], frame, 'Gap or overlap between steps');
      for (const n of times.slice(1)) {
        assert(Number.isInteger(n) && n > frame, 'Invalid cut time');
        frame = n;
      }
      checkLeads(ctx, st, cuts);
      const views = fixingViews(ctx, st.index);
      const shots = cuts.filter((s) => s.fixing != null);
      assert.deepEqual(shots.map((s) => s.fixing), views.map((_, k) => k), 'Missing or repeated hardware shot');
      for (const [k, view] of views.entries()) {
        heads += visibleHeads(ctx, st.index, k, view, shots[k]);
        operations++;
      }
      for (let k = -1; k < cuts.length; k++) {
        sample(ctx, st, k);
        angles++;
      }
    } catch (err) {
      throw new Error(`${key} / ${st.id} · ${err.message}`, { cause: err });
    }
  }
  assert.equal(frame, film.length);
  console.log(`${key} · ${frame} frames · ${angles} views at five poses · ${operations} fixing views · ${heads} visible positions`);
}
