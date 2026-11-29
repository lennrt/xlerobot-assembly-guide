// Plain-data summaries of a compiled build, shared by the page (src/main.js) and the
// command-line tools: what a step or a chapter consumes. No drawing, no DOM.
import { describe, FASTENERS, ASSEMBLIES, cableKind } from './kit.js';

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
    for (const st of steps) for (const id of st.touched) {
      const kind = id.startsWith('cable:') ? cableKind(id.slice(6)) : null;
      if (kind) cables.set(kind, (cables.get(kind) || 0) + 1);
    }
    const built = [...new Set(steps.flatMap((st) => st.attached))].map((f) => ASSEMBLIES[f]).filter(Boolean);
    const needs = { built, motors, horns, parts: [...parts], screws: [...screws], cables: [...cables], tools: [...tools] };
    return built.length || motors.length || horns || parts.size || screws.size || cables.size ? needs : null;
  });
}
