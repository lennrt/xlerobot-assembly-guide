#!/usr/bin/env node
// Checks the guide's data without a browser: builds the robot from the mesh pack, compiles
// both build options and looks for the mistakes that are easy to make when editing
// tutorial/steps.js or tutorial/kit.js. Run it after changing a step:
//
//   node tools/check.mjs            (or: npm run check)
//
// It exits with status 1 if anything is wrong. It does not draw anything, so it cannot tell
// whether a step looks right: for that, open the page.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three/three.module.min.js';
import { parseAssets } from '../src/engine/assets.js';
import { Materials } from '../src/engine/materials.js';
import { buildRobot } from '../src/engine/robot.js';
import { Rig } from '../src/engine/rig.js';
import { Cables } from '../src/engine/cables.js';
import { compileTimeline } from '../src/engine/timeline.js';
import { computeLayout } from '../src/engine/layout.js';
import { VIEWS } from '../src/engine/viewer.js';
import { buildModel, screwGeometry, cartLayout } from '../src/models/index.js';
import { SCREWS } from '../src/models/dims.js';
import { chapters } from '../tutorial/steps.js';
import { VARIANTS, ASSEMBLIES, describe, layoutGroups, LOOSE_PARTS, SPOTS, cableDefs, cableKind, FASTENERS, SOURCES } from '../tutorial/kit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const problems = [];
const notes = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

// ------------------------------------------------------------------------------- mesh pack
const manifest = JSON.parse(read('assets/meshes.json'));
const cad = JSON.parse(read('assets/cad.json'));
const bin = read('assets/meshes.bin');
if (bin.byteLength !== manifest.bytes) fail('assets', `meshes.bin is ${bin.byteLength} bytes but meshes.json says ${manifest.bytes}`);
for (const [name, m] of Object.entries(manifest.meshes)) {
  const end = Math.max(m.pos + m.v * 6, m.nrm + m.v * 3, m.idx + m.tris * 3 * (m.idxType === 'u16' ? 2 : 4));
  if (end > bin.byteLength) fail('assets', `mesh ${name} runs past the end of meshes.bin`);
  if (!m.source) fail('assets', `mesh ${name} does not record its source file`);
}
const assets = parseAssets(manifest, cad, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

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
for (const variant of Object.keys(VARIANTS)) {
  const at = (step) => `${variant} · ${step}`;
  const robot = buildRobot(assets, cartLayout());
  const materials = new Materials();
  const rig = new Rig({ robot, assets, materials, buildModel, screwGeometry });
  for (const lp of LOOSE_PARTS) rig.addLoosePart({ ...lp, frame: 'world', local: new THREE.Matrix4(), loose: true }, buildModel);
  const defs = cableDefs(variant);
  const cables = new Cables({ rig, materials, defs });
  let tl;
  try { tl = compileTimeline({ chapters, variant, rig, spots: SPOTS, dims: SCREWS }); } catch (e) { fail(variant, `the steps do not compile: ${e.message}`); continue; }
  const active = tl.helpers.partActive;

  for (const w of new Set(tl.warnings)) fail(variant, w);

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
    if (st.widget && st.widget !== 'explode') fail(at(st.id), `unknown widget "${st.widget}"`);
    if (!(st.duration > 0)) fail(at(st.id), 'the step has no duration');
    for (const a of st.actions || []) {
      if (a.variants && !a.variants.includes(variant)) continue;
      if (a.do === 'screws') {
        if (!SCREWS[a.kind]) fail(at(st.id), `screw size "${a.kind}" has no dimensions in src/models/dims.js`);
        if (!FASTENERS[a.kind]) fail(at(st.id), `screw size "${a.kind}" has no entry in FASTENERS (tutorial/kit.js)`);
        totals[a.kind] = (totals[a.kind] || 0) + [].concat(a.at).length;
      }
      if (a.do === 'cable') for (const id of [].concat(a.id)) {
        if (!defs.some((d) => d.id === id)) fail(at(st.id), `cable "${id}" is not defined in cableDefs (tutorial/kit.js)`);
      }
      if (a.do === 'bench' || a.do === 'detach') { if (typeof a.to === 'string' && !SPOTS[a.to]) fail(at(st.id), `bench spot "${a.to}" is not in SPOTS (tutorial/kit.js)`); }
      if ((a.do === 'attach' || a.do === 'bench' || a.do === 'detach') && !robot.frames[a.frame]?.detachable) fail(at(st.id), `"${a.frame}" is not a sub-assembly that can be moved`);
    }
    for (const [k, n] of st.hardware || []) {
      if (!(n > 0)) fail(at(st.id), `hardware "${k}" needs a count`);
      totals[k] = (totals[k] || 0) + n;
    }
    for (const f of st.attached) if (!(f in ASSEMBLIES) && robot.frames[f].parent !== 'cart' && robot.frames[f].parent !== 'world') notes.push(`${at(st.id)}: sub-assembly "${f}" has no name in ASSEMBLIES`);
  }

  // ---- seeking gives the same result as playing: each step ends where the next one starts
  for (let i = 0; i + 1 < tl.steps.length; i++) {
    if (tl.steps[i].overview !== tl.steps[i + 1].overview) continue; // the overview hands over through "reset"
    const end = tl.stateAt(i, 1);
    const next = tl.snapshots[i + 1];
    for (const key of new Set([...end.keys(), ...next.keys()])) {
      if (!same(end.get(key), next.get(key))) { fail(at(tl.steps[i].id), `ends with ${key} different from where step ${tl.steps[i + 1].id} starts`); break; }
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
    if ((end.get(`p.${id}.stage`) ?? 1) < 1 || (end.get(`p.${id}.seat`) ?? 1) < 1) fail(variant, `part ${id} is not fitted when the build ends`);
  }
  for (const d of defs) {
    const drawn = (end.get(`c.${d.id}.draw`) || 0) >= 1;
    const usable = d.pts.every((wp) => (wp.a ? robot.anchors[wp.a] : wp.part ? active.has(wp.part) : robot.frames[wp.frame]));
    if (usable && !drawn) fail(variant, `cable ${d.id} is defined but no step connects it`);
    if (!usable && drawn) fail(variant, `cable ${d.id} is connected but one of its ends does not exist in this build`);
    if (usable && cableKind(d.id) === null && !d.id.startsWith('pwr.')) notes.push(`${variant}: cable ${d.id} has no kind in cableKind`);
  }

  // ---- names and the parts layout
  const groups = layoutGroups(robot, variant);
  for (const g of groups) g.parts = g.parts.filter((id) => active.has(id));
  const kinds = Object.keys(totals).filter((k) => SCREWS[k]);
  const fg = groups.find((g) => g.id === 'fasteners');
  if (fg) fg.extras = kinds.map((k) => ({ id: 'screws:' + k, w: 0.115, d: 0.03 }));
  const layout = computeLayout({ rig, groups, maxWidth: variant === 'cart' ? 2.7 : 2.3, frontZ: -0.5 });
  for (const id of active) {
    if (describe(id).name === id) fail(variant, `part ${id} has no name in tutorial/kit.js`);
    if (!layout.slots.has(id)) fail(variant, `part ${id} is in no group of the parts layout (layoutGroups in tutorial/kit.js)`);
  }
  for (const k of kinds) if (!layout.extras.has('screws:' + k)) fail(variant, `screw size ${k} has no cell in the parts layout`);

  const bySource = {};
  for (const st of tl.steps) { const k = st.overview ? 'overview' : SOURCES[st.source]?.check ? `check (${st.source})` : st.source; bySource[k] = (bySource[k] || 0) + 1; }
  summary[variant] = { steps: tl.steps.length, chapters: tl.chapters.length, seconds: Math.round(tl.total), parts: [...active].filter((id) => !robot.parts[id].loose).length, screws: totals, bySource };
}

if (Object.keys(summary).length === Object.keys(VARIANTS).length) {
  for (const k of Object.keys(SOURCES)) if (!usedSources.has(k)) notes.push(`source "${k}" is not used by any step`);
}

// ----------------------------------------------------------------------------------- report
for (const [variant, s] of Object.entries(summary)) {
  const minutes = `${Math.floor(s.seconds / 60)} min ${String(s.seconds % 60).padStart(2, '0')} s`;
  console.log(`${VARIANTS[variant].label}: ${s.steps} steps in ${s.chapters} chapters, ${s.parts} parts, ${minutes} of animation`);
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
