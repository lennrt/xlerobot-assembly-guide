#!/usr/bin/env node
// Convert render requests to a stream of shared triangle buffers and transforms.
// The workbench owns poses, offsets, cable paths, camera fit and material colours.
import fs from 'node:fs';
import { once } from 'node:events';
import * as T from '../../vendor/three/three.module.min.js';
import { loadAssets, compile, BUILDS } from '../lib/build.mjs';
import { arrange, layoutFasteners, posePoints, shotCamera, fitCamera, shotState, leadStudy, greetingPoints, greetingCamera } from '../../src/engine/director.js';
import { VIEWS } from '../../src/engine/viewer.js';
import { fixingCamera } from '../../src/engine/inspection.js';

const assets = loadAssets();
const contexts = new Map();
function context(key) {
  if (contexts.has(key)) return contexts.get(key);
  const spec = BUILDS.find((b) => b.key === key);
  if (!spec) throw new Error('Invalid build ' + key);
  const ctx = { ...spec, ...compile(assets, spec.variant, spec.arms) };
  Object.assign(ctx, arrange(ctx));
  ctx.rig.ghostOn = false;
  ctx.materials.setFilament('frost');
  ctx.layoutScrews = layoutFasteners(ctx);
  ctx.camera = new Map();
  contexts.set(key, ctx);
  return ctx;
}

const ids = new Map(), current = new Map();
const binary = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
function register(g, dynamic, out) {
  const start = g.drawRange.start;
  const count = Math.min(g.drawRange.count, g.index?.count ?? g.attributes.position.count);
  const key = dynamic || g;
  if (!ids.has(key)) ids.set(key, ids.size + 1);
  const id = ids.get(key);
  if (current.get(id)?.g === g && current.get(id).count === count && current.get(id).start === start) return id;
  const { position, normal } = g.attributes;
  const p = position.array;
  const n = normal.array instanceof Float32Array ? normal.array : Float32Array.from(normal.array, (x) => x / 127);
  const ix = g.index ? Uint32Array.from(g.index.array.subarray(start, start + count)) : Uint32Array.from({ length: count }, (_, i) => start + i);
  if (ix.length % 3 !== 0 || p.length !== n.length) throw new Error('Invalid geometry');
  out.push(binary(new Uint32Array([1, id, position.count, ix.length / 3, dynamic ? 1 : 0])), binary(p), binary(n), binary(ix));
  current.set(id, { g, count, start });
  return id;
}

function partShot(ctx, { part, ids = [part], w, h, view }) {
  const { tl, robot, cables, rig } = ctx;
  const S = new Map(tl.initialState);
  const prefix = ids.length > 1 ? part.split('.')[0] + '.' : null;
  for (const other of Object.keys(robot.parts)) if (!ids.includes(other)) S.set('p.' + other + '.vis', 0);
  for (const id of cables.items.keys()) if (!prefix || !id.startsWith(prefix)) S.set('c.' + id + '.draw', 0);
  for (const id of rig.screwSets.keys()) if (!prefix || !id.startsWith(prefix)) S.set('s.' + id + '.vis', 0);
  rig.evaluate(S);
  const box = rig.boxOf(ids), corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    corners.push(new T.Vector3(x, y, z));
  }
  const camera = fitCamera(corners, view || [0.46, 0.85, 0.60], { aspect: w / h, minimum: 0.012, pad: 1.12 });
  return { S, camera };
}

function stepShot(ctx, { id, w, h, u, still = false, view, detail, fixing, pad, frame, orbit = 0, zoom = 1, range, greeting }) {
  const st = ctx.tl.steps.find((s) => s.id === id);
  if (!st) throw new Error('Unknown shot ' + id);
  if (greeting) {
    if (!ctx.greeting) ctx.greeting = greetingPoints(ctx, st.index);
    const camera = greetingCamera(ctx, u, { points: ctx.greeting, aspect: w/h, frame });
    return { S: shotState(ctx, st.index, u), camera };
  }
  if (fixing != null) {
    const k = JSON.stringify([id, 'fixing', fixing, w / h, view, frame]);
    if (!ctx.camera.has(k)) ctx.camera.set(k, fixingCamera(ctx, st.index, fixing, { aspect: w / h, frame, view }));
    return { S: shotState(ctx, st.index, u ?? st.stillU), camera: ctx.camera.get(k) };
  }
  const k = JSON.stringify([id, still, detail, range]);
  if (!ctx.camera.has(k)) ctx.camera.set(k, posePoints(ctx, st.index, { still, detail, range }));
  const points = ctx.camera.get(k);
  if (orbit) {
    const v = view || st.view || 'frontRight';
    view = new T.Vector3(...(Array.isArray(v) ? v : VIEWS[v])).applyAxisAngle(new T.Vector3(0, 1, 0), orbit).toArray();
  }
  const camera = shotCamera(ctx, st.index, { aspect: w / h, frame, points, pad, view });
  if (zoom !== 1) camera.position.lerp(camera.target, 1 - 1 / zoom);
  const S = shotState(ctx, st.index, u ?? st.stillU);
  return { S, camera, layout: st.focus === 'layout' };
}

function render(req) {
  const { w, h, q = 2, key = 'cart', plain = false, grid = false } = req;
  const ctx = context(key);
  const { rig, cables, layoutScrews } = ctx;
  const { S, camera, layout } = req.part ? partShot(ctx, req)
    : req.lead ? leadStudy(ctx, req.lead, { ...req, aspect: w/h }) : stepShot(ctx, req);
  // A cut-in to loose parts on the mat excludes neighbouring inventory.
  if (req.isolate && req.detail) {
    for (const id of rig.items.keys()) if (!req.detail.includes(id)) S.set('p.' + id + '.vis', 0);
    for (const id of rig.screwSets.keys()) S.set('s.' + id + '.vis', 0);
    for (const id of cables.items.keys()) S.set('c.' + id + '.draw', 0);
  }
  rig.evaluate(S);
  cables.evaluate(S);
  rig.root.updateMatrixWorld(true);
  cables.group.updateMatrixWorld(true);
  const chunks = [], inst = [];
  let floor = Infinity;
  function add(g, m, mat, kind = 0, hl = 0, tag = 0, alpha = 0, dynamic = null, color = mat.color) {
    const id = register(g, dynamic, chunks);
    if (mat.name === 'cartMesh') kind = 3;
    if (mat.name === 'pla' || mat.name === 'plaAlt') kind = 4;
    if (mat.name === 'glass' || mat.name === 'lens') kind = 5;
    if (mat.name === 'brass') kind = 6;
    if (!g.boundingBox) g.computeBoundingBox();
    const e = m.elements, { min, max } = g.boundingBox;
    floor = Math.min(floor, e[13] + e[1] * (e[1] > 0 ? min.x : max.x) +
      e[5] * (e[5] > 0 ? min.y : max.y) + e[9] * (e[9] > 0 ? min.z : max.z));
    inst.push(id, kind, ...color.toArray(), mat.roughness, mat.metalness, plain ? 0 : hl, tag, alpha, ...e);
  }
  for (const [id, { part, object, look }] of rig.items) {
    if (!object.visible) continue;
    const type = part.mesh === 'servo_body' ? 1 : part.mesh === 'uvc_camera' ? 2 : 0;
    const tag = type === 1 ? (['L', 'R', 'H', 'W'].indexOf(id[0]) + 1) * 100 + part.servoNum : 0;
    object.traverseVisible((o) => {
      if (!o.isMesh || o.userData.isTag) return;
      add(o.geometry, o.matrixWorld, o.userData.baseMat || o.material, type, look.hl, tag, S.get('p.' + id + '.tag') || 0);
    });
  }
  const m = new T.Matrix4();
  rig.supports.traverseVisible((o) => { if (o.isMesh) add(o.geometry, o.matrixWorld, o.material); });
  for (const o of layout ? (req.isolate ? [] : layoutScrews) : rig.screwMeshes.values()) {
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      if (m.elements[0] ** 2 + m.elements[1] ** 2 + m.elements[2] ** 2 < 0.00001) continue;
      add(o.geometry, m, o.material, 7, o.userData.highlights?.[i] || 0, 0, 0, null, o.userData.metal);
    }
  }
  for (const [id, { mesh, base, plugs }] of cables.items) {
    if (mesh.visible) add(mesh.geometry, mesh.matrixWorld, base, 8, S.get('c.' + id + '.hl') || 0, 0, 0, 'wire:' + id);
    for (const plug of plugs) if (plug?.mesh.visible) add(plug.mesh.geometry, plug.mesh.matrixWorld, plug.mesh.material);
  }
  if (!inst.length || !inst.every(Number.isFinite)) throw new Error('Invalid scene ' + JSON.stringify(req));
  chunks.push(binary(new Uint32Array([2, w, h, q, inst.length / 26, +grid])),
    binary(new Float32Array([...camera.position.toArray(), ...camera.target.toArray(), Math.tan(camera.fov * Math.PI / 360),
      req.floor ?? Math.min(floor, 0)])), binary(new Float32Array(inst)));
  return Buffer.concat(chunks);
}

for (const job of JSON.parse(fs.readFileSync(process.argv[2] || 0, 'utf8'))) {
  if (!process.stdout.write(render(job))) await once(process.stdout, 'drain');
}
