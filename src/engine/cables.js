// Cables are tubes swept along a spline through waypoints that live in different frames
// (a servo socket, a board connector, a point on the cart). They are rebuilt only when their
// endpoints move, and "drawn" along their length by the timeline channel c.<id>.draw.
import * as THREE from '../../vendor/three/three.module.min.js';

const RADIAL = 6;

export class Cables {
  constructor({ rig, materials, defs }) {
    this.rig = rig;
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'cables';
    this.items = new Map();
    for (const def of defs) this.add(def);
  }

  add(def) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.materials.get(def.material || 'cableBlack'));
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.name = 'cable:' + def.id;
    this.group.add(mesh);
    this.items.set(def.id, { def, mesh, base: mesh.material, glow: null, key: '', points: [], length: 0 });
  }

  _resolve(wp, out) {
    const rig = this.rig;
    if (wp.a) {
      const an = rig.robot.anchors[wp.a];
      if (!an) return false;
      const fw = rig.frameWorld.get(an.frame);
      const p = an.pos.clone().addScaledVector(an.dir, -(wp.out || 0)).applyMatrix4(fw);
      // riders: follow a hovering carrier part if the anchor belongs to one
      out.push(p);
      return true;
    }
    if (wp.part) {
      const item = rig.items.get(wp.part);
      if (!item || !item.object.visible) return false;
      const local = item.object.userData.anchors?.[wp.port];
      const p = (local ? local.clone() : new THREE.Vector3());
      if (wp.lift) p.y += wp.lift;
      if (wp.offset) p.add(new THREE.Vector3(...wp.offset));
      out.push(p.applyMatrix4(item.object.matrix));
      return true;
    }
    if (wp.frame) {
      const fw = rig.frameWorld.get(wp.frame);
      out.push(new THREE.Vector3(...wp.p).applyMatrix4(fw));
      return true;
    }
    return false;
  }

  evaluate(S) {
    for (const it of this.items.values()) {
      const draw = S.get(`c.${it.def.id}.draw`) || 0;
      // cables would stretch across the gaps of the exploded view, so they are hidden there
      if (draw <= 0.001 || (S.get('x.explode') || 0) > 0.04) { it.mesh.visible = false; continue; }
      const pts = [];
      let ok = true;
      for (const wp of it.def.pts) if (!this._resolve(wp, pts)) { ok = false; break; }
      if (!ok || pts.length < 2) { it.mesh.visible = false; continue; }
      // add sag between distant consecutive points
      const path = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const d = a.distanceTo(b);
        const sag = it.def.sag ?? 0.12;
        if (d > 0.07 && sag > 0) {
          const mid = a.clone().lerp(b, 0.5);
          mid.y = Math.max(0.004, mid.y - d * sag);
          path.push(mid);
        }
        path.push(b);
      }
      let key = '';
      for (const p of path) key += `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)};`;
      if (key !== it.key) {
        it.key = key;
        const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
        const len = curve.getLength();
        const segs = Math.max(12, Math.min(160, Math.round(len / 0.008)));
        it.mesh.geometry.dispose();
        it.mesh.geometry = new THREE.TubeGeometry(curve, segs, it.def.r || 0.0016, RADIAL, false);
        it.segs = segs;
        it.length = len;
      }
      it.mesh.visible = true;
      // the cable a step is connecting glows in the highlight colour, like the parts it adds
      const hl = S.get(`c.${it.def.id}.hl`) || 0;
      if (hl > 0.01) {
        if (!it.glow) it.glow = it.base.clone();
        const accent = this.rig.accent;
        it.glow.color.copy(it.base.color).lerp(accent, 0.75 * hl);
        it.glow.emissive.copy(accent);
        it.glow.emissiveIntensity = 0.55 * hl;
        it.mesh.material = it.glow;
      } else it.mesh.material = it.base;
      const total = it.segs * RADIAL * 6;
      it.mesh.geometry.setDrawRange(0, Math.max(6, Math.floor((total * Math.min(1, draw)) / (RADIAL * 6)) * RADIAL * 6));
    }
  }
}
