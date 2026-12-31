// Measurement leaders are projected from the CAD datums after every orbit.
// They follow the loose reference pair, never the assumed matched assembly.
import { clampPitches, jumperPoint } from './engine/inspection.js';

const clamp = (t, min, max) => Math.max(min, Math.min(max, t));
const colours = ['#09568d', '#9c3c0f'];
const tag = (x, y, text, colour, width, height = 27) =>
  `<rect x="${x - width/2}" y="${y - height/2}" width="${width}" height="${height}" rx="5" style="fill:${colour}"/>
   <text x="${x}" y="${y + .5}" dominant-baseline="middle" text-anchor="middle">${text}</text>`;
function line(points, colour) {
  const d = 'M' + points.map((p) => p.x + ',' + p.y).join('L');
  return `<path d="${d}" style="stroke:#fff;stroke-width:4px"/><path d="${d}" style="stroke:${colour}"/>`;
}
function dot({ x, y }, colour) {
  return `<circle cx="${x}" cy="${y}" r="3.6" style="fill:${colour};stroke:#fff;stroke-width:1.5px"/>`;
}
function pitch(ctx, top, bottom) {
  const { viewer } = ctx, w = viewer.size[0];
  const pair = clampPitches(ctx).map(({ label, points }) => ({ label, points: points.map((p) => viewer.project(p)) }));
  const slots = [];
  const letters = [];
  let drawing = '';
  for (const [i, item] of pair.entries()) {
    const [a, b] = item.points;
    if (!a || !b || [a,b].some(({x,y}) => x < 3 || x > w - 3 || y < 4 || y > viewer.size[1] - 4)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 11) continue;
    const r = clamp(length * .27, 14, 46);
    const side = (i ? -1 : 1) * (dy < 0 ? 1 : -1);
    const shift = ({ x, y }) => ({ x: x - dy * side * r / length, y: y + dx * side * r / length });
    const c = shift(a), d = shift(b);
    const centre = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
    const colour = colours[i];
    const near = c.y < d.y ? c : d;
    const width = i ? 135 : 114;
    const x = clamp(centre.x, width/2 + 6, w - width/2 - 6);
    let y = clamp(near.y - 39, top + 15, bottom - 15);
    if (slots.some((s) => Math.abs(x-s.x) < 133 && Math.abs(y-s.y) < 34)) y += y - top < 50 ? 34 : -34;
    slots.push({ x, y });
    drawing += line([a, c, d, b], colour) + line([near, {x,y}], colour);
    drawing += dot(a, colour) + dot(b, colour);
    letters.push(tag(x, y, item.label, colour, width));
  }
  return drawing + letters.join('');
}

export function guides(ctx) {
  const { detail, index, tl, viewer } = ctx;
  const step = detail?.step || tl.steps[index];
  const mark = detail?.request.mark || ({ 'c.fit': 'pitch', 'p.bus': 'bus', 'p.isolate': 'jumpers' })[step.id];
  if (ctx.bare || !ctx.showLabels || !mark || ctx.selected) return '';
  const [w, h] = viewer.size;
  const top = w < 600 ? 46 : 65;
  const bottom = h - (detail ? (w < 600 ? 62 : 92) : 8);
  if (bottom - top < 45) return '';
  if (mark === 'pitch') return pitch(ctx, top, bottom);
  if (mark === 'jumpers') {
    // Hide the leader when the board is upside down or the user has
    // zoomed into a different part. It points to a component on top.
    if (viewer.camera.position.y <= viewer.controls.target.y) return '';
    const p = viewer.project(jumperPoint(ctx));
    if (!p || p.x < 0 || p.x > w || p.y < top - 5 || p.y > bottom) return '';
    const x = clamp(p.x + (p.x > w * .68 ? -1 : 1) * Math.min(w * .27, 150), 58, w - 58);
    const y = clamp(p.y - 47, top + 16, bottom - 16);
    return line([p, { x, y }], colours[0]) + dot(p, '#e76a16') + tag(x, y, 'Both on B', '#102136', 104);
  }
  if (mark === 'bus') {
    // Keep the legend independent of the orientation of the robot.
    if (w < 308 || h < 245) return '';
    const side = Math.min(w * .245, 87);
    return ['Left · 1–6 + 7, 8', 'Right · 1–6 + 9, 10'].map((s, i) =>
      tag(w/2 + side*(i ? 1 : -1), bottom-14, s, colours[i], side*2 - 5)).join('');
  }
  if (mark === 'voltage' && w > 305) return tag(w/2, bottom-14, 'Keep 12 V away from 7.4 V motors', colours[1], 264);
  return '';
}
