// A second view for each real fastening operation. Work from the evaluated
// screw transform so loose motors, lifted jaws and inverted carts all work.
import * as T from '../../vendor/three/three.module.min.js';
import { shotState, fitCamera } from './director.js';
import { SCREWS } from '../models/dims.js';
import { fastenerName } from '../../tutorial/summary.js';

const V = (...v) => new T.Vector3(...v);
const up = V(0, 1, 0);
export function fixingViews(ctx, i) {
  const st = ctx.tl.steps[i];
  const result = [];
  for (const { act, start, end, setId } of st.timed) {
    if (!setId) continue;
    const set = ctx.rig.screwSets.get(setId);
    const a = set.anchors[0];
    const nut = SCREWS[set.kind][4] === 'nut';
    const remove = act.do === 'removeScrews';
    const refit = act.do === 'refitScrews';
    const face = set.kind === 'clipNut' ? 'Lower tray hidden'
      : set.kind === 'M3shell' ? (a.endsWith('0') ? 'Right flange' : 'Left flange')
      : /driveRing|:drive\d|caseTop/.test(a) ? 'Drive side'
      : /idlerRing|:idler\d|caseBottom/.test(a) ? 'Reverse side'
      : a.includes(':driveCentre') ? 'Centre screw'
      : /:side[01]/.test(a) ? (a.endsWith('0') ? 'First side' : 'Other side')
      : /^.[.]camMount:nut/.test(a) ? 'Inside the jaw'
      : /:nut[0-3]$/.test(a) && st.id === 't.tables' ? (a[0] === 'L' ? 'Left disc' : 'Right disc')
      : nut ? 'Nut side' : 'Screw side';
    const action = remove ? 'Remove' : refit ? 'Refit' : nut ? 'Seat' : 'Fit';
    const count = set.anchors.length;
    const label = fastenerName(set.kind);
    result.push({ stepId: st.id, setId, face, action, count, label, nut, remove, refit, anchor: a,
      start: start / st.duration, end: end / st.duration, seated: (remove ? start : end) / st.duration });
  }
  return result;
}

export function fixingPoints(ctx, i, view) {
  const set = ctx.rig.screwSets.get(view.setId);
  const { geometry } = ctx.rig.screwMeshes.get(set.kind);
  const [, len, diam, height] = SCREWS[set.kind];
  const S = shotState(ctx, i, view.seated);
  ctx.rig.evaluate(S);
  const mesh = ctx.rig.screwMeshes.get(set.kind);
  const m = new T.Matrix4();
  const points = [], heads = [];
  const span = view.nut ? 0.013 + len : len + 0.017;
  const axis = V();
  const r = diam * 0.53;
  for (let j = 0; j < set.anchors.length; ++j) {
    mesh.getMatrixAt(set.base + j, m);
    if (Math.abs(m.determinant()) < 0.9) throw new Error('Missing fastener ' + view.setId);
    const n = up.clone().transformDirection(m);
    const head = V(0, Math.max(geometry.boundingBox.max.y, height), 0).applyMatrix4(m);
    const base = V().setFromMatrixPosition(m);
    axis.add(n);
    heads.push({ n, head, base });
    for (const x of [-r, r]) for (const y of [-0.003, height + span]) for (const z of [-r, r]) {
      points.push(V(x, y, z).applyMatrix4(m));
    }
  }
  return { axis: axis.normalize(), heads, points };
}

// The default oblique view exposes both the travel and the head. For recessed
// bolts use the more nearly axial view indicated by the clearance test.
const angles = {
  'L.s1:caseTop0': [0, 1, 0.17],
  'L.s1:caseBottom0': [-0.07, -1, 0.18],
  'L.s2:caseTop0': [-1, -0.16, 0.04],
  'L.s2:caseBottom0': [1, 0.22, 0.08],
  'L.s3:caseTop0': [-1, 0, 0.18],
  'L.s3:caseBottom0': [1, 0.08, -0.21],
  'L.s4:caseTop0': [-1, -0.15, 0],
  'L.s4:caseBottom0': [1, 0, 0.18],
  'H.s8:caseBottom0': [-1, -0.21, 0],
  'H.bracket:drive0': [1, 0, -0.15],
  'H.bracket:idler0': [-1, 0, -0.15],
  'L.camMount:nut0': [-0.905, 0.124, 0.407],
  'L.camMount:bolt0': [0.847, 0.324, 0.423],
  // Assembled arms are already turned out on their stands.
  'a.nutsL': [-0.979, 0.144, 0.147],
  'a.nutsR': [-0.757, 0.032, 0.653],
  'a.mountL': [0.705, 0.281, 0.651],
  'a.mountR': [0.938, 0.331, 0.103],
  'H.cam:screw0': [0, -0.29, 1],
  'top:centre0': [-0.33, 1, 0.1],
  'top:centre3': [0.33, 1, 0.1],
  'top:centre0Nut': [0, -1, -0.5],
  'top:neck0': [0, 1, 0.29],
  'top:neck0Nut': [-0.025, -1, 0.075],
  'head:neck0': [0, 1, -1.7],
  'head:nut0': [-0.576, -0.419, 0.702],
  'L:nut0': [0, -1, 0.19],
  'tableL:lock0': [-0.275, -1, -0.50],
  'tableR:lock0': [0.275, -1, -0.50],
  'L:foot0': [0, 1, -0.42],
  'WL:hub0': [1, 0.255, 0.05],
  'WR:hub0': [-1, 0.255, 0.05],
  'WL:cap0': [1, 0.23, 0],
  'WR:cap0': [-1, 0.23, 0],
};
export function fixingAngle(view, axis) {
  const key = view.anchor.replace(/^R[.:]/, (m) => 'L' + m[1]);
  const custom = (key.startsWith('L.camMount:') && angles[view.stepId]) || angles[key];
  if (custom) return custom;
  if (key.includes('.s6:case')) return axis.clone().addScaledVector(up, Math.sign(axis.x) * 0.21).toArray();
  if (/\.(s2|s3|s4):.*Ring/.test(key)) return axis.clone().add(V(0, 0.07, 0.19)).toArray();
  const tangent = Math.abs(axis.y) > 0.8 ? V(0.34, 0, 0.54)
    : Math.abs(axis.x) > 0.8 ? V(0, 0.45, 0.37) : V(0.47, 0.38, 0);
  return axis.clone().add(tangent).normalize().toArray();
}

export function fixingCamera(ctx, i, index, opt) {
  const view = fixingViews(ctx, i)[index];
  if (!view) throw new Error('Unknown fastening view ' + ctx.tl.steps[i].id + '/' + index);
  const { points, axis } = fixingPoints(ctx, i, view);
  return fitCamera(points, opt.view || fixingAngle(view, axis), {
    minimum: view.count === 1 ? 0.047 : view.count === 2 ? 0.055 : 0.052, pad: 1.22, ...opt,
  });
}

// Reference measurements use the unmodified loose parts. Return points in
// the current pose so the annotations follow a user orbiting the assembly.
export function clampPitches({ rig }) {
  return ['WL.clip', 'WL.mount'].map((id, i) => {
    const item = rig.items.get(id);
    const { mesh } = item.part;
    const { center, half } = rig.assets.meshes.get(mesh);
    const holes = rig.assets.cad.analytic[mesh].cylinders.filter((c) =>
      c.dir[1] > .99 && (i ? c.r === .0017 : c.r < .0025));
    if (holes.length !== 2) throw new Error('Unexpected clamp datum ' + id);
    const points = holes.map((c) => V(...c.foot).sub(center).setY(-half.y).applyMatrix4(item.object.matrix));
    const mm = (points[0].distanceTo(points[1]) * 1000).toFixed(1);
    return { id, label: (i ? 'Mount' : 'Clip') + ' · ' + mm + ' mm', points };
  });
}

export function jumperPoint({ rig }, id = 'L.board') {
  const board = rig.items.get(id).object;
  const jumpers = board.getObjectByName('jumpers');
  const { geometry } = jumpers;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const p = geometry.boundingBox.getCenter(V());
  p.y = geometry.boundingBox.max.y;
  return p.applyMatrix4(jumpers.matrix).applyMatrix4(board.matrix);
}
