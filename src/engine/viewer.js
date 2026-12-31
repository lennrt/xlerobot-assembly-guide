// Renderer, camera, lights, ground mat and the render loop. Knows nothing about the robot.
import * as THREE from '../../vendor/three/three.module.min.js';
import { ContactPass, softenFloor } from './contact.js';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from '../../vendor/three/addons/environments/RoomEnvironment.js';

export const VIEWS = {
  front: [0.0, 0.42, 1],
  frontRight: [0.62, 0.48, 0.62],
  frontLeft: [-0.62, 0.48, 0.62],
  right: [1, 0.34, 0.08],
  left: [-1, 0.34, 0.08],
  rear: [0.05, 0.42, -1],
  rearRight: [0.62, 0.48, -0.62],
  rearLeft: [-0.62, 0.48, -0.62],
  top: [0.0, 1, 0.36],
  high: [0.35, 0.95, 0.55],
  low: [0.6, 0.16, 0.7],
  under: [0.55, -0.5, 0.67],
};

// The fixed viewpoints offered as buttons in the 3D view.
export const VIEW_BUTTONS = [['front', 'Front'], ['rear', 'Back'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['under', 'Bottom']];

const UP = new THREE.Vector3(0, 1, 0);

export class Viewer {
  constructor(container, { reducedMotion = false } = {}) {
    this.container = container;
    this.reducedMotion = reducedMotion;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', '3D assembly view');
    container.prepend(canvas);
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    } catch (e) {
      throw new Error('WebGL is not available in this browser, so the 3D view cannot start.');
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .76;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.001, 100);
    this.camera.position.set(1.2, 0.9, 1.6);
    this.camera.layers.enable(1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 0.015;
    this.controls.maxDistance = 40;
    this.controls.maxPolarAngle = Math.PI;
    this.controls.zoomSpeed = 0.9;
    this.controls.target.set(0, 0.2, 0);
    this.userMoved = false;
    this.controls.addEventListener('start', () => { this.userMoved = true; this._camAnim = null; this.onUserCamera?.(); });
    this.controls.addEventListener('change', () => { this.dirty = true; });

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.55);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xfff4e6, 2.3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0002;
    this.key.shadow.normalBias = .0005;
    this.key.shadow.radius = 3;
    this.scene.add(this.key, this.key.target);
    this.fill = new THREE.DirectionalLight(0xdfe9ff, 0.5);
    this.scene.add(this.fill, this.fill.target);
    this.front = new THREE.DirectionalLight(0xf8fbff, .74);
    this.scene.add(this.front, this.front.target);

    // A transparent shadow catcher leaves the studio gradient uninterrupted.
    // Use the gridded cutting mat only when laying out inventory.
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.ShadowMaterial({ color: 0x13283c, opacity: .23, depthWrite: false }));
    softenFloor(this.floor.material);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.0012;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.mat = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }));
    this.mat.rotation.x = -Math.PI / 2;
    this.mat.receiveShadow = true;
    this.scene.add(this.mat);
    this.scene.fog = new THREE.Fog(0xdfe3e8, 6, 13);

    this.dirty = true;
    this.frameCallbacks = [];
    // 0 sharp, 1 lighter, 2 fast. Auto remembers the level needed for
    // motion separately so a builder can pause on a full-detail drawing.
    this.quality = 0;
    this.motionQuality = 0;
    this._lastDraw = 0;
    this.autoQuality = false;
    this._slowFrames = 0;
    this._frameMs = 16;
    this._moving = false;
    this._camAnim = null;
    this._last = performance.now();
    this._resize = this._resize.bind(this);
    this.ro = new ResizeObserver(this._resize);
    this.ro.observe(container);
    this._resize();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  setMatBounds(box, margin = 0.12) {
    const w = box.max.x - box.min.x + margin * 2;
    const d = box.max.z - box.min.z + margin * 2;
    this.mat.scale.set(w, d, 1);
    this.mat.position.set((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
    this.matSize = [w, d];
    this._paintMat();
    this.dirty = true;
  }

  setTheme({ bg, floor, mat, grid, gridBold, dark }) {
    this.theme = { bg, floor, mat, grid, gridBold, dark };
    this.renderer.setClearColor(0, 0);
    this.scene.fog.color.set(bg);
    this.floor.material.color.set(floor);
    this.floor.material.opacity = dark ? .34 : .16;
    this.hemi.intensity = dark ? .50 : .53;
    this.scene.environmentIntensity = dark ? .49 : .54;
    this.key.intensity = dark ? 1.90 : 1.94;
    this._paintMat();
    this.dirty = true;
  }

  _paintMat() {
    if (!this.theme || !this.matSize) return;
    const [w, d] = this.matSize;
    // one tile = 10 cm with 1 cm minor lines
    const px = 256;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.fillStyle = this.theme.mat;
    g.fillRect(0, 0, px, px);
    g.strokeStyle = this.theme.grid;
    g.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      const p = Math.round((i / 10) * px) + 0.5;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, px); g.moveTo(0, p); g.lineTo(px, p); g.stroke();
    }
    g.strokeStyle = this.theme.gridBold;
    g.lineWidth = 2.5;
    g.strokeRect(0, 0, px, px);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 0.1, d / 0.1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.mat.material.map?.dispose();
    this.mat.material.map = tex;
    this.mat.material.needsUpdate = true;
  }

  _resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.size = [w, h];
    this._applyShift();
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    this.onResize?.(w, h);
  }

  // Move the picture inside the frame by a fraction of its width and height (positive = right
  // and up), so that what the camera looks at clears an overlay such as the video caption.
  // `frame` is the share of the width and height, around that shifted centre, that poseFor
  // may fill.
  setViewShift(fx = 0, fy = 0, frame = [1, 1]) {
    this.shift = [fx, fy];
    this.frame = frame;
    this._applyShift();
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  _applyShift() {
    const [fx, fy] = this.shift || [0, 0];
    const [w, h] = this.size;
    if (fx || fy) this.camera.setViewOffset(w, h, -fx * w, fy * h, w, h);
    else if (this.camera.view) this.camera.clearViewOffset();
  }

  // Camera pose that frames a world-space box from a direction: the nearest position at which
  // all eight corners of the box are inside the picture, with `pad` to spare (1.3 = the box
  // may reach 1/1.3 of the way from the centre to the edge it comes closest to).
  poseFor(box, dir = VIEWS.frontRight, { pad = 1.22, minRadius = 0.05 } = {}) {
    const centre = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const r0 = half.length();
    if (r0 < 1e-6) half.setScalar(minRadius / Math.sqrt(3)); else if (r0 < minRadius) half.multiplyScalar(minRadius / r0);
    const back = new THREE.Vector3(...(Array.isArray(dir) ? dir : VIEWS[dir] || VIEWS.frontRight)).normalize(); // from the box toward the camera
    const right = new THREE.Vector3().crossVectors(UP, back);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(back, right);
    const [fw, fh] = this.frame || [1, 1];
    const tv = Math.tan((this.camera.fov * Math.PI) / 360) * fh;
    const th = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect * fw;
    let dist = 0;
    const c = new THREE.Vector3();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      c.set(sx * half.x, sy * half.y, sz * half.z);
      // a corner nearer the camera looks larger, so each corner asks for its own distance
      dist = Math.max(dist, c.dot(back) + pad * Math.max(Math.abs(c.dot(right)) / th, Math.abs(c.dot(up)) / tv));
    }
    return { target: centre, position: centre.clone().addScaledVector(back, dist) };
  }

  setPose(pose) {
    this._camAnim = null;
    this.camera.position.copy(pose.position);
    this.controls.target.copy(pose.target);
    this.camera.lookAt(pose.target);
    this._fitClip();
    this.dirty = true;
  }

  // Ease toward a pose in real time (used when the viewer, not the timeline, drives the camera).
  flyTo(pose, seconds = 0.9) {
    if (this.reducedMotion || seconds <= 0) { this.setPose(pose); return; }
    this._camAnim = { from: { position: this.camera.position.clone(), target: this.controls.target.clone() }, to: pose, t: 0, seconds };
  }

  _fitClip() {
    const d = this.camera.position.distanceTo(this.controls.target);
    this.camera.near = Math.max(0.00075, d * 0.012);
    this.camera.far = Math.max(20, d * 12);
    this.camera.updateProjectionMatrix();
    // fog only softens the far floor; it must never reach what the camera is framing
    this.scene.fog.near = Math.max(4, d * 2.2);
    this.scene.fog.far = Math.max(11, d * 5.5);
  }

  _updateLights() {
    const t = this.controls.target;
    const d = this.camera.position.distanceTo(t);
    const span = Math.min(4, Math.max(.075, d * .49 * Math.max(1, this.camera.aspect * .76)));
    this.key.shadow.normalBias = Math.min(.002, span * .0019);
    this.key.position.set(t.x - span * 1.35, t.y + span * 2.5, t.z + span * .75);
    this.key.target.position.copy(t);
    const cam = this.key.shadow.camera;
    cam.left = -span; cam.right = span; cam.top = span; cam.bottom = -span;
    cam.near = 0.05; cam.far = span * 6;
    cam.updateProjectionMatrix();
    this.fill.position.set(t.x + span, t.y + span * .9, t.z - span * 1.45);
    this.fill.intensity = .96;
    this.front.position.copy(this.camera.position);
    this.front.target.position.copy(t);
    this.fill.target.position.copy(t);
  }

  onFrame(cb) { this.frameCallbacks.push(cb); }

  _loop(now) {
    const elapsed = Math.max(0, now - this._last);
    const dt = Math.min(this.quality === 2 ? .20 : .10, elapsed / 1000);
    this._last = now;
    for (const cb of this.frameCallbacks) cb(dt, now);
    if (this._camAnim) {
      const a = this._camAnim;
      a.t = Math.min(1, a.t + dt / a.seconds);
      const k = a.t * a.t * (3 - 2 * a.t);
      // Interpolate an orbit, so a change to the opposite side never
      // carries the camera through the centre of the part.
      const start = a.from.position.clone().sub(a.from.target);
      const end = a.to.position.clone().sub(a.to.target);
      const dist = (1 - k) * start.length() + k * end.length();
      const rotation = new THREE.Quaternion().setFromUnitVectors(start.normalize(), end.normalize());
      const dir = start.applyQuaternion(new THREE.Quaternion().slerp(rotation, k));
      this.controls.target.lerpVectors(a.from.target, a.to.target, k);
      this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
      if (a.t >= 1) this._camAnim = null;
      this.dirty = true;
    }
    if (this.controls.update()) this.dirty = true;
    const draw = this.dirty;
    if (draw) {
      // Only consecutive draws measure playback speed. Ignore idle time,
      // shader compilation on the first draw and returns from hidden tabs.
      if (this.autoQuality && this._moving && this.quality < 2 && !document.hidden) {
        this._frameMs = .8 * this._frameMs + .2 * Math.min(elapsed, 500);
        this._slowFrames = this._frameMs > 45 ? this._slowFrames + 1 : 0;
        const limit = this._frameMs > 110 ? 3 : 16;
        if (this._slowFrames >= limit) {
          this.motionQuality = this.quality + 1;
          this.onQuality?.(this.motionQuality);
        }
      }
      if (this.autoQuality && this.quality !== this.motionQuality) this._applyQuality(this.motionQuality);
      this.renderNow();
      this._lastDraw = performance.now();
    } else if (this.autoQuality && this.quality > 0 && now - this._lastDraw > 550) {
      this._applyQuality(0);
      this.renderNow();
    }
    this._moving = draw;
    requestAnimationFrame(this._loop);
  }

  setQuality(level) {
    this.motionQuality = Math.max(0, Math.min(2, level));
    this._applyQuality(this.motionQuality);
    this.dirty = true;
  }

  _applyQuality(level) {
    this.quality = level;
    this._slowFrames = 0;
    this._frameMs = 16;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.quality === 0 ? Math.min(dpr, 2) : this.quality === 1 ? Math.min(dpr, 1.25) : 1);
    const size = this.quality === 0 ? 2048 : 1024;
    if (this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.key.castShadow = this.quality < 2;
    if (this.quality > 0 && this.motion && !this.motion.loading) {
      this.motion.prepare().then(() => { if (this.quality > 0) this.dirty = true; });
    }
  }

  // Draw the scene right now. The loop calls this when something changed; frame-by-frame
  // capture calls it directly after posing the scene, without waiting for the next frame.
  renderNow() {
    this._fitClip();
    this._updateLights();
    const pixels = this.size[0] * this.size[1] * this.renderer.getPixelRatio() ** 2;
    if (this.quality === 0 && pixels <= 5000000 && this.renderer.extensions.has('EXT_color_buffer_float')) {
      this.contact ??= new ContactPass(this.renderer);
      this.contact.render(this.renderer, this.scene, this.camera, this.camera.position.distanceTo(this.controls.target), this.showGhosts);
    } else {
      this.camera.layers.enable(1);
      const draw = () => this.renderer.render(this.scene, this.camera);
      if (this.quality > 0 && this.motion) this.motion.draw(this, draw);
      else draw();
    }
    this.frames = (this.frames || 0) + 1;
    this.dirty = false;
    this.afterRender?.();
  }

  // world point -> CSS pixels inside the container (null when behind the camera)
  project(v, out = {}) {
    const p = v.clone().project(this.camera);
    if (p.z > 1 || p.z < -1) return null;
    out.x = (p.x * 0.5 + 0.5) * this.size[0];
    out.y = (-p.y * 0.5 + 0.5) * this.size[1];
    return out;
  }

  raycastFromEvent(ev) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    return rc;
  }
}
