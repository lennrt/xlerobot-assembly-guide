#!/usr/bin/env node
// Build the release shooting script from the same selected steps as the guide.
import fs from 'node:fs';
import path from 'node:path';
import { loadAssets, compile, BUILDS } from '../lib/build.mjs';
import { SOURCES, describe, ARMS, VARIANTS } from '../../tutorial/kit.js';
import { fastenerName, stepHardware, partsCatalogue } from '../../tutorial/summary.js';
import { fixingViews } from '../../src/engine/inspection.js';

const assets = loadAssets();
const productions = {};
const catalogue = new Map();
const spokenTips = ['p.kit', 'p.tools', 'p.isolate', 'L.base', 'R.base', 'L.board', 'R.board',
  'L.j1.shoulder', 'R.j1.shoulder', 'a.check', 'w.check', 'w.right.check', 'f.focus'];
const safetyFirst = /^(?:f\.test|[LR]\.chain|a\.release[LR]|x\.head|w\.right\.wheel|w\.wheel)$/;

function script(ctx, st) {
  const { key, variant, arms, tl } = ctx;
  const ch = tl.chapters[st.chapterIndex];
  const source = SOURCES[st.source];
  const fixings = fixingViews(ctx, st.index);
  const hardware = stepHardware(st, variant).map(([k, n]) => [fastenerName(k), n]);
  const warning = st.warn?.join(' ') || '';
  let copy = st.text;
  const special = st.id === 'o.intro';
  if (special) {
    copy = (arms === 'assembled' ? 'Start with two assembled arms.' : 'Start with the loose parts for both arms.') +
      (variant === 'cart' ? ' Build the mobile version on a RÅSKOG cart.' : ' Set up the drive modules on a bench without a cart.');
  }
  let tip = spokenTips.includes(st.id) ? st.tips?.[0] : '';
  if (special) tip = 'Use this unofficial guide alongside the official video. Verify every flagged fit against your own hardware.';
  if (st.id === 'p.ids' && arms === 'assembled') tip = st.tips?.[0];
  const lines = [
    ...(special ? ['This is the XLeRobot two-wheel assembly guide, version 0.4.0.'] : []),
    ...(warning && safetyFirst.test(st.id) ? [warning] : []),
    copy,
    ...(tip ? [tip] : []),
    ...(warning && !safetyFirst.test(st.id) ? [warning] : []),
  ];
  const steps = st.timed.map(({ act, start, end, setId }) => ({
    type: act.do, a: start / st.duration, b: end / st.duration,
    frame: act.frame, parts: act.parts, from: act.fromAnchor, id: act.id,
    hover: act.hover, offset: act.from || act.fromAnchor || act.fromLocal || act.radial,
    fixing: setId ? fixings.findIndex((v) => v.setId === setId) : null,
    ...(act.do === 'place' ? { names: [].concat(act.parts).map((p) => describe(p).name) } : {}),
  }));
  return { key, id: st.id, index: st.index, count: tl.steps.length, title: st.title, chapter: ch.title,
    chapterId: st.chapter, chapterIndex: st.chapterIndex, chapterCount: tl.chapters.length,
    chapterStep: st.indexInChapter, group: st.group || '', chapterLength: ch.count, number:
    `${st.chapterIndex+1}.${String(st.indexInChapter+1).padStart(2,'0')}`,
    copy, warning, tip, lines, hardware, source: st.source, verify: !!source?.check,
    still: st.stillU, duration: st.duration, steps, fixings };
}

for (const spec of BUILDS) {
  const ctx = { ...spec, ...compile(assets, spec.variant, spec.arms) };
  for (const group of partsCatalogue(ctx.robot, ctx.tl)) for (const item of group.items) {
    if (!catalogue.has(item.file)) catalogue.set(item.file, { ...item, key: spec.key });
  }
  const filename = (spec.variant === 'cart' ? 'with-cart' : 'kit-only') + (spec.arms === 'assembled' ? '-assembled-arms' : '');
  productions[spec.key] = { ...spec, filename, label: VARIANTS[spec.variant].short + ' · ' + ARMS[spec.arms].short,
    chapters: ctx.tl.chapters, steps: ctx.tl.steps.map((st) => script(ctx, st)) };
}
const destination = process.argv[2] || 'build/studio/script.json';
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, JSON.stringify({ productions, catalogue: [...catalogue.values()] }, null, 2));
