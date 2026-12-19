#!/usr/bin/env node
// Project dimensions and board landmarks through the same cameras as the film.
import fs from 'node:fs';
import { PerspectiveCamera } from '../../vendor/three/three.module.min.js';
import { loadAssets, compile } from '../lib/build.mjs';
import { arrange, shotCamera, shotState } from '../../src/engine/director.js';
import { clampPitches, jumperPoint } from '../../src/engine/inspection.js';

const ctx = { variant: 'cart', ...compile(loadAssets(), 'cart') };
Object.assign(ctx, arrange(ctx));
const out = {};
for (const [key, req] of Object.entries(JSON.parse(fs.readFileSync(0, 'utf8')))) {
  const { w, h, id } = req;
  const st = ctx.tl.steps.find((s) => s.id === id);
  const { fov, target, position } = shotCamera(ctx, st.index, { ...req, aspect: w/h });
  const lens = new PerspectiveCamera(fov, w/h, .001, 100);
  lens.position.copy(position);
  lens.lookAt(target);
  lens.updateMatrixWorld();
  ctx.rig.evaluate(shotState(ctx, st.index, st.stillU));
  const project = (v) => {
    const p = v.clone().project(lens);
    if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 1) throw new Error('Offscreen landmark');
    return [Math.round((1+p.x)*w/2), Math.round((1-p.y)*h/2)];
  };
  if (key === 'pitch') out[key] = clampPitches(ctx).map(({ label, points }) => ({ label, points: points.map(project) }));
  if (key === 'jumpers') out[key] = project(jumperPoint(ctx));
}
console.log(JSON.stringify(out));

