// One shared cursor per build. Nothing is written unless the host sets XLE_MCP_STATE.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getGuide, keys } from './guide.mjs';

export const buildKey = z.enum(keys);
export const status = z.enum(['open', 'blocked', 'done']);
export const note = z.string().trim().max(1000);
const position = {
  step: z.string().min(1).max(90),
  view: z.number().int().positive().nullable(),
};
const change = z.strictObject({
  revision: z.number().int().nonnegative(), build: buildKey, ...position,
  checked: z.record(z.string(), z.boolean()).optional(),
});
const savedState = z.strictObject({
  version: z.literal(1), build: buildKey,
  builds: z.partialRecord(buildKey, z.strictObject({
    ...position, records: z.record(z.string(), z.strictObject({ status, note })),
  })),
});

function resolveStep(guide, name) {
  const step = guide.steps.find(s => s.id === name || s.number === name);
  if (!step) throw new Error(`Step "${name}" is not in ${guide.key}. Use search_steps for this build or check the arm option.`);
  return step;
}

function requireWork(guide, id) {
  const step = resolveStep(guide, id);
  if (step.overview) throw new Error('The overview is for reference. Start the checklist at p.kit.');
  return step;
}

function checkView(step, view) {
  if (view != null && !step.views.some(v => v.number === view)) {
    throw new Error(`${step.id} has ${step.views.length} close-ups. Omit view for the whole step.`);
  }
}

function load(path) {
  try { return readFileSync(path, 'utf8'); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

export function createSession(path) {
  let previous = path ? load(path) : null;
  let state = previous === null ? { version: 1, build: 'cart', builds: {} }
    : savedState.parse(JSON.parse(previous));
  for (const [key, item] of Object.entries(state.builds)) {
    const guide = getGuide(key);
    checkView(resolveStep(guide, item.step), item.view);
    for (const id of Object.keys(item.records)) requireWork(guide, id);
  }
  let revision = 0;

  function read(key = state.build) {
    return state.builds[key] ?? { step: 'o.intro', view: null, records: {} };
  }

  function save(key, item, active = key) {
    const next = { ...state, build: active, builds: { ...state.builds, [key]: item } };
    if (path) {
      const text = JSON.stringify(next, null, 2) + '\n';
      if (text === previous) return;
      if (load(path) !== previous) throw new Error('The progress file changed in another session. Restart to load it.');
      const temp = path + '.' + randomUUID() + '.tmp';
      writeFileSync(temp, text, { mode: 0o600, flag: 'wx' });
      renameSync(temp, path);
      previous = text;
    }
    state = next;
    revision++;
  }

  function lookup(key = state.build, name) {
    const guide = getGuide(key);
    const current = read(key);
    const step = resolveStep(guide, name ?? current.step);
    const index = guide.steps.indexOf(step);
    const neighbor = offset => guide.steps[index + offset]?.id ?? null;
    const record = current.records[step.id];
    return {
      build: key, step: { ...step, status: step.overview ? null : record?.status ?? 'open', note: record?.note ?? '' },
      view: current.step === step.id ? current.view : null,
      previous: neighbor(-1), next: neighbor(1),
    };
  }

  function progress(key = state.build) {
    const { records, step, view } = read(key);
    const work = getGuide(key).steps.filter(s => !s.overview);
    const done = s => records[s.id]?.status === 'done';
    return {
      build: key, step, view, completed: work.filter(done).length, total: work.length,
      firstUnfinished: work.find(s => !done(s))?.id ?? null,
      blocked: work.filter(s => records[s.id]?.status === 'blocked').map(s => s.id),
      savedToDisk: !!path,
    };
  }

  function navigate({ build = state.build, step, move, view = null }) {
    if (step && move) throw new Error('Pass either a step or a move.');
    if (move) {
      step = move === 'unfinished' ? progress(build).firstUnfinished : lookup(build)[move];
      if (!step) throw new Error('No such step remains in this build.');
    }
    const target = lookup(build, step).step;
    checkView(target, view);
    save(build, { ...read(build), step: target.id, view });
    return lookup(build);
  }

  function record({ build, step, status, note }) {
    const { id } = requireWork(getGuide(build), step);
    const item = read(build);
    const update = { status, note: note ?? item.records[id]?.note ?? '' };
    save(build, { ...item, records: { ...item.records, [id]: update } }, state.build);
    return lookup(build, id);
  }

  function sync(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a sync object.');
    if (Object.keys(input).length) {
      const update = change.parse(input);
      if (update.revision === revision) {
        const { build, step, view, checked = {} } = update;
        const guide = getGuide(build);
        const target = resolveStep(guide, step);
        checkView(target, view);
        const records = { ...read(build).records };
        for (const [name, done] of Object.entries(checked)) {
          const { id } = requireWork(guide, name);
          records[id] = { status: done ? 'done' : 'open', note: records[id]?.note ?? '' };
        }
        save(build, { step: target.id, view, records });
      }
    }
    const { step, view, records } = read();
    const completed = Object.keys(records).filter(id => records[id].status === 'done');
    return { revision, build: state.build, step, view, completed };
  }

  return { get build() { return state.build; }, lookup, progress, navigate, record, sync };
}
