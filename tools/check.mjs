#!/usr/bin/env node
// Checks the guide's data without a browser: builds the robot from the mesh pack, compiles
// both build options and looks for the mistakes that are easy to make when editing
// tutorial/steps.js or tutorial/kit.js. Run it after changing a step:
//
//   node tools/check.mjs            (or: npm run check)
//
// It exits with status 1 if anything is wrong. It does not draw anything, so it cannot tell
// whether a step looks right: for that, open the page.
import { createHash } from 'node:crypto';
import { Matrix4, Vector3 } from '../vendor/three/three.module.min.js';
import { distantMeshes } from '../src/engine/motion.js';
import { computeLayout } from '../src/engine/layout.js';
import { VIEWS } from '../src/engine/viewer.js';
import { SCREWS } from '../src/models/dims.js';
import { VARIANTS, ASSEMBLIES, describe, layoutGroups, SPOTS, cableKind, FASTENERS, SOURCES } from '../tutorial/kit.js';
import fs from 'node:fs';
import path from 'node:path';
import { stepHardware, partsCatalogue } from '../tutorial/summary.js';
import { focusIds } from '../src/engine/timeline.js';
import { ROOT, BUILDS, readPack, loadAssets, compile } from './lib/build.mjs';

const problems = [];
const notes = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

// ------------------------------------------------------------------------------- mesh pack
const pack = readPack();
const { manifest, bin } = pack;
if (bin.byteLength !== manifest.bytes) fail('assets', `meshes.bin is ${bin.byteLength} bytes but meshes.json says ${manifest.bytes}`);
for (const [name, m] of Object.entries(manifest.meshes)) {
  const end = Math.max(m.pos + m.v * 6, m.nrm + m.v * 3, m.idx + m.tris * 3 * (m.idxType === 'u16' ? 2 : 4));
  if (end > bin.byteLength) fail('assets', `mesh ${name} runs past the end of meshes.bin`);
  if (!m.source) fail('assets', `mesh ${name} does not record its source file`);
}
const assets = loadAssets(pack);

// Lighter views must reference this exact pack. Their outer dimensions
// are identical on all three axes, even for a small loose part.
const motion = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/motion.json')));
if (motion.source !== createHash('sha256').update(bin).digest('hex') || motion.originalBytes !== bin.length) {
  fail('assets', 'motion data is stale. Run tools/build_motion.mjs after rebuilding the CAD pack.');
}
const motionData = fs.readFileSync(path.join(ROOT, 'assets/motion.bin'));
const distant = distantMeshes(assets, motion, motionData.buffer.slice(motionData.byteOffset, motionData.byteOffset + motionData.length));
for (const [name, mesh] of assets.meshes) {
  const lite = distant.get(mesh.geometry);
  if (!lite) continue;
  const original = mesh.geometry.attributes.position;
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const i of lite.index.array) {
    for (let d = 0; d < 3; d++) {
      low[d] = Math.min(low[d], original.array[3*i + d]);
      high[d] = Math.max(high[d], original.array[3*i + d]);
    }
  }
  const extent = mesh.half.toArray();
  for (let d = 0; d < 3; d++) {
    if (Math.max(Math.abs(low[d] + extent[d]), Math.abs(high[d] - extent[d])) > mesh.half.length() / 32767 + 1e-7) {
      fail('motion', `${name} axis ${d} exceeds CAD quantisation tolerance`);
    }
  }
}

// ------------------------------------------------------------------------------ static data
const slug = (id) => id.replace(/[^A-Za-z0-9]+/g, '-');
const usedSources = new Set();
const validView = (v) => v === undefined || (typeof v === 'string' && v in VIEWS) || (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
const finite = (m) => m.elements.every(Number.isFinite);
const same = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (a?.isVector3 && b?.isVector3) return a.distanceTo(b) < 1e-9;
  if (a?.p && b?.p) return a.p.distanceTo(b.p) < 1e-9 && Math.abs(a.q.dot(b.q)) > 1 - 1e-9;
  return (a ?? null) === (b ?? null);
};

const summary = {};
for (const build of BUILDS) {
  const { variant, arms } = build;
  const name = build.key; // how this build is called in messages
  const at = (step) => `${name} · ${step}`;
  let built;
  try { built = compile(assets, variant, arms); } catch (e) { fail(name, `the steps do not compile: ${e.message}`); continue; }
  const { robot, rig, cables, defs, tl } = built;
  const active = tl.helpers.partActive;

  for (const w of new Set(tl.warnings)) fail(name, w);

  // ---- steps
  const ids = new Set();
  const slugs = new Map();
  const totals = {};
  for (const st of tl.steps) {
    if (ids.has(st.id)) fail(at(st.id), 'step id is used twice');
    ids.add(st.id);
    if (slugs.has(slug(st.id))) fail(at(st.id), `its page address (#${variant}-${slug(st.id)}) is the same as that of step ${slugs.get(slug(st.id))}`);
    slugs.set(slug(st.id), st.id);
    if (!st.title?.trim()) fail(at(st.id), 'no title');
    if (!st.text?.trim()) fail(at(st.id), 'no text');
    if (!st.overview && !SOURCES[st.source]) fail(at(st.id), `source "${st.source}" is not in SOURCES (tutorial/kit.js)`);
    if (st.source) usedSources.add(st.source);
    if (!validView(st.view)) fail(at(st.id), `view "${st.view}" is not one of ${Object.keys(VIEWS).join(', ')} or [x, y, z]`);
    if (st.table && !['motors', 'kit'].includes(st.table)) fail(at(st.id), `unknown table "${st.table}"`);
    if (st.widget && !['explode', 'ids', 'arms'].includes(st.widget)) fail(at(st.id), `unknown widget "${st.widget}"`);
    if (!(st.duration > 0)) fail(at(st.id), 'the step has no duration');
    for (const a of st.actions || []) {
      if (a.variants && !a.variants.includes(variant)) continue;
      if (a.do === 'screws') {
        if (!SCREWS[a.kind]) fail(at(st.id), `screw size "${a.kind}" has no dimensions in src/models/dims.js`);
        if (!FASTENERS[a.kind]) fail(at(st.id), `screw size "${a.kind}" has no entry in FASTENERS (tutorial/kit.js)`);
      }
      if (a.do === 'cable') for (const id of [].concat(a.id)) {
        if (!defs.some((d) => d.id === id)) fail(at(st.id), `cable "${id}" is not defined in cableDefs (tutorial/kit.js)`);
      }
      if (a.do === 'bench' || a.do === 'detach') { if (typeof a.to === 'string' && !SPOTS[a.to]) fail(at(st.id), `bench spot "${a.to}" is not in SPOTS (tutorial/kit.js)`); }
      if ((a.do === 'attach' || a.do === 'bench' || a.do === 'detach') && !robot.frames[a.frame]?.detachable) fail(at(st.id), `"${a.frame}" is not a sub-assembly that can be moved`);
    }
    for (const [k, n] of st.hardware || []) if (!(n > 0)) fail(at(st.id), `hardware "${k}" needs a count`);
    for (const [k, n] of stepHardware(st, variant)) totals[k] = (totals[k] || 0) + n;
    for (const f of st.attached) if (!(f in ASSEMBLIES) && robot.frames[f].parent !== 'cart' && robot.frames[f].parent !== 'world') notes.push(`${at(st.id)}: sub-assembly "${f}" has no name in ASSEMBLIES`);
  }

  // ---- seeking gives the same result as playing: each step ends where the next one starts
  for (let i = 0; i + 1 < tl.steps.length; i++) {
    const end = tl.stateAt(i, 1);
    const next = tl.snapshots[i + 1];
    // The overview hands over to the build through "reset", which may leave approach offsets
    // behind (they do nothing while a part lies in the layout). Everything that can be seen
    // must match: what the build starts from, and no cable or screw left on the table.
    const handover = tl.steps[i].overview !== tl.steps[i + 1].overview;
    for (const key of new Set([...end.keys(), ...next.keys()])) {
      const visible = /^(c|s)\./.test(key) || key.endsWith('.hl');
      if (handover && !visible && !next.has(key)) continue;
      const [a, b] = visible ? [end.get(key) || 0, next.get(key) || 0] : [end.get(key), next.get(key)];
      if (visible && /\.ride$/.test(key)) continue;
      if (!same(a, b)) { fail(at(tl.steps[i].id), `ends with ${key} different from where step ${tl.steps[i + 1].id} starts`); break; }
    }
  }

  // ---- the camera has something to look at in every step
  for (const st of tl.steps) {
    if (st.focus === 'layout') continue;
    for (const u of [st.focusU ?? 1, 1]) {
      if (!focusIds(st, tl.stateAt(st.index, u), robot, tl.helpers).length) { fail(at(st.id), 'the camera has nothing to frame: none of the parts in `focus` (or touched by the step) is in the build'); break; }
    }
  }

  // ---- every moment can be posed, and nothing is left glowing at the end of a step
  for (const st of tl.steps) {
    for (const u of [0, 0.5, 1]) {
      const S = tl.stateAt(st.index, u);
      rig.evaluate(S);
      cables.evaluate(S);
      for (const [id, m] of rig.frameWorld) if (!finite(m)) { fail(at(st.id), `frame ${id} has no valid position at ${u * 100}%`); break; }
      for (const item of rig.items.values()) if (item.object.visible && !finite(item.object.matrix)) { fail(at(st.id), `part ${item.part.id} has no valid position at ${u * 100}%`); break; }
      if (u === 1) for (const [key, v] of S) if (key.endsWith('.hl') && v > 1e-6) { fail(at(st.id), `${key} is still highlighted when the step ends`); break; }
    }
  }

  // ---- the finished build
  const end = tl.stateAt(tl.steps.length - 1, 1);
  for (const id of active) {
    const p = robot.parts[id];
    if (p.loose || p.optional || p.spare) continue;
    if ((end.get(`p.${id}.stage`) ?? 1) < 1 || (end.get(`p.${id}.seat`) ?? 1) < 1) fail(name, `part ${id} is not fitted when the build ends`);
  }
  for (const d of defs) {
    const drawn = (end.get(`c.${d.id}.draw`) || 0) >= 1;
    const usable = d.pts.every((wp) => (wp.a ? robot.anchors[wp.a] : wp.part ? active.has(wp.part) : robot.frames[wp.frame]));
    if (usable && !drawn) fail(name, `cable ${d.id} is defined but no step connects it`);
    if (!usable && drawn) fail(name, `cable ${d.id} is connected but one of its ends does not exist in this build`);
    if (usable && cableKind(d.id) === null && !d.id.startsWith('pwr.')) notes.push(`${name}: cable ${d.id} has no kind in cableKind`);
  }

  // ---- names and the parts layout
  const groups = layoutGroups(robot, variant, tl.prebuilt.parts);
  for (const g of groups) g.parts = g.parts.filter((id) => active.has(id));
  const kinds = Object.keys(totals).filter((k) => SCREWS[k]);
  const fg = groups.find((g) => g.id === 'fasteners');
  if (fg) fg.extras = kinds.map((k) => ({ id: 'screws:' + k, w: 0.115, d: 0.03 }));
  const layout = computeLayout({ rig, groups, maxWidth: variant === 'cart' ? 2.7 : 2.3, frontZ: -0.5 });
  rig.slots = layout.slots;
  for (const id of ['o.layout', 'p.kit']) {
    const step = tl.steps.find((st) => st.id === id);
    rig.evaluate(tl.stateAt(step.index, 1));
    for (const [part, slot] of layout.slots) {
      const { object } = rig.items.get(part);
      const expected = new Matrix4().compose(slot.p, slot.q, new Vector3(1, 1, 1));
      if (!object.visible || !object.matrix.elements.every((n, i) => Math.abs(n - expected.elements[i]) < 1e-7)) {
        fail(at(id), `loose part ${part} is missing from its inventory slot`);
      }
    }
  }
  for (const id of active) {
    if (describe(id).name === id) fail(name, `part ${id} has no name in tutorial/kit.js`);
    if (!layout.slots.has(id) && !tl.prebuilt.parts.has(id)) fail(name, `part ${id} is in no group of the parts layout (layoutGroups in tutorial/kit.js)`);
  }
  for (const k of kinds) if (!layout.extras.has('screws:' + k)) fail(name, `screw size ${k} has no cell in the parts layout`);

  // ---- the parts catalogue and print figures (tools/studio/stills.py)
  const files = new Map();
  for (const sec of partsCatalogue(robot, tl)) for (const it of sec.items) {
    if (files.has(it.file)) fail(name, `parts "${it.name}" and "${files.get(it.file)}" would share the picture ${it.file}`);
    files.set(it.file, it.name);
    if (!it.note) notes.push(`${name}: part "${it.name}" has no description in tutorial/kit.js`);
    if (!fs.existsSync(path.join(ROOT, 'docs/parts', it.file))) notes.push(`no picture of the part "${it.name}": run python3 tools/studio/stills.py --parts-only`);
  }
  // a build with assembled arms uses its own picture of a step where it has one, else the loose-arms one
  const pictured = (id) => [name, variant].some((dir) => fs.existsSync(path.join(ROOT, 'docs/steps', dir, `${slug(id)}.jpg`)));
  const unpictured = tl.steps.filter((st) => !pictured(st.id)).map((st) => st.id);
  if (unpictured.length) notes.push(`${name}: no picture of step ${unpictured.join(', ')}: run python3 tools/studio/stills.py`);

  const bySource = {};
  for (const st of tl.steps) { const k = st.overview ? 'overview' : SOURCES[st.source]?.check ? `check (${st.source})` : st.source; bySource[k] = (bySource[k] || 0) + 1; }
  summary[name] = { label: `${VARIANTS[variant].label}${arms === 'assembled' ? ', arms assembled' : ''}`, steps: tl.steps.length, chapters: tl.chapters.length, seconds: Math.round(tl.total), parts: [...active].filter((id) => !robot.parts[id].loose).length, screws: totals, bySource };
}

if (Object.keys(summary).length === BUILDS.length) {
  for (const k of Object.keys(SOURCES)) if (!usedSources.has(k)) notes.push(`source "${k}" is not used by any step`);
}

// ----------------------------------------------------------------------------------- report
for (const s of Object.values(summary)) {
  const minutes = `${Math.floor(s.seconds / 60)} min ${String(s.seconds % 60).padStart(2, '0')} s`;
  console.log(`${s.label}: ${s.steps} steps in ${s.chapters} chapters, ${s.parts} parts, ${minutes} of animation`);
  console.log(`  screws: ${Object.entries(s.screws).map(([k, n]) => `${n} × ${FASTENERS[k]?.name || k}`).join(', ')}`);
  console.log(`  steps by source: ${Object.entries(s.bySource).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
for (const n of [...new Set(notes)]) console.log(`note: ${n}`);
if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const p of [...new Set(problems)]) console.error(`  ${p}`);
  process.exit(1);
}
console.log('\nNo problems found.');
