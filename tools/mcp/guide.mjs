// Build the same timeline as the viewer. Keep only the bench reference data,
// so browsing another build doesn't keep a second live 3D rig around.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDS, ROOT, compile, loadAssets } from '../lib/build.mjs';
import { FASTENERS, KIT, MOTOR_PLAN, SOURCES } from '../../tutorial/kit.js';
import { chapterNeeds, fastenerName, motorChecklist, stepHardware } from '../../tutorial/summary.js';
import { visibleShots } from '../../src/engine/workbench.js';

export const keys = BUILDS.map(b => b.key);
const guides = new Map();
let assets;

function illustration({ key, variant }, id) {
  // Assembled builds only have their own pictures where the shot differs.
  const file = id.replace(/[^A-Za-z0-9]+/g, '-') + '.jpg';
  const own = `docs/steps/${key}/${file}`;
  return existsSync(join(ROOT, own)) ? own : `docs/steps/${variant}/${file}`;
}

function buildGuide(build) {
  const { key, variant, arms } = build;
  const { robot, tl } = compile(assets ??= loadAssets(), variant, arms);
  const needs = chapterNeeds(tl, robot, variant);
  const chapters = tl.chapters.map(({ id, title, summary, first, count, overview, optional }, i) => ({
    id, title, summary, first, count, overview, ...(optional && { optional }), gather: needs[i],
  }));
  const kit = {
    inTheKit: arms === 'assembled' ? [KIT.armsAssembled, ...KIT.inTheKit.slice(1)] : KIT.inTheKit,
    youSupply: KIT.youSupply.filter(([name]) => variant === 'cart' || !name.includes('RÅSKOG')),
  };
  const steps = tl.steps.map(s => {
    const { id, title, chapter, overview, text, warn = [], tips = [], group } = s;
    const number = `${s.chapterIndex + 1}.${String(s.indexInChapter + 1).padStart(2, '0')}`;
    const hardware = stepHardware(s, variant).map(([kind, count]) => ({
      name: fastenerName(kind), count, ...FASTENERS[kind],
    }));
    const reference = SOURCES[s.source];
    const source = reference ? {
      key: s.source, check: false, href: 'docs/assumptions.md', ...reference,
    } : null;
    const views = visibleShots(key, id).map(({ title, note, range }, i) => ({
      number: i + 1, title, ...(note && { note }), animated: !!range,
    }));
    const step = {
      id, number, title, chapter, chapterTitle: chapters[s.chapterIndex].title, overview,
      ...(group && { group }), text, warnings: warn, tips, hardware, source,
      illustration: illustration(build, id), views,
    };
    if (s.table === 'kit') step.table = kit;
    if (s.table === 'motors') step.table = { boards: MOTOR_PLAN };
    if (s.widget === 'ids') step.table = { checklist: motorChecklist(robot, tl) };
    return step;
  });
  return { ...build, chapters, steps };
}

export function getGuide(key) {
  const build = BUILDS.find(b => b.key === key);
  if (!build) throw new Error(`Unknown build. Choose one of ${keys.join(', ')}.`);
  if (!guides.has(key)) guides.set(key, buildGuide(build));
  return guides.get(key);
}

// Match both printed dimensions and what someone can type on a phone.
function words(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/['’]s\b/g, '').replace(/\b(m\d+)\s*[×x]\s*(\d+)/g, '$1 $1x$2')
    .replace(/(\d)(mm|v)\b/g, '$1 $2').replace(/\b(id|motor|arm|hole|screw|wheel|camera)s\b/g, '$1')
    .match(/m\d+x\d+|[a-z]+\d*|\d+(?:\.\d+)?/g) || [];
}

function searchScore(step, terms) {
  const title = words(step.title);
  const details = words([step.chapterTitle, step.group, step.table?.boards && 'motor IDs',
    ...step.hardware.map(h => h.name), ...step.views.map(v => [v.title, v.note])].join(' '));
  const body = words([step.text, ...step.warnings, ...step.tips,
    ...step.hardware.map(h => [h.tool, h.note]), JSON.stringify(step.table)].join(' '));
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 5;
    else if (details.includes(term)) score += 3;
    else if (body.includes(term)) score += 1;
    else return 0;
  }
  return score;
}

export function searchSteps(guide, query, limit = 6) {
  const terms = [...new Set(words(query))];
  if (!terms.length) return [];
  const q = query.trim().toLowerCase();
  const exact = guide.steps.find(s => s.id.toLowerCase() === q || s.number === q);
  const results = exact ? [exact] : guide.steps.map(step => ({ step, score: searchScore(step, terms) }))
    .filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(hit => hit.step);
  return results.slice(0, limit).map(({ id, number, title, chapter, chapterTitle, source }) =>
    ({ id, number, title, chapter, chapterTitle, check: !!source?.check }));
}
