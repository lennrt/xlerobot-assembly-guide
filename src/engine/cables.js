// Cables are splines between sockets, with strain reliefs and waypoints
// attached to the relevant moving links. Dimensions here are illustrative.
import * as THREE from '../../vendor/three/three.module.min.js';
import { box, cyl, merge, mk, place } from '../models/util.js';

const RADIAL = 12;
const V = (...v) => new THREE.Vector3(...v);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const NO_PLUG = new Set(['up', 'dcOut']);

// Origin at the connector mouth. Local Z is the exit direction of the cable.
// The housings cover the pins in the CAD. No pinout is inferred from colours.
function connector(wp, materials) {
  if (NO_PLUG.has(wp.port)) return null;
  const motor = wp.a?.includes(':socket');
  const camera = wp.a?.endsWith(':usb');
  const servo = wp.port?.startsWith('servo');
  const barrel = wp.port === 'dcJack';
  const small = wp.port === 'usbC';
  const forward = (motor || camera) ? V(0, 0, -1) : (barrel || small) ? V(-1, 0, 0) : wp.port?.startsWith('p') ? Z : X;
  const width = motor ? Y : forward.z ? X : Z;
  const basis = new THREE.Matrix4().makeBasis(width, V().crossVectors(forward, width), forward);
  const [w, h, d] = motor ? [8, 4.35, 6.9] : camera ? [8.8, 3.9, 5.2] : servo ? [7.5, 5.4, 6.6]
    : small ? [9, 4.1, 11] : barrel ? [9, 9, 19] : [13.6, 6.7, 16];
  const type = motor || camera || servo ? 'plasticWhite' : 'plasticBlack';
  const body = barrel ? cyl(0.0045, 0.0045, 0.0195, 22, 'z') : box(w / 1000, h / 1000, (d + 0.5) / 1000, 0.00065);
  const neck = cyl(Math.min(h * 0.00044, 0.003), Math.min(h * 0.0004, 0.0024), 0.0026, 14, 'z');
  const mesh = mk(merge([place(body, 0, 0, (d - 0.5) / 2000), place(neck, 0, 0, d / 1000 + 0.001)]), materials.get(type), 'plug');
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  return { mesh, basis, length: (d + 1) / 1000, forward };
}

export class Cables {
  constructor({ rig, materials, defs }) {
    this.rig = rig;
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'cables';
    this.items = new Map();
    this.rest = new Map();
    for (const id of rig.frameOrder) {
      const { parent, home } = rig.robot.frames[id];
      this.rest.set(id, parent ? this.rest.get(parent).clone().multiply(home) : new THREE.Matrix4());
    }
    for (const def of defs) this.add(def);
  }

  add(def) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.materials.get(def.material || 'cableBlack'));
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.name = 'cable:' + def.id;
    this.group.add(mesh);
    const plugs = [def.pts[0], def.pts.at(-1)].map((wp) => connector(wp, this.materials));
    for (const plug of plugs) if (plug) this.group.add(plug.mesh);
    this.items.set(def.id, { def, mesh, plugs, base: mesh.material, glow: null, key: '', length: 0 });
  }

  _resolve(wp, plug) {
    let p, m, frame;
    if (wp.a) {
      const an = this.rig.robot.anchors[wp.a];
      if (!an) throw new Error('Unknown cable anchor ' + wp.a);
      frame = an.frame;
      const item = this.rig.items.get(wp.a.split(':')[0]);
      m = item.object.matrix;
      p = an.pos.clone().applyMatrix4(item.part.local.clone().invert()).applyMatrix4(m);
    } else if (wp.part) {
      const item = this.rig.items.get(wp.part);
      if (!item?.object.visible) return null;
      const local = item.object.userData.anchors?.[wp.port];
      if (!local) throw new Error('Unknown cable port ' + wp.part + '.' + wp.port);
      frame = item.part.frame;
      m = item.object.matrix;
      p = local.clone().applyMatrix4(m);
    } else if (wp.frame) {
      frame = wp.frame;
      p = V(...wp.p).applyMatrix4(this.rig.frameWorld.get(frame));
    } else throw new Error('Invalid cable waypoint');

    if (wp.delta) {
      // Deltas are in neutral cart axes in mm. Rotate them with the socket
      // so a service loop stays on its link while that joint is moving.
      const local = V(...wp.delta).applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.rest.get(frame)).transpose());
      p.addScaledVector(local.applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.rig.frameWorld.get(frame))), 0.001);
    }
    if (plug) {
      plug.mesh.matrix.extractRotation(m).multiply(plug.basis).setPosition(p);
      plug.mesh.matrixWorldNeedsUpdate = true;
      p.addScaledVector(plug.forward.clone().transformDirection(m), plug.length);
    }
    return p;
  }

  evaluate(S) {
    for (const it of this.items.values()) {
      const draw = S.get(`c.${it.def.id}.draw`) || 0;
      const active = draw > 0.001 && (S.get('x.explode') || 0) <= 0.04;
      const first = it.def.pts[0];
      // The free end on the parts mat becomes the routed lead. A moulded
      // USB plug or barrel connector must never have a wire leaving its tip.
      if (NO_PLUG.has(first.port)) {
        for (const o of this.rig.items.get(first.part).object.children) if (o.userData.looseLead) o.visible = !active;
      }
      for (const p of it.plugs) if (p) p.mesh.visible = false;
      it.mesh.visible = false;
      if (!active) continue;
      let pts;
      if (S.get('x.singleLead') === it.def.id) {
        const plug = it.plugs[1];
        const loose = V(-.049, .004, -.015);
        plug.mesh.matrix.copy(plug.basis).setPosition(loose);
        plug.mesh.matrixWorldNeedsUpdate = true;
        const socket = this._resolve(it.def.pts[0], it.plugs[0]);
        pts = [loose.clone().addScaledVector(plug.forward, plug.length), V(-.029,.003,-.014),
          V(-.024,.002,.029), V(-.006,.002,.041), V(.015,.004,.037),
          socket.clone().add(V(0, -.003, .013)), socket].reverse();
      } else {
        pts = it.def.pts.map((wp, i, a) => this._resolve(wp, i === 0 ? it.plugs[0] : i === a.length - 1 ? it.plugs[1] : null));
      }
      if (pts.some((p) => !p) || pts.length < 2) continue;
      if (S.get('x.isolate') && it.def.id === 'H.c7') {
        const start = pts[0], end = pts.at(-1);
        pts = [start, start.clone().add(V(0.014, 0, 0.002)), V(0, 0.005, 0.032),
          end.clone().add(V(-0.005, 0, 0.016)), end];
      }
      const reverse = S.get('x.unplugGripper') && /^[LR]\.c6$/.test(it.def.id);
      if (it.plugs[0]) it.plugs[0].mesh.visible = !reverse || draw >= .999;
      if (it.plugs[1]) it.plugs[1].mesh.visible = reverse || draw >= .999;
      let key = '';
      for (const p of pts) key += `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)};`;
      if (key !== it.key) {
        it.key = key;
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        curve.arcLengthDivisions = Math.max(200, pts.length * 32);
        const len = curve.getLength();
        const segs = Math.max(20, pts.length * 8, Math.min(512, Math.ceil(len / 0.003)));
        it.mesh.geometry.dispose();
        it.mesh.geometry = new THREE.TubeGeometry(curve, segs, it.def.r || 0.0016, RADIAL, false);
        it.segs = segs;
        it.length = len;
      }
      it.mesh.visible = true;
      const hl = S.get(`c.${it.def.id}.hl`) || 0;
      if (hl > 0.01) {
        if (!it.glow) it.glow = it.base.clone();
        const accent = this.rig.accent;
        it.glow.color.copy(it.base.color).lerp(accent, 0.9 * hl);
        it.glow.emissive.copy(accent);
        it.glow.emissiveIntensity = 0.35 * hl;
        it.mesh.material = it.glow;
      } else it.mesh.material = it.base;
      const visible = Math.max(1, draw >= .999 ? it.segs : Math.floor(it.segs * draw));
      it.mesh.geometry.setDrawRange((reverse ? it.segs - visible : 0) * RADIAL * 6, visible * RADIAL * 6);
    }
  }
}
