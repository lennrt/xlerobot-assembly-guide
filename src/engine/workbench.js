// The builder can inspect a cut-in without losing their place on the build
// clock. Each cut-in has its own clock and can use another step's geometry.
import { shotState, shotCamera, leadStudy, greetingPoints, greetingCamera } from './director.js';
import { fixingCamera } from './inspection.js';
import { shotsFor } from '../../tutorial/media.js';

export const buildKey = ({ variant, arms }) => variant + (arms === 'assembled' ? '-assembled' : '');

// A single overview shot offers nothing beyond the step's normal camera.
export function visibleShots(key, id) {
  const list = shotsFor(key, id);
  const first = list[0];
  return list.length > 1 || first?.fixing != null || first?.detail || first?.view ? list : [];
}

// Axial presets. Keep a tiny offset at the poles to define screen up.
const axes = {
  front: [0, 0, 1], rear: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0],
  top: [0, 1, .0001], under: [0, -1, .0001],
};

export function inspect(ctx, index, number) {
  const step = ctx.tl.steps[index];
  const request = shotsFor(buildKey(ctx), step.id)[number];
  if (!request) return null;
  const target = request.id ? ctx.tl.steps.find((s) => s.id === request.id) : step;
  if (!target) return null; // a custom step in the editor
  const still = request.u ?? target.stillU;
  const [start, end] = request.range || [still, still];
  return {
    number, request, step: target, start, end, u: start,
    // Leave time to follow a tiny fastener all the way down into the recess.
    seconds: Math.max(2.15, target.duration * (end - start)),
  };
}

export function benchState(ctx) {
  const d = ctx.detail;
  if (!d) return shotState(ctx, ctx.index, ctx.u);
  const { request: req, step, u } = d;
  if (req.lead) {
    if (!d.lead) d.lead = leadStudy(ctx, req.lead, { aspect: 1 }).S;
    return new Map(d.lead);
  }
  const S = shotState(ctx, step.index, u);
  if (req.isolate && req.detail) {
    for (const id of ctx.rig.items.keys()) if (!req.detail.includes(id)) S.set('p.' + id + '.vis', 0);
    for (const id of ctx.rig.screwSets.keys()) S.set('s.' + id + '.vis', 0);
    for (const id of ctx.cables.items.keys()) S.set('c.' + id + '.draw', 0);
  }
  return S;
}

// Camera bounds are measured on the real, moving geometry. Restore the live
// pose after measuring, including the tubes that move with the arm joints.
function measure(ctx, key, fn) {
  if (!ctx.poseCache.has(key)) {
    try {
      ctx.poseCache.set(key, fn());
    } finally {
      if (ctx.state) {
        ctx.rig.evaluate(ctx.state);
        ctx.cables.evaluate(ctx.state);
      }
    }
  }
  return ctx.poseCache.get(key);
}

export function followsGreeting(ctx, i = ctx.index) {
  return ctx.tl.steps[i].id === 'o.intro' && (!ctx.detail || ctx.detail.request.greeting) && !ctx.viewOverride;
}

export function benchCamera(ctx, i, u, { still = false, view = null, detail = null } = {}) {
  const { viewer } = ctx;
  const { aspect, fov } = viewer.camera;
  const { frame } = viewer;
  const req = detail?.request || {};
  const index = detail?.step.index ?? i;
  const lens = { aspect, fov, frame, view: axes[view] || req.view };
  if (!still && !view && ctx.tl.steps[i].id === 'o.intro' && (!detail || req.greeting)) {
    const points = measure(ctx, 'wave', () => greetingPoints(ctx, i));
    return greetingCamera(ctx, detail?.u ?? u, { ...lens, points });
  }
  const key = [i, detail?.number, still, view, aspect, fov, ...frame].join(':');
  return measure(ctx, key, () => {
    if (req.lead) return leadStudy(ctx, req.lead, lens).camera;
    if (req.fixing != null) return fixingCamera(ctx, index, req.fixing, lens);
    return shotCamera(ctx, index, { ...req, ...lens, still: still || req.still });
  });
}

// Variant changes replace procedural meshes, sticker textures and colour
// overrides. The packed CAD geometry and the material palette are shared.
export function releaseBench({ rig, cables, layoutScrews, viewer, assets, materials }) {
  if (!rig) return;
  const keep = new Set([...assets.meshes.values()].map((a) => a.geometry));
  for (const mat of materials.cache.values()) keep.add(mat);
  const release = new Set(rig.tagTextures.values());
  for (const root of [rig.root, cables.group, ...layoutScrews]) {
    viewer.scene.remove(root);
    root.traverse((item) => {
      if (item.isInstancedMesh) release.add(item);
      for (const resource of [item.geometry, item.material, item.userData.fxMat, item.userData.baseMat]) {
        if (resource && !keep.has(resource)) release.add(resource);
      }
    });
  }
  for (const it of cables.items.values()) if (it.glow) release.add(it.glow);
  for (const resource of release) resource.dispose?.();
}
