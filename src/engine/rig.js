// Turns the robot description into three.js objects and poses them from a flat "state" of
// channel values. The rig owns no time: timeline.js produces a state for any moment and
// rig.evaluate(state) is a pure function of it, which is what makes seeking (and, later,
// frame-exact video capture) trivial.
import * as THREE from '../../vendor/three/three.module.min.js';
import { frameChain } from './robot.js';
import { makeSupports } from '../models/supports.js';

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _s2 = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _down = new THREE.Vector3(0, -1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const ZERO = new THREE.Vector3(0, 0, 0);

export class Rig {
  constructor({ robot, assets, materials, buildModel, screwGeometry, accent = 0xf2a33a, ghost = 0x2f7de1 }) {
    this.robot = robot;
    this.assets = assets;
    this.materials = materials;
    this.accent = new THREE.Color(accent);
    // "Ghosts": a see-through copy of a part (or of a whole sub-assembly) at the place it is
    // about to be fitted, so the destination is visible before the part gets there.
    this.ghostOn = true;
    this.ghostColor = new THREE.Color(ghost);
    this.ghosts = new Set();
    this._flight = new Map(); // frame id -> { m, alpha } while a sub-assembly travels to its parent
    this._ghostFrame = -1;
    this.root = new THREE.Group();
    this.root.name = 'robot';
    this.supports = makeSupports(materials);
    this.root.add(this.supports);
    this.items = new Map(); // part id -> item
    this.frameWorld = new Map();
    this.frameOrder = [];
    this.screwSets = new Map();
    this.screwMeshes = new Map();
    this.screwGeometry = screwGeometry;
    this.slots = new Map(); // part id -> { p, q } world pose in the parts layout
    this.explodeVec = new Map(); // id (part or frame) -> Vector3 in parent-frame coordinates
    this.tagTextures = new Map();

    // topological frame order
    const seen = new Set();
    const visit = (id) => {
      if (seen.has(id)) return;
      const f = robot.frames[id];
      if (f.parent) visit(f.parent);
      seen.add(id);
      this.frameOrder.push(id);
      this.frameWorld.set(id, new THREE.Matrix4());
    };
    Object.keys(robot.frames).forEach(visit);

    for (const part of Object.values(robot.parts)) this._addPart(part, buildModel);
  }

  _addPart(part, buildModel) {
    let object;
    let size;
    if (part.mesh) {
      const m = this.assets.meshes.get(part.mesh);
      object = new THREE.Mesh(m.geometry, this._material(part.material));
      object.castShadow = true;
      object.receiveShadow = true;
      size = m.half.clone().multiplyScalar(2);
    } else {
      object = buildModel(part.model, this.materials, part.opts || {});
      const box = new THREE.Box3().setFromObject(object);
      size = box.getSize(new THREE.Vector3());
      object.userData.localBox = box;
    }
    object.name = part.id;
    object.matrixAutoUpdate = false;
    object.userData.partId = part.id;
    this.root.add(object);
    const item = { part, object, size, fx: null, base: null, look: { hl: 0, op: 1 }, tag: null };
    this.items.set(part.id, item);
    if (part.kind === 'servo' && part.servoNum) this._addServoTag(item);
    return item;
  }

  // Adds a part that only exists in the parts layout / bench (tools, boxes, loose electronics).
  addLoosePart(part, buildModel) {
    this.robot.parts[part.id] = part;
    return this._addPart(part, buildModel);
  }

  _material(name) {
    if (name === 'camera') return this.materials.get('plasticBlack');
    return this.materials.get(name || 'pla');
  }

  _addServoTag(item) {
    const { part } = item;
    if (typeof document === 'undefined') return; // no canvas outside a browser (tools/check.mjs)
    const text = (part.id.startsWith('L') ? 'L' : part.id.startsWith('R') ? 'R' : part.id.startsWith('H') ? 'H' : 'W') + part.servoNum;
    let tex = this.tagTextures.get(text);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 160;
      const g = c.getContext('2d');
      g.scale(2, 2);
      g.fillStyle = '#fafbfc'; g.fillRect(0, 0, 128, 80);
      g.fillStyle = part.bus === 1 ? '#0085ba' : '#e97425'; g.fillRect(0, 0, 10, 80);
      g.fillStyle = '#0c1a2c'; g.font = '700 49px "Space Grotesk", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 69, 43, 107);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this.tagTextures.set(text, tex);
    }
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = this.assets.meshes.get('servo_body');
    // sticker on both long side faces of the servo (native servo frame: +/-Y faces)
    const group = new THREE.Group();
    // text reads toward the drive horn (+Z of the servo frame) on both faces
    for (const sgn of [1, -1]) {
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.010), mat);
      tag.position.set(-0.004 - m.center.x, sgn * 0.01246 - m.center.y, -0.001 - m.center.z);
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(-sgn, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, sgn, 0));
      tag.quaternion.setFromRotationMatrix(basis);
      tag.userData.isTag = true;
      group.add(tag);
    }
    group.visible = false;
    item.object.add(group);
    item.tag = { group, mat, text };
  }

  ensureScrewSet(set) {
    // set: { id, kind, anchors: [anchorId...], spin }
    if (this.screwSets.has(set.id)) return this.screwSets.get(set.id);
    const s = { ...set, base: 0 };
    this.screwSets.set(set.id, s);
    return s;
  }

  // Called once all screw sets are known (after the timeline is compiled).
  buildScrewMeshes(fastenerDims) {
    for (const m of this.screwMeshes.values()) { this.root.remove(m); m.dispose(); }
    this.screwMeshes.clear();
    const counts = {};
    for (const s of this.screwSets.values()) { s.base = counts[s.kind] || 0; counts[s.kind] = s.base + s.anchors.length; }
    for (const [kind, n] of Object.entries(counts)) {
      const geo = this.screwGeometry(kind);
      const mat = this.materials.get(kind.startsWith('M2') || kind === 'M3 nut' ? 'steel' : 'steelDark').clone();
      // A material is shared by all instances of this size. Vary the colour
      // per screw so one new bolt never lights up the entire finished arm.
      const metal = mat.color.clone();
      mat.color.set(0xffffff);
      mat.metalness = 0.68;
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.name = 'screws:' + kind;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.userData.metal = metal;
      mesh.userData.highlights = new Float32Array(n);
      for (let i = 0; i < n; i++) mesh.setColorAt(i, metal);
      mesh.userData.dims = fastenerDims[kind];
      this.root.add(mesh);
      this.screwMeshes.set(kind, mesh);
    }
  }

  frameMatrix(id) { return this.frameWorld.get(id); }

  // world matrix of a part when fully seated, for the *current* frame poses
  seatedWorld(partId, out = new THREE.Matrix4()) {
    const part = this.robot.parts[partId];
    return out.multiplyMatrices(this.frameWorld.get(part.frame), part.local);
  }

  anchorWorld(anchorId, outPos = new THREE.Vector3(), outDir = new THREE.Vector3()) {
    const a = this.robot.anchors[anchorId];
    if (!a) throw new Error('unknown anchor ' + anchorId);
    const fw = this.frameWorld.get(a.frame);
    outPos.copy(a.pos).applyMatrix4(fw);
    outDir.copy(a.dir).transformDirection(fw);
    return { pos: outPos, dir: outDir };
  }

  // ------------------------------------------------------------------------------- evaluate
  evaluate(S) {
    const ex = S.get('x.explode') || 0;
    const frames = this.robot.frames;
    const ghosting = this.ghostOn && ex <= 0.001 && S.get('x.ghost') !== 0;
    this._flight.clear();
    for (const id of this.frameOrder) {
      const f = frames[id];
      const out = this.frameWorld.get(id);
      if (!f.parent) { out.identity(); continue; }
      const parentW = this.frameWorld.get(f.parent);
      let flight = this._flight.get(f.parent) || null; // a child travels with its parent
      // attached pose = parent * T(explode) * home * Rz(q)
      _m.copy(f.home);
      const ev = this.explodeVec.get(id);
      const off = S.get(`f.${id}.off`);
      const att = S.has(`f.${id}.att`) ? S.get(`f.${id}.att`) : 1;
      if (ev && ex > 0) {
        _m2.makeTranslation(ev.x * ex, ev.y * ex, ev.z * ex);
        _m.premultiply(_m2);
      }
      out.multiplyMatrices(parentW, _m);
      const free = S.get(`f.${id}.free`);
      if (free && att < 1) {
        // Detached frames (a sub-assembly on the bench) travel from their free world pose to
        // the attached pose. With an approach offset the move is split in two: fly to the
        // offset position, then slide straight in along the offset.
        out.decompose(_p, _q, _s2); // attached pose
        if (off) {
          _p2.copy(off).transformDirection(parentW).multiplyScalar(off.length()).add(_p); // approach position
          if (att < 0.5) {
            const a = smooth(att * 2);
            const d = free.p.distanceTo(_p2);
            _p.copy(free.p).lerp(_p2, a);
            _p.y += Math.sin(Math.PI * a) * Math.min(0.2, d * 0.18);
            _q2.copy(free.q).slerp(_q, a);
          } else {
            const a = smooth((att - 0.5) * 2);
            _p.copy(_p2.lerp(_p, a));
            _q2.copy(_q);
          }
        } else {
          const a = smooth(att);
          const d = free.p.distanceTo(_p);
          _p2.copy(free.p).lerp(_p, a);
          _p2.y += Math.sin(Math.PI * a) * Math.min(0.2, d * 0.18);
          _p.copy(_p2);
          _q2.copy(free.q).slerp(_q, a);
        }
        if (ghosting && att > 0) {
          // rigid transform from where the sub-assembly is now to where it will be attached
          const m = new THREE.Matrix4().multiplyMatrices(parentW, _m).multiply(_m2.compose(_p, _q2, ONE).invert());
          const alpha = clamp01(att * 10) * clamp01((1 - att) * 4);
          flight = flight ? { m: flight.m.clone().multiply(m), alpha: Math.max(alpha, flight.alpha) } : { m, alpha };
        }
        out.compose(_p, _q2, ONE);
      }
      if (flight) this._flight.set(id, flight);
      if (f.joint) {
        const q = S.get(`f.${id}.q`) || 0;
        if (q) { _m2.makeRotationZ(q); out.multiply(_m2); }
      }
    }

    for (const item of this.items.values()) {
      const { part, object } = item;
      const id = part.id;
      const vis = S.has(`p.${id}.vis`) ? S.get(`p.${id}.vis`) : 1;
      const stage = S.has(`p.${id}.stage`) ? S.get(`p.${id}.stage`) : 1;
      if (part.matched) object.geometry = stage >= 1 && !S.has(`p.${id}.display`) ? part.matched : this.assets.meshes.get(part.mesh).geometry;
      const seat = S.has(`p.${id}.seat`) ? S.get(`p.${id}.seat`) : 1;
      if (vis <= 0.001) { object.visible = false; if (item.ghost) item.ghost.visible = false; continue; }
      object.visible = true;
      const fw = this.frameWorld.get(part.frame);
      // staged/seated pose in the frame
      _m.copy(part.local);
      const off = S.get(`p.${id}.off`);
      const ev = this.explodeVec.get(id);
      const k = 1 - smooth(seat);
      if ((off && k > 0) || (ev && ex > 0)) {
        _p.set(0, 0, 0);
        if (off && k > 0) _p.addScaledVector(off, k);
        if (ev && ex > 0) _p.addScaledVector(ev, ex);
        _m2.makeTranslation(_p.x, _p.y, _p.z);
        _m.premultiply(_m2);
        const spin = S.get(`p.${id}.spin`);
        if (spin && off && k > 0) {
          // twist about the approach axis through the part's own origin
          _p2.copy(off).normalize();
          _q.setFromAxisAngle(_p2, spin * k);
          _m2.makeRotationFromQuaternion(_q);
          _m.decompose(_p, _q2, _s2);
          _q2.premultiply(_q);
          _m.compose(_p, _q2, _s2);
        }
      }
      object.matrix.multiplyMatrices(fw, _m);
      if (stage < 1) {
        const slot = this.slots.get(id);
        if (slot) {
          object.matrix.decompose(_p, _q, _s2);
          const a = smooth(stage);
          const dist = _p.distanceTo(slot.p);
          _p2.copy(slot.p).lerp(_p, a);
          _p2.y += Math.sin(Math.PI * a) * Math.min(0.28, 0.06 + dist * 0.22);
          _q2.copy(slot.q).slerp(_q, a);
          object.matrix.compose(_p2, _q2, ONE);
        }
      }
      const ride = S.get(`p.${id}.ride`);
      // An uncollected part stays in its own slot. Blend in the carrier's
      // offset on the way to the assembly, including nested wrist parts.
      const rideD = ride && stage > 0 ? this._rideOffset(S, ride, ex, 0) : null;
      if (rideD && stage < 1) rideD.multiplyScalar(smooth(stage));
      if (rideD) { const e = object.matrix.elements; e[12] += rideD.x; e[13] += rideD.y; e[14] += rideD.z; }
      const display = S.get(`p.${id}.display`);
      if (display) object.matrix.copy(display);
      object.matrixWorldNeedsUpdate = true;
      const hl = S.get(`p.${id}.hl`) || 0;
      this._look(item, hl, vis);

      // ghost of the destination: for a part on its way to its seat, or riding a travelling sub-assembly
      let ga = 0;
      if (ghosting) {
        const fl = stage >= 1 ? this._flight.get(part.frame) : null;
        if (fl && fl.alpha > 0.004) {
          ga = fl.alpha;
          this._ghost(item).matrix.multiplyMatrices(fl.m, object.matrix);
        } else if (off && k > 0.002 && hl > 0.02 && stage > 0.15) {
          ga = clamp01((stage - 0.15) * 2.5) * clamp01(k * 3.5) * clamp01(hl * 3);
          if (ga > 0.004) {
            const gm = this._ghost(item).matrix.multiplyMatrices(fw, part.local);
            if (rideD) { const e = gm.elements; e[12] += rideD.x; e[13] += rideD.y; e[14] += rideD.z; }
          }
        } else if (!off && hl > 0.02 && stage > 0.01 && stage < 0.99) {
          // a part put straight down (the first of a sub-assembly): mark the spot while it flies over
          ga = clamp01(stage * 8) * clamp01((1 - stage) * 2.5) * clamp01(hl * 3);
          if (ga > 0.004) this._ghost(item).matrix.multiplyMatrices(fw, part.local);
        }
      }
      if (item.ghost) {
        item.ghost.visible = ga > 0.004;
        if (item.ghost.visible) { item.ghost.userData.mat.opacity = 0.22 * ga; item.ghost.matrixWorldNeedsUpdate = true; }
      }
      if (item.tag) {
        const t = S.get(`p.${id}.tag`) || 0;
        item.tag.group.visible = t > 0.01;
        item.tag.mat.opacity = t;
      }
    }

    this._evaluateScrews(S);
    this.supports.userData.pose(this, S.get('x.supports'));
  }

  _ghost(item) {
    if (item.ghost) return item.ghost;
    const mat = new THREE.MeshBasicMaterial({ color: this.ghostColor, toneMapped: false, transparent: true, opacity: 0, fog: false });
    // Ghosts are drawn last, after the depth buffer is cleared once per frame: they show through
    // whatever is in front (a motor's seat is inside its pocket) yet still occlude each other.
    const rig = this;
    const prep = function (renderer) {
      const frame = renderer.info.render.frame;
      if (rig._ghostFrame !== frame) {
        rig._ghostFrame = frame;
        renderer.state.buffers.depth.setMask(true); // the clear is skipped if the last object drawn did not write depth
        renderer.clearDepth();
      }
    };
    const dress = (o) => { o.layers.set(1); o.material = mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 999; o.raycast = () => {}; o.onBeforeRender = prep; };
    let g;
    if (item.object.isMesh) { g = new THREE.Mesh(item.object.geometry); dress(g); }
    else {
      // a procedural model: one ghost mesh per mesh of the model, at the same place inside it
      g = new THREE.Group();
      item.object.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(item.object.matrixWorld).invert();
      item.object.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.userData.isTag || !o.visible) return;
        const c = new THREE.Mesh(o.geometry);
        dress(c);
        c.matrixAutoUpdate = false;
        c.matrix.multiplyMatrices(inv, o.matrixWorld);
        g.add(c);
      });
    }
    g.name = 'ghost:' + item.part.id;
    g.userData.mat = mat;
    g.matrixAutoUpdate = false;
    g.visible = false;
    this.root.add(g);
    this.ghosts.add(g);
    item.ghost = g;
    return g;
  }

  setGhost({ on, color } = {}) {
    if (on !== undefined) this.ghostOn = !!on;
    if (color !== undefined) {
      this.ghostColor.set(color);
      for (const g of this.ghosts) { g.userData.mat.color.copy(this.ghostColor); }
    }
  }

  // World-space displacement of a carrier part that is hovering before it is seated (and of
  // its share of the exploded view). Parts and screws "riding" on the carrier add it, so a
  // horn fitted to a loose motor travels with that motor when the motor is finally inserted.
  _rideOffset(S, carrierId, ex, depth) {
    const c = this.robot.parts[carrierId];
    if (!c || depth > 4) return null;
    const out = new THREE.Vector3();
    const off = S.get(`p.${carrierId}.off`);
    const seat = S.has(`p.${carrierId}.seat`) ? S.get(`p.${carrierId}.seat`) : 1;
    if (off && seat < 1) out.addScaledVector(off, 1 - smooth(seat));
    const ev = this.explodeVec.get(carrierId);
    if (ev && ex > 0) out.addScaledVector(ev, ex);
    const len = out.length();
    if (len > 0) out.transformDirection(this.frameWorld.get(c.frame)).multiplyScalar(len);
    const up = S.get(`p.${carrierId}.ride`);
    if (up) { const d = this._rideOffset(S, up, ex, depth + 1); if (d) out.add(d); }
    return out;
  }

  _evaluateScrews(S) {
    const up = new THREE.Vector3(0, 1, 0);
    const tint = new THREE.Color();
    // Keep stable instance indices for picking and the exporter. Skip the
    // unused tail of each buffer, including whole batches still in storage.
    for (const mesh of this.screwMeshes.values()) mesh.count = 0;
    for (const set of this.screwSets.values()) {
      const mesh = this.screwMeshes.get(set.kind);
      if (!mesh) continue;
      const vis = S.get(`s.${set.id}.vis`) || 0;
      const seat = S.get(`s.${set.id}.seat`) || 0;
      const hl = S.get(`s.${set.id}.hl`) || 0;
      const dims = mesh.userData.dims;
      const len = dims[1];
      const n = set.anchors.length;
      if (vis > .001) mesh.count = Math.max(mesh.count, set.base + n);
      const rideId = S.get(`s.${set.id}.ride`);
      const rideD = rideId ? this._rideOffset(S, rideId, S.get('x.explode') || 0, 0) : null;
      const exScrew = (S.get('x.explode') || 0) * 0.03;
      tint.copy(mesh.userData.metal).lerp(this.accent, hl);
      const nut = dims[4] === 'nut';
      for (let i = 0; i < n; i++) {
        const idx = set.base + i;
        mesh.userData.highlights[idx] = hl;
        mesh.setColorAt(idx, tint);
        if (vis <= 0.001) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(idx, _m); continue; }
        // stagger: each screw runs in over a 55% window, offset through the set
        const w = n > 1 ? 0.55 : 1;
        const start = n > 1 ? (i / (n - 1)) * (1 - w) : 0;
        const u = smooth(clamp01((seat - start) / w));
        const { pos, dir } = this.anchorWorld(set.anchors[i], _p, _p2);
        // Start inside the available pocket when a rail would otherwise
        // hide the fastener. The seated transform is always the anchor.
        const approach = set.approach ?? (len + (set.kind === 'clipNut' ? 0.005 : nut ? 0.013 : 0.017));
        const travel = approach * (1 - u) + (set.proud || 0) + exScrew;
        pos.addScaledVector(dir, -travel);
        if (rideD) pos.add(rideD);
        _q.setFromUnitVectors(_down, dir);
        _q2.setFromAxisAngle(up, (1 - u) * Math.PI * 2 * (set.turns ?? (nut ? 0 : 2.5)));
        _q.multiply(_q2);
        const sc = 0.001 + 0.999 * smooth(clamp01(vis * 1.5));
        _s2.set(sc, sc, sc);
        _m.compose(pos, _q, _s2);
        mesh.setMatrixAt(idx, _m);
      }
    }
    for (const mesh of this.screwMeshes.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  _look(item, hl, op) {
    if (Math.abs(item.look.hl - hl) < 0.004 && Math.abs(item.look.op - op) < 0.004 && item.look.init) return;
    item.look = { hl, op, init: true };
    const plain = hl <= 0.004 && op >= 0.996;
    const apply = (mesh) => {
      if (!mesh.userData.baseMat) mesh.userData.baseMat = mesh.material;
      if (plain) { mesh.material = mesh.userData.baseMat; return; }
      if (!mesh.userData.fxMat) {
        mesh.userData.fxMat = mesh.userData.baseMat.clone();
        mesh.userData.fxMat.emissive = this.accent.clone();
      }
      const fx = mesh.userData.fxMat;
      const tint = ['pla', 'plaAlt'].includes(mesh.userData.baseMat.name) ? .78
        : item.part.kind === 'horn' ? .32 : item.part.kind === 'servo' ? .25 : .44;
      fx.color.copy(mesh.userData.baseMat.color).lerp(this.accent, tint * hl);
      fx.emissive.copy(this.accent);
      fx.emissiveIntensity = hl * 0.055;
      if (hl <= 0.004 && mesh.userData.baseMat.emissive) { fx.emissive.copy(mesh.userData.baseMat.emissive); fx.emissiveIntensity = mesh.userData.baseMat.emissiveIntensity; }
      const baseOp = mesh.userData.baseMat.opacity ?? 1;
      fx.opacity = baseOp * op;
      fx.transparent = mesh.userData.baseMat.transparent || op < 0.996;
      fx.depthWrite = op > 0.6;
      mesh.material = fx;
    };
    if (item.object.isMesh) apply(item.object);
    else item.object.traverse((o) => { if (o.isMesh && !o.userData.isTag) apply(o); });
  }

  setAccent(hex) {
    this.accent.set(hex);
    for (const item of this.items.values()) item.look.init = false;
  }

  // After a filament change the shared base materials have new colours; fx clones copy them
  // on their next update.
  refreshLooks() { for (const item of this.items.values()) item.look.init = false; }

  // Axis-aligned world box of a set of parts in their current pose.
  boxOf(ids, box = new THREE.Box3()) {
    box.makeEmpty();
    const b = new THREE.Box3();
    for (const id of ids) {
      const item = this.items.get(id);
      if (!item || !item.object.visible) continue;
      if (item.object.isMesh) {
        b.copy(item.object.geometry.boundingBox).applyMatrix4(item.object.matrix);
      } else {
        b.copy(item.object.userData.localBox).applyMatrix4(item.object.matrix);
      }
      box.union(b);
    }
    return box;
  }

  // World box of a part where it will sit once fitted, for the current frame poses.
  seatedBox(id, box = new THREE.Box3()) {
    const item = this.items.get(id);
    if (!item) return box.makeEmpty();
    const local = item.object.isMesh ? item.object.geometry.boundingBox : item.object.userData.localBox;
    return box.copy(local).applyMatrix4(this.seatedWorld(id, _m));
  }

  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.root.children, true);
    for (const h of hits) {
      let o = h.object;
      if (o.isInstancedMesh || o.renderOrder === 999) continue;
      while (o && !o.userData.partId) o = o.parent;
      if (o && o.visible) return { id: o.userData.partId, point: h.point };
    }
    return null;
  }
}

export function smooth(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }
export function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
export { frameChain, ZERO };
