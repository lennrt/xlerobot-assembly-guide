// Plain-data summaries of a compiled build, shared by the page (src/main.js) and the
// command-line tools: what a step or a chapter consumes. No drawing, no DOM.
import { describe, FASTENERS, ASSEMBLIES, cableKind, JOINT_NAMES, MOTOR_PLAN } from './kit.js';

// [[screw size or other hardware, count], ...] for one step of one build option
export function stepHardware(step, variant) {
  const counts = new Map();
  for (const a of step.actions || []) {
    if (a.do === 'screws' && (!a.variants || a.variants.includes(variant))) counts.set(a.kind, (counts.get(a.kind) || 0) + [].concat(a.at).length);
  }
  for (const [k, n] of step.hardware || []) counts.set(k, (counts.get(k) || 0) + n);
  return [...counts];
}

export const fastenerName = (kind) => FASTENERS[kind]?.name || kind;

// The label written on a motor: L1..L6, R1..R6, H7, H8, W9, W10.
export const motorLabel = (part) => ('LRH'.includes(part.id[0]) ? part.id[0] : 'W') + part.servoNum;

// What each chapter needs, so it can be gathered before starting: the parts that leave the
// layout in it, the sub-assemblies built earlier that it brings in, and its screws, cables
// and tools. One entry per chapter; null for chapters that need nothing listed.
export function chapterNeeds(tl, robot, variant) {
  return tl.chapters.map((ch) => {
    if (ch.overview || ch.id === 'prep') return null;
    const steps = tl.steps.slice(ch.first, ch.first + ch.count);
    const parts = new Map();
    const motors = [];
    let horns = 0;
    for (const st of steps) for (const id of st.placed) {
      const p = robot.parts[id];
      if (p.kind === 'horn') horns++;
      else if (p.kind === 'servo') motors.push(motorLabel(p));
      else { const name = describe(id).name; parts.set(name, (parts.get(name) || 0) + 1); }
    }
    const screws = new Map();
    for (const st of steps) for (const [k, n] of stepHardware(st, variant)) screws.set(fastenerName(k), (screws.get(fastenerName(k)) || 0) + n);
    const tools = new Set();
    for (const st of steps) for (const [k] of stepHardware(st, variant)) if (FASTENERS[k]?.tool) tools.add(FASTENERS[k].tool);
    const cables = new Map();
    for (const id of new Set(steps.flatMap((st) => st.touched))) {
      if (tl.initialState.get(`c.${id.slice(6)}.draw`) === 1) continue;
      const kind = id.startsWith('cable:') ? cableKind(id.slice(6)) : null;
      if (kind) cables.set(kind, (cables.get(kind) || 0) + 1);
    }
    const brought = [...new Set(steps.flatMap((st) => st.attached))].filter((f) => ASSEMBLIES[f]);
    const came = (f) => !!tl.prebuilt?.frames.has(f); // not built in this guide: it came assembled
    const built = brought.filter((f) => !came(f)).map((f) => ASSEMBLIES[f]);
    const assembled = brought.filter(came).map((f) => ASSEMBLIES[f]);
    const needs = { built, assembled, motors, horns, parts: [...parts], screws: [...screws], cables: [...cables], tools: [...tools] };
    return built.length || assembled.length || motors.length || horns || parts.size || screws.size || cables.size ? needs : null;
  });
}

// Every distinct part of a build option, grouped the way a builder meets them, with how many
// there are. Identical parts (the two arms, the sixteen motors) appear once. `id` is one part
// that stands for the entry; `file` names its picture in docs/parts/.
export function partsCatalogue(robot, tl) {
  const active = tl.helpers.partActive;
  const pre = tl.prebuilt?.parts || new Set(); // parts inside something that came assembled
  const ids = Object.keys(robot.parts).filter((id) => active.has(id) && !pre.has(id));
  const kind = (id) => (['servo', 'horn'].includes(robot.parts[id].kind) ? robot.parts[id].kind : null);
  const sections = [
    { title: 'Motors and horns', ids: ids.filter((id) => kind(id) === 'servo' || kind(id) === 'horn') },
    { title: 'Arm parts', note: pre.size ? 'To fit to the assembled arms: two of each.' : 'The two arms are identical, so there are two of each.', ids: ids.filter((id) => /^[LR]\./.test(id) && !kind(id)) },
    { title: 'Base, neck and head', ids: ids.filter((id) => /^[TH]\./.test(id) && !kind(id)) },
    { title: 'Drive wheels', ids: ids.filter((id) => /^W[LR]\./.test(id) && !kind(id)) },
    { title: 'Power', ids: ids.filter((id) => id.startsWith('P.')) },
    { title: 'Computer', supplied: true, ids: ids.filter((id) => id.startsWith('E.')) },
    { title: 'Tools', supplied: true, ids: ids.filter((id) => id.startsWith('X.')) },
    { title: 'IKEA RÅSKOG cart', supplied: true, ids: ids.filter((id) => id.startsWith('C.')) },
  ];
  const generic = (id) => {
    if (kind(id) === 'servo') return { name: 'Motor (STS3215)', note: 'Serial bus servo. Check its voltage, gearing and assigned ID before installation.' };
    if (kind(id) === 'horn') return id.endsWith('.hd')
      ? { name: 'Drive horn', note: 'Brass disc for the splined output shaft, held by one M3×6 screw. One per motor.' }
      : { name: 'Idler horn', note: 'Free-turning disc for the back of a motor. No screw. Not every motor gets one.' };
    const d = describe(id);
    return { name: d.name.replace(/ · (left|right) arm$/, ''), note: d.note };
  };
  const out = [];
  if ([...pre].some((id) => id.startsWith('L.'))) {
    // an arm that came assembled is one part: shown whole, with everything that is inside it
    const inside = [...pre].filter((id) => id.startsWith('L.'));
    out.push({ title: 'Arms', supplied: false, items: [{ id: 'L.base', ids: inside, name: 'SO-101 arm (assembled)', note: 'Six motors, their cables and a control board, already put together. The two arms are the same.', qty: 2, file: 'so-101-arm-assembled.jpg' }] });
  }
  for (const sec of sections) {
    const items = new Map();
    for (const id of sec.ids) {
      const g = generic(id);
      if (!items.has(g.name)) items.set(g.name, { id, name: g.name, note: g.note, qty: 0, file: `${g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.jpg` });
      items.get(g.name).qty++;
    }
    // in the order the build first uses them; parts it never fits (tools, spares) keep their place at the end
    const when = (it) => tl.placedAt.get(it.id) ?? Infinity;
    const list = [...items.values()].sort((x, y) => when(x) - when(y));
    if (list.length) out.push({ title: sec.title, note: sec.note, supplied: !!sec.supplied, items: list });
  }
  return out;
}

// Read the ID list from the model so a wheel on the opposite side of its
// controller stays on the correct checklist.
export function motorChecklist(robot, tl) {
  return MOTOR_PLAN.map(({ title }, i) => ({
    title,
    motors: Object.values(robot.parts)
      .filter((p) => p.kind === 'servo' && p.bus === i + 1 && tl.helpers.partActive.has(p.id))
      .sort((a, b) => a.servoNum - b.servoNum)
      .map((p) => ({
        label: motorLabel(p), id: p.servoNum, joint: JOINT_NAMES[p.servoNum],
        installed: tl.prebuilt?.parts.has(p.id) || false,
      })),
  }));
}
