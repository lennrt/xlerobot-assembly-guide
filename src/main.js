// App controller: loads the assets, builds the robot for the chosen build option, compiles the
// timeline and wires the 3D view to the step sheet and the transport.
import * as THREE from '../vendor/three/three.module.min.js';
import { loadAssets } from './engine/assets.js';
import { Materials, FILAMENTS } from './engine/materials.js';
import { buildRobot } from './engine/robot.js';
import { Rig } from './engine/rig.js';
import { compileTimeline, focusIds as focusOf } from './engine/timeline.js';
import { computeLayout } from './engine/layout.js';
import { Viewer, VIEWS, VIEW_BUTTONS } from './engine/viewer.js';
import { Cables } from './engine/cables.js';
import { buildModel, screwGeometry, cartLayout } from './models/index.js';
import { SCREWS } from './models/dims.js';
import { chapters as CHAPTERS } from '../tutorial/steps.js';
import { VARIANTS, ARMS, ASSEMBLIES, PREBUILT_NAMES, KIT, MOTOR_PLAN, describe, layoutGroups, LOOSE_PARTS, SPOTS, cableDefs, FASTENERS, SOURCES } from '../tutorial/kit.js';
import { chapterNeeds, stepHardware as hardwareOf, motorLabel, partsCatalogue } from '../tutorial/summary.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const TWEAK = params.has('tweak');
// ?present=1 swaps the controls for captions and drives the camera from the timeline alone,
// so any moment looks the same every time it is shown. tools/record_video.cjs uses it.
const PRESENT = params.has('present');
const CAPTION = PRESENT && params.get('caption') !== '0'; // &caption=0: the picture alone
const STILL = PRESENT && params.has('still'); // &still=1: one picture per step, new parts named (tools/render_steps.cjs)
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const CART_COLOURS = { sage: ['Grey-green', 0x8fa39a], white: ['White', 0xe7e5df], yellow: ['Yellow', 0xe2b227], black: ['Black', 0x2a2c30] };

const store = {
  get(k, d) { try { const v = localStorage.getItem('xle.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('xle.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

const app = {
  variant: 'cart', assets: null, materials: null, viewer: null, rig: null, cables: null, tl: null, robot: null,
  layout: null, index: 0, u: 0, playing: false, speed: 1, stepwise: true, follow: true, showLabels: true,
  explodeOverride: null, selected: null, poseCache: new Map(), chaptersData: CHAPTERS, labelEls: [], state: null,
  layoutScrews: [], dirty: true, ghost: true, viewOverride: null, needs: [], totals: {},
};
window.__xle = app; // handy in the console and for automated checks
app.api = {
  goTo: (...a) => goTo(...a), play: () => play(), pause: () => pause(), buildVariant: (v, arms) => buildVariant(v, arms), setArms: (arms) => setArms(arms), select: (id) => select(id),
  seek: (t) => seek(t), cameraAt: (i, u) => cameraAt(i, u), still: (i) => still(i),
  // for the picture tools: one part alone, and the list of distinct parts
  partShot: (id, ids) => partShot(id, ids), catalogue: () => partsCatalogue(app.robot, app.tl),
  // for the recorder: the opening card, and what it needs to know about each step
  titleCard: (opacity) => { const el = $('titlecard'); $('tc-sub').textContent = buildLabel(); el.hidden = !(opacity > 0); el.style.opacity = String(opacity); },
  stepInfo: () => app.tl.steps.map((s) => ({ id: s.id, t0: s.t0, duration: s.duration, title: s.title, text: s.text, chapter: app.tl.chapters[s.chapterIndex].title, no: `${s.chapterIndex + 1}.${String(s.indexInChapter + 1).padStart(2, '0')}`, check: !!SOURCES[s.source]?.check })),
};

// ------------------------------------------------------------------------------------ boot
async function boot() {
  const stage = $('stage');
  try {
    app.viewer = new Viewer(stage, { reducedMotion });
  } catch (e) { return fail(e.message); }
  applyTheme();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  try {
    app.assets = await loadAssets(new URL('../assets/', import.meta.url).href, (p, note) => { $('load-fill').style.width = `${Math.round(p * 100)}%`; $('load-note').textContent = note; });
  } catch (e) { return fail(`${e.message}. If you opened index.html straight from disk, serve the folder instead: see README.md.`); }

  app.materials = new Materials();
  const fil = store.get('filament', 'graphite');
  app.materials.setFilament(fil);
  setCartColour(store.get('cart', 'sage'), false);
  app.speed = +store.get('speed', 1) || 1;
  app.stepwise = store.get('stepwise', true);
  app.follow = store.get('follow', true);
  app.showLabels = store.get('labels', true);
  app.ghost = store.get('ghost', true);
  $('opt-ghost').checked = app.ghost;
  app.speak = !PRESENT && canSpeak && store.get('speak', false);
  if (!PRESENT && store.get('awake', false)) setAwake(true, false);
  // graphics: 'auto' starts sharp and steps down if the picture cannot keep up; ?gfx= overrides
  setGraphics(PRESENT ? 'sharp' : GFX[params.get('gfx')] ? params.get('gfx') : store.get('gfx', 'auto'), false);
  if (PRESENT) { $('app').dataset.present = CAPTION ? '1' : 'clean'; app.stepwise = false; app.follow = true; app.speed = 1; }
  $('opt-speed').value = String(app.speed);
  $('opt-stepwise').checked = app.stepwise;
  $('opt-follow').checked = app.follow;
  $('opt-labels').checked = app.showLabels;

  const fromHash = parseHash();
  const variant = params.get('variant') || fromHash?.variant || store.get('variant', 'cart');
  // how the arms arrived: ?arms=assembled|loose, else what a link to a step needs, else the last choice
  const arms = params.get('arms') || fromHash?.arms || armsFor(params.get('step')) || store.get('arms', 'loose');
  app.arms = ARMS[arms] ? arms : 'loose';
  const saved = store.get('pos', null); // where the last visit stopped; read before it is overwritten
  presentShift(); // before any camera pose is worked out
  buildVariant(VARIANTS[variant] ? variant : 'cart');
  wireUi();
  const startId = params.get('step') || fromHash?.step;
  const start = startId ? app.tl.steps.findIndex((s) => s.id === startId) : -1;
  goTo(start >= 0 ? start : 0, { u: params.has('u') ? +params.get('u') : (start >= 0 ? 1 : 0), fly: false, auto: true });
  if (!PRESENT && start < 0) offerResume(saved);
  $('app').dataset.ready = '1';
  app.viewer.onFrame(tick);
  app.viewer.afterRender = updateLabels;
  app.viewer.onResize = () => { app.poseCache.clear(); presentShift(); if (app.follow && !app.viewer.userMoved) frameStep(false); };
  app.viewer.onUserCamera = () => { $('hint').classList.add('gone'); if (app.viewOverride) { app.viewOverride = null; syncViewButtons(); } };
  if (!reducedMotion && !startId && !params.has('static')) play();
  setTimeout(() => $('hint').classList.add('gone'), 9000);
}

function fail(message) {
  const card = document.querySelector('.load-card');
  card.classList.add('error');
  card.querySelector('.load-title').textContent = 'Could not start the 3D view';
  $('load-note').textContent = message;
  $('load-fill').style.width = '0%';
}

function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function applyTheme() {
  const dark = cssVar('color-scheme').includes('dark') || getComputedStyle(document.documentElement).colorScheme.includes('dark');
  app.viewer.setTheme({ bg: cssVar('--scene-bg'), floor: cssVar('--scene-floor'), mat: cssVar('--scene-mat'), grid: cssVar('--scene-grid'), gridBold: cssVar('--scene-grid-bold'), dark });
  app.rig?.setAccent(cssVar('--scene-accent'));
  app.rig?.setGhost({ color: cssVar('--scene-ghost') });
  app.dirty = true;
}

// --------------------------------------------------------------------------- build a variant
const buildLabel = () => `${VARIANTS[app.variant].label}${app.arms === 'assembled' ? ', arms assembled' : ''}`;

function buildVariant(variant, arms = app.arms) {
  app.arms = ARMS[arms] ? arms : 'loose';
  const v = app.viewer;
  if (app.rig) { v.scene.remove(app.rig.root); v.scene.remove(app.cables.group); for (const m of app.layoutScrews) v.scene.remove(m); }
  app.layoutScrews = [];
  app.variant = variant;
  app.poseCache.clear();
  app.selected = null;
  app.explodeOverride = null;

  const robot = buildRobot(app.assets, cartLayout());
  const rig = new Rig({ robot, assets: app.assets, materials: app.materials, buildModel, screwGeometry, accent: cssVar('--scene-accent'), ghost: cssVar('--scene-ghost') });
  rig.setGhost({ on: app.ghost });
  for (const lp of LOOSE_PARTS) rig.addLoosePart({ ...lp, frame: 'world', local: new THREE.Matrix4(), loose: true }, buildModel);
  const cables = new Cables({ rig, materials: app.materials, defs: cableDefs(variant) });
  const tl = compileTimeline({ chapters: app.chaptersData, variant, have: app.arms === 'assembled' ? ['arms'] : [], rig, spots: SPOTS, dims: SCREWS });

  // fastener totals -> a cell per screw size in the layout
  // (counted from the steps shown, so the screws inside arms that came assembled are not in it)
  const totals = {};
  for (const st of tl.steps) for (const [k, n] of hardwareOf(st, variant)) totals[k] = (totals[k] || 0) + n;
  const kinds = Object.keys(totals).filter((k) => SCREWS[k]);
  const groups = layoutGroups(robot, variant, tl.prebuilt.parts);
  const fg = groups.find((g) => g.id === 'fasteners');
  if (fg) fg.extras = kinds.map((k) => ({ id: 'screws:' + k, w: 0.115, d: Math.max(0.03, SCREWS[k][1] + 0.022) }));
  for (const g of groups) g.parts = g.parts.filter((id) => tl.helpers.partActive.has(id));
  const layout = computeLayout({ rig, groups, maxWidth: variant === 'cart' ? 2.7 : 2.3, frontZ: -0.5 });
  rig.slots = layout.slots;

  // static rows of screws in the fastener cells
  const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  for (const k of kinds) {
    const cell = layout.extras.get('screws:' + k);
    if (!cell) continue;
    const n = Math.min(7, totals[k]);
    const mesh = new THREE.InstancedMesh(screwGeometry(k), app.materials.get(k.startsWith('M2') ? 'steel' : 'steelDark'), n);
    const m = new THREE.Matrix4();
    const headR = SCREWS[k][2] / 2;
    for (let i = 0; i < n; i++) {
      m.compose(new THREE.Vector3(cell.x + (i - (n - 1) / 2) * 0.014, headR + 0.0004, cell.z + SCREWS[k][1] / 2), lying, new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = true;
    app.layoutScrews.push(mesh);
    v.scene.add(mesh);
  }
  app.totals = totals;
  app.needs = chapterNeeds(tl, robot, variant).map(needsRows);

  // the mat covers the layout and the work area in front of it
  const matBox = layout.bounds.clone();
  matBox.expandByPoint(new THREE.Vector3(-1.35, 0, 1.3));
  matBox.expandByPoint(new THREE.Vector3(1.35, 0, 1.3));
  v.setMatBounds(matBox, 0.14);

  v.scene.add(rig.root);
  v.scene.add(cables.group);
  Object.assign(app, { robot, rig, cables, tl, layout });
  if (tl.warnings.length) console.warn('[xlerobot] timeline warnings:\n' + [...new Set(tl.warnings)].join('\n'));

  buildLabels();
  buildToc();
  buildScrubChapters();
  for (const b of document.querySelectorAll('.variant button')) b.setAttribute('aria-checked', String(b.dataset.variant === variant));
  $('set-cart-wrap').hidden = variant !== 'cart';
  $('about-text').innerHTML = `An unofficial, interactive supplement to the official instructions for the ${esc(KIT.product)}, meant for use at the workbench; it is not produced or endorsed by its makers or sellers. Use it alongside the <a href="https://www.youtube.com/watch?v=4bXCFw57T60" target="_blank" rel="noopener">official 0.4.0 assembly video</a> (<a href="https://www.bilibili.com/video/BV1JpiqBfEuf/" target="_blank" rel="noopener">Bilibili</a>) and the <a href="https://xlerobot.readthedocs.io/en/latest/" target="_blank" rel="noopener">XLeRobot documentation</a>, and trust them where they differ. The 3D parts come from the open-hardware XLeRobot and SO-ARM100 projects (Apache-2.0). Steps marked <em>Check this step</em> are not in the written manual yet: compare them with the official video.`;
  store.set('variant', variant);
  store.set('arms', app.arms);
  $('arms-toggle').setAttribute('aria-pressed', String(app.arms === 'assembled'));
}

// --------------------------------------------------------------------------------- playback
function currentStep() { return app.tl.steps[app.index]; }

// `auto` marks a move the page made by itself (start-up, playback running on into the next step).
function goTo(index, { u = 0, fly = true, autoplay = false, auto = false } = {}) {
  const n = app.tl.steps.length;
  app.index = Math.max(0, Math.min(n - 1, index));
  app.u = Math.max(0, Math.min(1, u));
  app.explodeOverride = null;
  app.selected = null;
  app.viewOverride = null;
  syncViewButtons();
  if (!auto) $('resume').hidden = true;
  $('pick').hidden = true;
  app.viewer.userMoved = false;
  renderPanel();
  applyState();
  if (app.follow) frameStep(fly);
  if (autoplay) play(); else updateTransport();
  updateHash();
}

function play() {
  if (app.u >= 1) {
    if (app.index >= app.tl.steps.length - 1) { app.index = 0; app.u = 0; renderPanel(); if (app.follow) frameStep(true); }
    else { goTo(app.index + 1, { autoplay: true }); return; }
  }
  app.playing = true;
  updateTransport();
}
function pause() { app.playing = false; updateTransport(); }

function next() {
  if (app.u < 1 && !app.playing && app.u > 0) { app.u = 1; applyState(); updateTransport(); return; }
  if (app.index < app.tl.steps.length - 1) goTo(app.index + 1, { autoplay: true });
  else { app.u = 1; pause(); applyState(); }
}
function prev() {
  if (app.u > 0.25 || app.index === 0) goTo(app.index, { autoplay: !reducedMotion });
  else goTo(app.index - 1, { autoplay: !reducedMotion });
}

function tick(dt) {
  if (app.playing) {
    const st = currentStep();
    app.u += (dt * app.speed) / Math.max(0.05, st.duration);
    if (app.u >= 1) {
      app.u = 1;
      if (app.stepwise || app.index >= app.tl.steps.length - 1) { app.playing = false; }
      else { goTo(app.index + 1, { autoplay: true, auto: true }); return; }
    }
    applyState();
    updateTransport();
    if (app.follow && !app.viewer.userMoved && cameraPhase() !== app.camPhase) frameStep(true);
  } else if (app.dirty) {
    applyState();
  }
}

function applyState() {
  if (app.bare) { app.bare = false; for (const m of app.layoutScrews) m.visible = true; } // leaving a single-part picture
  const S = app.tl.stateAt(app.index, app.u);
  if (app.explodeOverride !== null) S.set('x.explode', app.explodeOverride);
  if (app.selected) S.set(`p.${app.selected}.hl`, 1);
  if (currentStep().overview) S.set('x.ghost', 0); // the overview flies everything at once: no destinations to point out
  // how much of the build is lying in the parts layout right now (its captions need parts under them)
  let lying = 0;
  const active = app.tl.helpers.partActive;
  for (const id of active) if ((S.get(`p.${id}.stage`) ?? 1) < 0.02) lying++;
  const loose = active.size - app.tl.prebuilt.parts.size; // what came assembled never lies in the layout
  app.layoutShare = loose > 0 ? lying / loose : 0;
  app.state = S;
  app.rig.evaluate(S);
  app.cables.evaluate(S);
  if (PRESENT && !app.viewer.userMoved) app.viewer.setPose(cameraAt(app.index, app.u));
  app.viewer.dirty = true;
  app.dirty = false;
}

// Jump to a time on the build's clock (seconds) and draw that moment at once. With ?present=1
// the camera is part of the moment, so stepping time by 1/fps gives the frames of a video.
function seek(t) {
  app.playing = false;
  const { index, u } = app.tl.locate(t);
  const changed = index !== app.index;
  app.index = index; app.u = u; app.explodeOverride = null;
  if (changed) { app.viewOverride = null; renderPanel(); updateHash(); }
  applyState();
  if (!PRESENT && app.follow && changed) frameStep(false);
  updateTransport();
  app.viewer.renderNow();
  return { index, u, id: currentStep().id, total: app.tl.total };
}

// ----------------------------------------------------------------------------------- camera
const focusIds = (step, S) => focusOf(step, S, app.robot, app.tl.helpers);

// A step that ends by carrying its sub-assembly to a parking spot has two framings: the work
// itself, then (phase 'after') where the sub-assembly ends up.
function poseForStep(i, phase = 'main', view = null) {
  const key = `${i}:${phase}:${view || ''}:${app.viewer.size.join('x')}`;
  if (app.poseCache.has(key)) return app.poseCache.get(key);
  const step = app.tl.steps[i];
  let box;
  if (step.focus === 'layout') {
    box = app.layout.bounds.clone();
    if (app.tl.prebuilt.parts.size) {
      // what came assembled waits in front of the layout: it belongs in the picture of "everything"
      app.rig.evaluate(app.tl.initialState);
      box.union(app.rig.boxOf([...app.tl.prebuilt.parts]));
      app.rig.evaluate(app.state || app.tl.stateAt(app.index, app.u));
    }
    box.max.y = 0.1;
  } else {
    // 'still' frames the finished step alone, without the room the moving parts needed
    const fu = phase === 'after' ? 1 : phase === 'still' ? step.stillU : (step.focusU ?? 1);
    const S = app.tl.stateAt(i, fu);
    app.rig.evaluate(S);
    const ids = focusIds(step, S);
    box = app.rig.boxOf(ids);
    // a part that is left hovering has its destination (the blue copy) in the picture too
    if (!step.overview) {
      const dest = new THREE.Box3();
      for (const id of ids) {
        if (!step.touched.includes(id) || !S.get(`p.${id}.off`)) continue;
        if ((S.get(`p.${id}.stage`) ?? 1) >= 1 && (S.get(`p.${id}.seat`) ?? 1) < 1) box.union(app.rig.seatedBox(id, dest));
      }
    }
    // include where this step's parts hover before they are pushed home
    if (!step.overview && phase === 'main') {
      const S2 = app.tl.stateAt(i, fu * 0.5);
      app.rig.evaluate(S2);
      const staged = ids.filter((id) => step.touched.includes(id) && (S2.get(`p.${id}.stage`) ?? 1) >= 0.999);
      if (staged.length) box.union(app.rig.boxOf(staged));
    }
    // context: already-fitted parts right next to the action, so the step is not shown in a void
    if (!step.focus && !box.isEmpty() && phase !== 'after') {
      app.rig.evaluate(S);
      const near = box.clone().expandByScalar(0.035);
      const ctx = new THREE.Box3();
      const size = new THREE.Vector3();
      for (const [id, item] of app.rig.items) {
        if (ids.includes(id) || !item.object.visible || app.robot.parts[id].loose) continue;
        if ((S.get(`p.${id}.stage`) ?? 1) < 1) continue;
        app.rig.boxOf([id], ctx);
        if (ctx.isEmpty() || !ctx.intersectsBox(near)) continue;
        if (ctx.getSize(size).length() > 0.36) continue;
        box.union(ctx);
      }
    }
    if (box.isEmpty()) {
      console.warn(`[xlerobot] step ${step.id}: nothing to frame, showing the work area`);
      box.setFromCenterAndSize(new THREE.Vector3(0, 0.2, 0.4), new THREE.Vector3(0.5, 0.4, 0.5));
    }
    app.rig.evaluate(app.state || app.tl.stateAt(app.index, app.u));
  }
  const pose = app.viewer.poseFor(box, view || step.view || 'frontRight', { pad: (step.pad ?? (step.focus === 'layout' ? 1.06 : step.focus === 'robot' ? 1.14 : 1.3)) * (STILL && step.focus === 'layout' ? 1.25 : 1), minRadius: 0.07 });
  app.poseCache.set(key, pose);
  return pose;
}

function cameraPhase() {
  const st = currentStep();
  return (st.focusU ?? 1) < 1 && app.u > st.focusU ? 'after' : 'main';
}
function frameStep(fly = true) {
  app.camPhase = cameraPhase();
  if (PRESENT) { app.viewer.setPose(cameraAt(app.index, app.u)); return; }
  const pose = poseForStep(app.index, app.camPhase, app.viewOverride);
  if (fly && !reducedMotion) app.viewer.flyTo(pose, 1.0); else app.viewer.setPose(pose);
}

// Draw the one picture that sums a step up (see stillU in timeline.js), from the step's own
// viewpoint. Used with ?present=1&caption=0&still=1 to make the pictures of the printed manual.
function still(i) {
  const st = app.tl.steps[i];
  app.playing = false;
  const changed = i !== app.index;
  app.index = i; app.u = st.stillU; app.explodeOverride = null;
  if (changed) { app.viewOverride = null; renderPanel(); updateHash(); }
  applyState();
  app.viewer.setPose(poseForStep(i, 'still'));
  updateTransport();
  app.viewer.renderNow();
  return { index: i, id: st.id, title: st.title };
}

// Draw one part by itself, lying on the mat the way it does in the parts layout. The mat's
// centimetre grid stays in the picture and gives the scale. For the parts catalogue.
// `ids` shows several parts together: an arm that came assembled is one entry of the catalogue.
function partShot(id, ids = [id]) {
  app.playing = false;
  const show = new Set(ids);
  const S = new Map(app.tl.initialState);
  for (const other of Object.keys(app.robot.parts)) if (!show.has(other)) S.set(`p.${other}.vis`, 0);
  // only the cables that run inside what is shown
  const prefix = ids.length > 1 ? id.split('.')[0] + '.' : null;
  for (const cable of app.cables.items.keys()) if (!prefix || !cable.startsWith(prefix)) S.set(`c.${cable}.draw`, 0);
  for (const set of app.rig.screwSets.keys()) if (!prefix || !set.startsWith(prefix)) S.set(`s.${set}.vis`, 0); // and only its own screws
  S.set('x.ghost', 0);
  app.state = S;
  app.rig.evaluate(S);
  app.cables.evaluate(S);
  for (const m of app.layoutScrews) m.visible = false;
  app.bare = true; // no labels
  const box = app.rig.boxOf(ids);
  app.viewer.setPose(app.viewer.poseFor(box, [0.5, 0.66, 0.56], { pad: 1.18, minRadius: 0.02 }));
  app.viewer.renderNow();
  return { id, size: box.getSize(new THREE.Vector3()).toArray().map((n) => Math.round(n * 1000)) };
}

// The camera as a function of the build clock alone: ease in from where the previous step
// ended, hold this step's framing, and follow the sub-assembly if the step ends by parking it.
function cameraAt(i, u) {
  const steps = app.tl.steps;
  const st = steps[i];
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const mix = (a, b, t) => ({ position: a.position.clone().lerp(b.position, t), target: a.target.clone().lerp(b.target, t) });
  const endOf = (k) => poseForStep(k, (steps[k].focusU ?? 1) < 1 ? 'after' : 'main');
  const main = poseForStep(i, 'main');
  const lead = Math.min(1.2, st.duration * 0.4) / st.duration;
  let pose = i > 0 && u < lead ? mix(endOf(i - 1), main, ease(u / lead)) : main;
  const fu = st.focusU ?? 1;
  if (fu < 1 && u > fu) pose = mix(main, poseForStep(i, 'after'), ease((u - fu) / Math.min(1 - fu, 1.2 / st.duration)));
  return pose;
}

// How much of the picture the camera may fill. The page keeps clear of the buttons along the
// top and the hint along the bottom. In presentation mode the caption covers part of the
// frame, so the picture slides clear of it: to the right on a wide frame, upward on an
// upright one. Without a caption (stills) only a margin for the part names is kept.
function presentShift() {
  const [w, h] = app.viewer.size;
  if (!PRESENT) app.viewer.setViewShift(0, 0, [0.96, 0.82]);
  else if (!CAPTION) app.viewer.setViewShift(0, 0, [1.2, 1.1]); // a part fills well under its bounding box, and nothing moves in a still
  else if (w >= h) app.viewer.setViewShift(0.19, 0, [0.58, 0.94]);
  else app.viewer.setViewShift(0, 0.13, [0.94, 0.68]);
  app.poseCache.clear();
}

function syncViewButtons() {
  for (const b of document.querySelectorAll('#hud-views button')) b.setAttribute('aria-pressed', String(b.dataset.view === app.viewOverride));
}

// ------------------------------------------------------------------------------- step sheet
const SCREW_SVG = (kind) => {
  const d = SCREWS[kind];
  if (!d || d[4] === 'nut') return '<svg width="34" height="20" viewBox="0 0 34 20" aria-hidden="true"><path d="M8 4h10l5 6-5 6H8l-5-6z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="13" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  // drawn to one common scale so the sizes can be compared: 1 mm = 2.2 px (capped)
  const k = 2200;
  const len = Math.min(40, d[1] * k);
  const head = d[2] * k;
  const hh = Math.max(3, d[3] * k);
  const sh = d[0] * k;
  const w = Math.ceil(hh + len + 4);
  const cy = 10;
  return `<svg width="${w}" height="20" viewBox="0 0 ${w} 20" aria-hidden="true"><rect x="1" y="${cy - head / 2}" width="${hh}" height="${head}" rx="1.4" fill="currentColor"/><rect x="${1 + hh}" y="${cy - sh / 2}" width="${len}" height="${sh}" fill="currentColor" opacity="0.7"/></svg>`;
};

const stepHardware = (step) => hardwareOf(step, app.variant);

// Switch between arms as loose parts and arms that came assembled, staying on the same step
// where both builds have it.
function setArms(arms) {
  if (!ARMS[arms] || arms === app.arms) return;
  const id = currentStep().id;
  const wasAt = app.u;
  pause();
  buildVariant(app.variant, arms);
  let i = app.tl.steps.findIndex((s) => s.id === id);
  const same = i >= 0;
  // from a step the other build does not have: the first step that replaces it
  if (!same) i = app.tl.steps.findIndex((s) => s.id === (arms === 'assembled' ? 'a.check' : 'L.base'));
  goTo(Math.max(0, i), { u: same ? Math.max(wasAt, 1) : 0, fly: false });
  if (!same && !reducedMotion) play();
}

// The "gather for this chapter" list as [label, html] rows; the data comes from tutorial/summary.js.
function needsRows(needs) {
  if (!needs) return null;
  const count = (list) => list.map(([name, n]) => `<span class="n"><b>${n}×</b> ${esc(name)}</span>`).join(' ');
  const rows = [];
  const sentence = (list) => esc(list.join(', ').replace(/^./, (c) => c.toUpperCase()));
  if (needs.assembled.length) rows.push(['Came assembled', sentence(needs.assembled)]);
  if (needs.built.length) rows.push(['Built earlier', sentence(needs.built)]);
  if (needs.motors.length) rows.push([needs.motors.length === 1 ? 'Motor' : 'Motors', needs.motors.map((m) => `<b class="tagid">${esc(m)}</b>`).join(' ')]);
  if (needs.horns) rows.push(['Horns', `${needs.horns}, from the motor boxes`]);
  if (needs.parts.length) rows.push(['Parts', esc(needs.parts.map(([name, n]) => (n > 1 ? `${n} × ${name}` : name)).join(', '))]);
  if (needs.screws.length) rows.push(['Screws', count(needs.screws)]);
  if (needs.cables.length) rows.push(['Cables', count(needs.cables)]);
  if (needs.tools.length) rows.push(['Tools', esc(needs.tools.join(', '))]);
  return rows;
}

function renderPanel() {
  const step = currentStep();
  const ch = app.tl.chapters[step.chapterIndex];
  const chNo = step.chapterIndex + 1;
  $('p-kicker').innerHTML = `<b>${chNo}.${String(step.indexInChapter + 1).padStart(2, '0')}</b><span>${esc(ch.title)}</span>${step.kicker ? `<span>· ${esc(step.kicker)}</span>` : ''}`;
  $('p-title').textContent = step.title;
  $('p-text').innerHTML = `<p>${step.text || ''}</p>`;
  const opt = $('p-optional');
  if (ch.optional && step.indexInChapter === 0) {
    opt.hidden = false;
    opt.innerHTML = `<span>${esc(ch.optional)}</span>`;
    const b = document.createElement('button');
    b.type = 'button';
    if (ch.prebuilt === 'arms') {
      // a chapter that builds something a kit may include assembled: offer to leave it out for good
      b.textContent = 'My arms came assembled';
      b.addEventListener('click', () => setArms('assembled'));
    } else {
      b.textContent = 'Skip chapter';
      b.addEventListener('click', () => { const nextCh = app.tl.chapters[step.chapterIndex + 1]; if (nextCh) goTo(nextCh.first, { autoplay: !reducedMotion }); });
    }
    opt.append(b);
  } else opt.hidden = true;

  const needs = step.indexInChapter === 0 ? app.needs[step.chapterIndex] : null;
  $('p-needs').innerHTML = needs
    ? `<details class="needs"${store.get('needsOpen', true) ? ' open' : ''}><summary>Gather for this chapter</summary><dl>${needs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></details>`
    : '';
  $('p-needs').querySelector('details')?.addEventListener('toggle', (e) => store.set('needsOpen', e.target.open));

  const hw = stepHardware(step);
  $('p-hardware').innerHTML = hw.map(([k, n]) => {
    const f = FASTENERS[k];
    return `<li>${SCREW_SVG(k)}<span class="qty">${n}×</span><span class="what"><b>${esc(f ? f.name : k)}</b><span>${esc(f ? f.tool : '')}</span></span></li>`;
  }).join('');
  $('p-warn').innerHTML = (step.warn || []).map((t) => `<li>${t}</li>`).join('');
  $('p-tips').innerHTML = (step.tips || []).map((t) => `<li>${t}</li>`).join('');

  // parts used in this step
  const ids = step.touched.filter((id) => !id.includes(':') && app.robot.parts[id] && app.robot.parts[id].kind !== 'horn');
  const pe = $('p-parts');
  pe.innerHTML = '';
  if (ids.length && ids.length <= 14) {
    const h = document.createElement('div');
    h.className = 'parts-h';
    h.textContent = 'In this step';
    pe.append(h);
    const seen = new Set();
    for (const id of ids) {
      const name = describe(id).name;
      if (seen.has(name)) continue;
      seen.add(name);
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      b.addEventListener('click', () => select(app.selected === id ? null : id));
      b.dataset.part = id;
      pe.append(b);
    }
  }

  const src = SOURCES[step.source];
  $('p-source').innerHTML = src ? `<span class="badge${src.check ? ' derived' : ''}">${esc(src.label)}</span><span>${esc(src.title)}${src.href ? ` <a href="${src.href}" target="_blank" rel="noopener">Open it</a>` : ''}</span>` : '';

  $('p-table').innerHTML = step.table === 'motors' ? motorTable() : step.table === 'kit' ? kitTable() : '';
  const w = $('p-widget');
  w.innerHTML = '';
  if (step.widget === 'explode') {
    w.innerHTML = `<div class="widget"><label for="explode-range"><span>Exploded view</span><span id="explode-val"></span></label><input type="range" id="explode-range" min="0" max="100" value="100"></div>`;
    const r = $('explode-range');
    const sync = () => { $('explode-val').textContent = `${r.value}%`; };
    r.addEventListener('input', () => { pause(); app.u = 1; app.explodeOverride = r.value / 100; sync(); applyState(); updateTransport(); });
    sync();
  } else if (step.widget === 'ids') w.innerHTML = idsWidget();
  else if (step.widget === 'arms') w.innerHTML = armsWidget();
  $('hud-step').textContent = `${VARIANTS[app.variant].short}${app.arms === 'assembled' ? ' · arms assembled' : ''} · ${chNo}.${String(step.indexInChapter + 1).padStart(2, '0')}`;
  $('panel').scrollTop = 0;
  highlightToc();
  if (app.spoken !== `${app.variant}:${step.id}`) { app.spoken = `${app.variant}:${step.id}`; speakStep(); }
  if (PRESENT) {
    $('cap-kicker').innerHTML = `<b>${chNo}.${String(step.indexInChapter + 1).padStart(2, '0')}</b><span>${esc(ch.title)}</span>`;
    $('cap-title').textContent = step.title;
    $('cap-text').innerHTML = step.text || '';
    $('cap-hw').innerHTML = hw.map(([k, n]) => `<li><b>${n}×</b> ${esc(FASTENERS[k]?.name || k)}</li>`).join('');
    $('cap-check').hidden = !src?.check;
  }
  if (TWEAK) renderTweak();
}

function motorTable() {
  let html = '<table class="ids"><tbody>';
  for (const b of MOTOR_PLAN) {
    html += `<tr><th colspan="2">${esc(b.title)}</th></tr>`;
    for (const [id, what] of b.rows) html += `<tr><td>ID ${esc(id)}</td><td>${esc(what)}</td></tr>`;
  }
  return html + '</tbody></table>';
}

// Ticks a builder leaves on the page (kit items checked off, motor IDs written). They are kept in
// this browser only.
const ticks = {
  all: () => store.get('ticks', {}),
  set(key, on) { const t = ticks.all(); if (on) t[key] = 1; else delete t[key]; store.set('ticks', t); },
};

function kitTable() {
  const t = ticks.all();
  let rows = 0;
  let done = 0;
  const row = (key, cells) => { rows++; if (t[key]) done++; return `<tr class="tickrow${t[key] ? ' on' : ''}"><td class="tk"><input type="checkbox" data-tick="${esc(key)}"${t[key] ? ' checked' : ''} aria-label="Got it"></td>${cells}</tr>`; };
  let html = '<tr><th colspan="3">In the kit</th></tr>';
  const inTheKit = app.arms === 'assembled' ? [KIT.armsAssembled, ...KIT.inTheKit.slice(1)] : KIT.inTheKit;
  for (const [n, what] of inTheKit) html += row(`kit:${what}`, `<td>${esc(n)} ×</td><td>${esc(what)}</td>`);
  html += '<tr><th colspan="3">You supply</th></tr>';
  for (const [what, note] of KIT.youSupply) html += row(`you:${what}`, `<td colspan="2"><b>${esc(what)}</b><br><span class="sub">${esc(note)}</span></td>`);
  // counted from the steps of this build option, so it stays right when the steps change
  const kinds = Object.keys(app.totals).sort((a, b) => (FASTENERS[a] ? 0 : 1) - (FASTENERS[b] ? 0 : 1));
  if (kinds.length) {
    html += '<tr><th colspan="3">Screws this build uses</th></tr>';
    for (const k of kinds) html += row(`screw:${k}`, `<td>${app.totals[k]} ×</td><td>${esc(FASTENERS[k]?.name || k)}${FASTENERS[k]?.note ? `<br><span class="sub">${esc(FASTENERS[k].note)}</span>` : ''}</td>`);
  }
  return `<div class="tick-sum"><span id="tick-count">${done} of ${rows} ticked</span><button type="button" id="tick-clear"${done ? '' : ' hidden'}>Clear</button></div><table class="ids ticks"><tbody>${html}</tbody></table>`;
}

// The question that decides how much there is to build: did the two arms come assembled?
function armsWidget() {
  const saved = app.tl.prebuilt.parts.size ? '' : ` It leaves out the two arm chapters (${app.tl.chapters.filter((c) => c.prebuilt === 'arms').reduce((n, c) => n + c.count, 0)} steps).`;
  const b = (key, text) => `<button type="button" data-arms="${key}" aria-pressed="${app.arms === key}">${text}</button>`;
  return `<div class="widget"><label><span>How did your two arms arrive?</span></label><div class="choice">${b('assembled', 'Assembled')}${b('loose', 'As loose parts')}</div><p class="fine">Some kits include both arms already put together. Choose "Assembled" and the guide starts with two finished arms.${saved}</p></div>`;
}

// The sixteen motors as buttons: tick each one when its ID is written. Tapping one also points
// it out in the 3D view.
function idsWidget() {
  const t = ticks.all();
  const order = (p) => 'LRHW'.indexOf(motorLabel(p)[0]) * 100 + p.servoNum; // arms first, as in the ID table
  // only the motors that are loose: those inside arms that came assembled already have their IDs
  const motors = Object.values(app.robot.parts).filter((p) => p.kind === 'servo' && app.tl.helpers.partActive.has(p.id) && !app.tl.prebuilt.parts.has(p.id)).sort((x, y) => order(x) - order(y));
  const chips = motors.map((p) => { const label = motorLabel(p); return `<button type="button" data-motor="${esc(p.id)}" data-tick="id:${label}" aria-pressed="${t[`id:${label}`] ? 'true' : 'false'}">${label}</button>`; }).join('');
  const n = motors.filter((p) => t[`id:${motorLabel(p)}`]).length;
  return `<div class="widget"><label><span>IDs written</span><span id="ids-count">${n} of ${motors.length}</span></label><div class="idchips">${chips}</div><p class="fine">Tick a motor when its ID is set. Tapping one points it out in the 3D view.</p></div>`;
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

// ---------------------------------------------------------------------------------- transport
function updateTransport() {
  const st = currentStep();
  const t = app.tl.timeOf(app.index, app.u);
  const frac = app.tl.total > 0 ? t / app.tl.total : 0;
  $('scrub').value = String(Math.round(frac * 1000));
  $('scrub-fill').style.width = `${frac * 100}%`;
  if (PRESENT) $('cap-fill').style.width = `${frac * 100}%`;
  const ch = app.tl.chapters[st.chapterIndex];
  $('tp-chapter').textContent = ch.title;
  $('tp-count').textContent = `${app.index + 1} / ${app.tl.steps.length}`;
  const ico = $('btn-play').querySelector('.ico');
  const atEnd = app.u >= 1;
  ico.className = 'ico ' + (app.playing ? 'ico-pause' : atEnd && app.stepwise ? 'ico-replay' : 'ico-play');
  $('play-label').textContent = app.playing ? 'Pause' : atEnd ? 'Replay this step' : 'Play';
  $('btn-prev').disabled = app.index === 0 && app.u === 0;
}

function buildScrubChapters() {
  const el = $('scrub-chapters');
  el.innerHTML = '';
  for (const ch of app.tl.chapters) {
    const a = app.tl.steps[ch.first].t0;
    const last = app.tl.steps[ch.first + ch.count - 1];
    const i = document.createElement('i');
    i.style.flex = `${(last.t0 + last.duration - a)} 1 0`;
    if (ch.optional) i.className = 'opt';
    i.title = ch.title;
    el.append(i);
  }
}

function buildToc() {
  const body = $('toc-body');
  body.innerHTML = '';
  app.tl.chapters.forEach((ch, ci) => {
    const wrap = document.createElement('div');
    wrap.className = 'toc-ch';
    wrap.dataset.ch = String(ci);
    const head = document.createElement('button');
    head.type = 'button';
    head.innerHTML = `<span class="n">${ci + 1}</span><span class="t"><b>${esc(ch.title)}</b><span>${esc(ch.summary || '')}</span></span><span class="c">${ch.count}</span>`;
    head.addEventListener('click', () => { goTo(ch.first, { autoplay: !reducedMotion }); closeDrawers(); });
    wrap.append(head);
    const ul = document.createElement('ul');
    ul.className = 'toc-steps';
    for (let k = 0; k < ch.count; k++) {
      const st = app.tl.steps[ch.first + k];
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.step = String(st.index);
      b.dataset.title = st.title;
      // what "Find a step" searches: the title, the text, the notes and the screw sizes
      b.dataset.find = [st.title, st.text, ...(st.tips || []), ...(st.warn || []), ...stepHardware(st).map(([kind]) => FASTENERS[kind]?.name || kind), ch.title].join(' ').replace(/<[^>]+>/g, ' ').toLowerCase();
      b.innerHTML = `<span class="i">${ci + 1}.${String(k + 1).padStart(2, '0')}</span><span class="tt">${esc(st.title)}</span>`;
      b.addEventListener('click', () => { goTo(st.index, { autoplay: !reducedMotion }); closeDrawers(); });
      li.append(b);
      ul.append(li);
    }
    wrap.append(ul);
    body.append(wrap);
  });
  // the same steps laid out for paper, if this copy of the guide was published with its docs/ folder
  const build = `${app.variant}${app.arms === 'assembled' ? '-assembled' : ''}`;
  const manual = new URL(`../docs/manual-${build}.html`, import.meta.url).href;
  const current = () => `${app.variant}${app.arms === 'assembled' ? '-assembled' : ''}`;
  fetch(manual, { method: 'HEAD' }).then((r) => {
    if (!r.ok || build !== current() || body.querySelector('.toc-print')) return;
    const a = document.createElement('a');
    a.className = 'toc-print';
    a.href = manual;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = '<b>Printable manual</b><span>Every step with its picture, laid out for paper or PDF.</span>';
    body.append(a);
  }).catch(() => { /* no docs folder here: no link */ });
}
function highlightToc() {
  const st = currentStep();
  for (const el of document.querySelectorAll('.toc-ch')) {
    const ci = +el.dataset.ch;
    const cur = ci === st.chapterIndex;
    el.classList.toggle('current', cur);
    el.classList.toggle('done', ci < st.chapterIndex); // everything before the current step is behind you
    el.querySelector('.toc-steps').hidden = !cur;
  }
  for (const b of document.querySelectorAll('.toc-steps button')) {
    if (+b.dataset.step === st.index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('done', +b.dataset.step < st.index);
  }
  filterToc();
}

// "Find a step": show only the steps that mention every word typed, in whichever chapter.
function filterToc() {
  const words = $('toc-find').value.toLowerCase().split(/\s+/).filter(Boolean);
  const cur = currentStep().chapterIndex;
  let shown = 0;
  for (const el of document.querySelectorAll('.toc-ch')) {
    let hits = 0;
    for (const b of el.querySelectorAll('.toc-steps button')) {
      const hit = words.every((w) => b.dataset.find.includes(w));
      b.parentElement.hidden = !hit;
      if (hit) hits++;
      // mark the words where they occur in the title
      const tt = b.querySelector('.tt');
      let html = esc(b.dataset.title);
      for (const w of words) if (w.length > 1) html = html.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![^<]*>)`, 'gi'), '<mark>$1</mark>');
      if (tt.innerHTML !== html) tt.innerHTML = html;
    }
    el.hidden = words.length > 0 && hits === 0;
    el.querySelector('.toc-steps').hidden = words.length ? hits === 0 : +el.dataset.ch !== cur;
    shown += hits;
  }
  const none = $('toc-none');
  none.hidden = !(words.length && shown === 0);
  if (!none.hidden) none.textContent = `No step mentions "${$('toc-find').value.trim()}".`;
}

// ------------------------------------------------------------------------------------- labels
function buildLabels() {
  const host = $('labels');
  host.innerHTML = '';
  app.labelEls = [];
  const add = (cls, html, pos, opts = {}) => {
    const el = document.createElement('div');
    el.className = 'lbl3d ' + cls;
    el.innerHTML = html;
    host.append(el);
    app.labelEls.push({ el, pos, ...opts });
  };
  for (const g of app.layout.groups) {
    add('group', `${esc(g.title)}${g.supplied ? '<span class="you">you supply</span>' : ''}${g.note ? `<small>${esc(g.note)}</small>` : ''}`,
      new THREE.Vector3(g.box.x0, 0, g.box.z1 + 0.012), { kind: 'group' });
  }
  // what came assembled stands in front of the layout, with its own caption
  if (app.tl.prebuilt.frames.size) {
    app.rig.evaluate(app.tl.initialState);
    for (const frame of app.tl.prebuilt.frames) {
      const name = PREBUILT_NAMES[frame];
      if (!name) continue;
      const box = app.rig.boxOf(app.tl.helpers.allParts(frame).filter((id) => app.tl.prebuilt.parts.has(id)));
      if (box.isEmpty()) continue;
      add('group', `${esc(name)}<small>came assembled</small>`, new THREE.Vector3(box.min.x, 0, box.max.z + 0.012), { kind: 'group' });
    }
    if (app.state) app.rig.evaluate(app.state);
  }
  for (const [id, cell] of app.layout.extras) {
    const k = id.split(':')[1];
    add('qty', `${esc(FASTENERS[k]?.name || k)} · ${app.totals[k]}×`, new THREE.Vector3(cell.x, 0.004, cell.z - cell.d / 2 + 0.004), { kind: 'qty' });
  }
  // one floating label for the selected part and up to three for the parts being fitted
  for (let i = 0; i < 4; i++) add('part', '', new THREE.Vector3(), { kind: 'part', slot: i });
  $('leaders').innerHTML = '';
}

const _box = new THREE.Box3();
function updateLabels() {
  const v = app.viewer;
  if (!app.labelEls.length || !app.state) return;
  if (app.bare) { for (const L of app.labelEls) L.el.style.display = 'none'; $('leaders').innerHTML = ''; return; }
  const camDist = v.camera.position.distanceTo(v.controls.target);
  const step = currentStep();
  const layoutView = step.focus === 'layout' || step.chapter === 'prep';
  const groupsOk = camDist < 12;
  const out = {};
  // which parts get a callout: the selection first, then what this step is fitting right now
  const callouts = [];
  if (app.selected && app.rig.items.get(app.selected)?.object.visible) callouts.push(app.selected);
  if (STILL) {
    // a still names what this step adds, wherever it is by now
    for (const id of step.placed) {
      if (callouts.length >= 4) break;
      if (app.robot.parts[id].kind !== 'horn' && !callouts.some((c) => describe(c).name === describe(id).name)) callouts.push(id);
    }
  } else if (app.showLabels && app.u < 0.98) {
    for (const id of step.touched) {
      if (callouts.length >= 3) break;
      if (id.includes(':') || callouts.includes(id)) continue;
      const p = app.robot.parts[id];
      if (!p || p.kind === 'horn') continue;
      const hl = app.state.get(`p.${id}.hl`) || 0;
      // only parts that have left the layout and are not home yet: a part that is merely
      // pointed out where it lies (numbering the motors) needs no callout
      const stage = app.state.get(`p.${id}.stage`) ?? 1;
      const moving = stage > 0.001 && ((app.state.get(`p.${id}.seat`) ?? 1) < 1 || stage < 1);
      if (hl > 0.5 && moving) callouts.push(id);
    }
  }
  let lines = '';
  const used = [];
  const taken = [];
  const free = (x, y, w, h) => {
    for (const r of taken) if (x < r[0] + r[2] && x + w > r[0] && y < r[1] + r[3] && y + h > r[1]) return false;
    taken.push([x, y, w, h]);
    return true;
  };
  for (const L of app.labelEls) {
    let show = false;
    let x = 0;
    let y = 0;
    if (L.kind === 'group' || L.kind === 'qty') {
      show = app.showLabels && layoutView && groupsOk && app.layoutShare > 0.85;
      if (show) { const p = v.project(L.pos, out); if (!p) show = false; else { x = p.x; y = p.y + (L.kind === 'qty' ? 0 : 4); } }
      if (show && L.kind === 'qty' && camDist > 3.4) show = false;
      if (show) {
        if (!L.w) { L.el.style.display = ''; L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
        const rx = L.kind === 'group' ? x : x - L.w / 2;
        const ry = L.kind === 'group' ? y : y - L.h / 2;
        if (rx < 4 || rx + L.w > v.size[0] - 4 || ry < 40 || ry + L.h > v.size[1] - 4 || !free(rx - 3, ry - 2, L.w + 6, L.h + 4)) show = false;
      }
    } else {
      const id = callouts[L.slot];
      if (id) {
        app.rig.boxOf([id], _box);
        if (!_box.isEmpty()) {
          const c = _box.getCenter(new THREE.Vector3());
          const p = v.project(c, out);
          // no callout while the part is still outside the picture: its label would sit at the edge, pointing off-screen
          if (p && p.x >= 0 && p.x <= v.size[0] && p.y >= 0 && p.y <= v.size[1]) {
            const top = v.project(new THREE.Vector3(c.x, _box.max.y, c.z), {});
            const ax = p.x;
            const ay = p.y;
            const k = STILL ? 1.45 : 1; // stills use larger names
            x = ax + 70 * k;
            y = (top ? top.y : ay) - 34 * k;
            // keep callouts apart and on screen
            for (const u of used) if (Math.abs(u.y - y) < 24 * k && Math.abs(u.x - x) < 150 * k) y = u.y - 26 * k;
            x = Math.max(70, Math.min(v.size[0] - 80, x));
            y = Math.max(PRESENT ? 24 : 106, Math.min(v.size[1] - 20, y)); // stay below the row of buttons
            used.push({ x, y });
            if (L.el.dataset.part !== id) { L.el.textContent = describe(id).name; L.el.dataset.part = id; }
            lines += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + 10).toFixed(1)}"/><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.6"/>`;
            show = true;
          }
        }
      }
    }
    if (show) {
      L.el.style.display = '';
      L.el.style.transform = L.kind === 'group' ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    } else L.el.style.display = 'none';
  }
  $('leaders').innerHTML = lines;
}

// ------------------------------------------------------------------------------------ picking
function select(id) {
  app.selected = id;
  const card = $('pick');
  if (!id) { card.hidden = true; }
  else {
    const d = describe(id);
    const part = app.robot.parts[id];
    const where = part?.supplied || part?.loose || id.startsWith('C.') || id.startsWith('E.') ? 'You supply this' : 'In the kit';
    card.hidden = false;
    card.innerHTML = `<h3>${esc(d.name)}</h3><p>${esc(d.note || '')}</p><div class="id">${esc(where)}${TWEAK ? ` · id ${esc(id)} · frame ${esc(part?.frame || '')}` : ''}</div>`;
  }
  for (const b of document.querySelectorAll('#p-parts button')) b.setAttribute('aria-pressed', String(b.dataset.part === id));
  app.dirty = true;
  applyState();
  if (TWEAK) renderTweak();
}

function wirePicking() {
  const canvas = app.viewer.renderer.domElement;
  let down = null;
  // event timestamps, not handler time: a slow frame between the two events must not turn a tap into a drag
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = e.timeStamp - down.t < 450;
    down = null;
    if (moved > 6 || !quick) return;
    const hit = app.rig.pick(app.viewer.raycastFromEvent(e));
    select(hit ? (hit.id === app.selected ? null : hit.id) : null);
  });
}

// ----------------------------------------------------------------------------------------- UI
function closeDrawers() {
  // a field inside a drawer must not keep the keyboard once the drawer is gone: the arrow keys
  // and the other shortcuts are ignored while a field has the focus
  if (document.activeElement?.closest('.drawer')) document.activeElement.blur();
  for (const id of ['toc', 'settings']) $(id).hidden = true;
  $('scrim').hidden = true;
  $('btn-toc').setAttribute('aria-expanded', 'false');
  $('btn-settings').setAttribute('aria-expanded', 'false');
}
function openDrawer(id, btn) {
  closeDrawers();
  $(id).hidden = false;
  $('scrim').hidden = false;
  $(btn).setAttribute('aria-expanded', 'true');
  if (id === 'toc') document.querySelector('.toc-ch.current')?.scrollIntoView({ block: 'nearest' });
}

// ---- at the bench: hands are busy, so the page can read the step out and keep the screen awake
const canSpeak = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
const canStayAwake = 'wakeLock' in navigator;
const plainText = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.replace(/\s+/g, ' ').trim(); };

function speakStep() {
  if (!canSpeak) return;
  try {
    speechSynthesis.cancel();
    if (!app.speak || PRESENT || !navigator.userActivation?.hasBeenActive) return; // browsers refuse speech before the first tap or key
    const step = currentStep();
    const parts = [`${step.title}.`, plainText(step.text), ...(step.warn || []).map((w) => `Warning. ${plainText(w)}`)];
    const hw = stepHardware(step).map(([k, n]) => `${n} ${(FASTENERS[k]?.name || k).replace(/×/g, 'by')}`);
    if (hw.length) parts.push(`You need ${hw.join(', ')}.`);
    const u = new SpeechSynthesisUtterance(parts.join(' ').replace(/×/g, ' by '));
    u.lang = 'en';
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch { /* speech is a convenience: never let it break a step */ }
}
function setSpeak(on, persist = true) {
  app.speak = !!on && canSpeak;
  if (persist) store.set('speak', app.speak);
  speakStep();
}

let wakeLock = null;
async function setAwake(on, persist = true) {
  app.awake = !!on && canStayAwake;
  if (persist) store.set('awake', app.awake);
  try {
    if (app.awake && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
    else if (!app.awake && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* refused (battery saver, or not allowed in this frame): the page works without it */ }
}

const GFX = { auto: ['Auto', 'Sharp at first; drops to a lighter picture if this device cannot keep up.'], sharp: ['Sharp', 'Full detail and soft shadows.'], fast: ['Fast', 'Fewer pixels and no shadows, for slow phones and old laptops.'] };
function setGraphics(mode, persist = true) {
  app.gfx = GFX[mode] ? mode : 'auto';
  app.viewer.autoQuality = app.gfx === 'auto';
  app.viewer.onQuality = showGraphics;
  app.viewer.setQuality(app.gfx === 'fast' ? 2 : 0);
  if (persist) store.set('gfx', app.gfx);
  showGraphics();
}
function showGraphics() {
  for (const b of document.querySelectorAll('#set-gfx button')) b.setAttribute('aria-pressed', String(b.dataset.key === app.gfx));
  const note = $('gfx-note');
  if (note) note.textContent = app.gfx === 'auto' && app.viewer.quality > 0 ? 'Auto has switched to a lighter picture because this device was drawing slowly. Choose Sharp to force full detail.' : GFX[app.gfx][1];
}

function setCartColour(key, persist = true) {
  const c = CART_COLOURS[key] || CART_COLOURS.sage;
  app.materials.get('cartPaint').color.set(c[1]);
  app.materials.get('cartMesh').color.set(c[1]);
  app.cartColour = key in CART_COLOURS ? key : 'sage';
  app.rig?.refreshLooks();
  if (persist) store.set('cart', app.cartColour);
  app.dirty = true;
  for (const b of document.querySelectorAll('#set-cart button')) b.setAttribute('aria-pressed', String(b.dataset.key === app.cartColour));
}

function wireUi() {
  for (const b of document.querySelectorAll('.variant button')) {
    b.addEventListener('click', () => {
      if (b.dataset.variant === app.variant) return;
      const id = currentStep().id;
      pause();
      buildVariant(b.dataset.variant);
      const same = app.tl.steps.findIndex((s) => s.id === id);
      goTo(same >= 0 ? same : 0, { u: same >= 0 ? 1 : 0, fly: false });
      if (same < 0 && !reducedMotion) play();
    });
  }
  $('arms-toggle').addEventListener('click', () => setArms(app.arms === 'assembled' ? 'loose' : 'assembled'));
  $('btn-play').addEventListener('click', () => {
    if (app.playing) pause();
    else if (app.u >= 1 && app.stepwise) { app.u = 0; app.explodeOverride = null; app.playing = true; if (app.follow) frameStep(true); updateTransport(); }
    else play();
  });
  $('btn-next').addEventListener('click', next);
  $('btn-prev').addEventListener('click', prev);
  $('btn-reframe').addEventListener('click', () => { app.viewOverride = null; syncViewButtons(); app.viewer.userMoved = false; frameStep(true); });
  for (const [key, label] of VIEW_BUTTONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.view = key;
    b.textContent = label;
    b.title = `Look at this step from the ${label.toLowerCase()}`;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { app.viewOverride = key; syncViewButtons(); app.viewer.userMoved = false; frameStep(true); });
    $('hud-views').append(b);
  }
  $('scrub').addEventListener('input', (e) => {
    const wanted = +e.target.value; // read before pause() refreshes the slider from the current position
    pause();
    const { index, u } = app.tl.locate((wanted / 1000) * app.tl.total);
    const changed = index !== app.index;
    app.index = index; app.u = u; app.explodeOverride = null;
    if (changed) { app.viewOverride = null; syncViewButtons(); $('resume').hidden = true; renderPanel(); if (app.follow) frameStep(true); updateHash(); }
    applyState();
    updateTransport();
  });
  $('opt-speed').addEventListener('change', (e) => { app.speed = +e.target.value; store.set('speed', app.speed); });
  $('opt-stepwise').addEventListener('change', (e) => { app.stepwise = e.target.checked; store.set('stepwise', app.stepwise); updateTransport(); });
  $('opt-follow').addEventListener('change', (e) => { app.follow = e.target.checked; store.set('follow', app.follow); if (app.follow) frameStep(true); });
  $('opt-labels').addEventListener('change', (e) => { app.showLabels = e.target.checked; store.set('labels', app.showLabels); app.viewer.dirty = true; });
  $('lbl-speak').hidden = !canSpeak;
  $('lbl-awake').hidden = !canStayAwake;
  $('set-bench').hidden = !canSpeak && !canStayAwake;
  $('opt-speak').checked = !!app.speak;
  $('opt-awake').checked = !!app.awake;
  $('opt-speak').addEventListener('change', (e) => setSpeak(e.target.checked));
  $('opt-awake').addEventListener('change', (e) => setAwake(e.target.checked));
  // a wake lock is dropped whenever the page is hidden: take it again on return
  document.addEventListener('visibilitychange', () => { if (app.awake && document.visibilityState === 'visible') setAwake(true, false); });
  $('opt-ghost').addEventListener('change', (e) => { app.ghost = e.target.checked; store.set('ghost', app.ghost); app.rig.setGhost({ on: app.ghost }); app.dirty = true; });
  $('btn-toc').addEventListener('click', () => ($('toc').hidden ? openDrawer('toc', 'btn-toc') : closeDrawers()));
  $('btn-settings').addEventListener('click', () => ($('settings').hidden ? openDrawer('settings', 'btn-settings') : closeDrawers()));
  $('toc-close').addEventListener('click', closeDrawers);
  $('toc-find').addEventListener('input', filterToc);
  $('toc-find').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = document.querySelector('.toc-ch:not([hidden]) .toc-steps li:not([hidden]) button');
    if (first && $('toc-find').value.trim()) first.click();
  });
  $('settings-close').addEventListener('click', closeDrawers);
  $('scrim').addEventListener('click', closeDrawers);

  // ticks: kit items in the checklist table, motors in the ID widget
  $('p-table').addEventListener('change', (e) => {
    const box = e.target.closest('input[data-tick]');
    if (!box) return;
    ticks.set(box.dataset.tick, box.checked);
    box.closest('tr').classList.toggle('on', box.checked);
    const boxes = [...$('p-table').querySelectorAll('input[data-tick]')];
    const done = boxes.filter((b) => b.checked).length;
    $('tick-count').textContent = `${done} of ${boxes.length} ticked`;
    $('tick-clear').hidden = !done;
  });
  $('p-table').addEventListener('click', (e) => {
    if (e.target.id !== 'tick-clear') return;
    for (const b of $('p-table').querySelectorAll('input[data-tick]')) ticks.set(b.dataset.tick, false);
    $('p-table').innerHTML = kitTable();
  });
  $('p-widget').addEventListener('click', (e) => {
    const choice = e.target.closest('button[data-arms]');
    if (choice) { setArms(choice.dataset.arms); return; }
    const chip = e.target.closest('button[data-motor]');
    if (!chip) return;
    const on = chip.getAttribute('aria-pressed') !== 'true';
    chip.setAttribute('aria-pressed', String(on));
    ticks.set(chip.dataset.tick, on);
    const chips = [...$('p-widget').querySelectorAll('button[data-motor]')];
    $('ids-count').textContent = `${chips.filter((c) => c.getAttribute('aria-pressed') === 'true').length} of ${chips.length}`;
    select(on ? chip.dataset.motor : null);
  });
  const fil = $('set-filament');
  for (const [key, f] of Object.entries(FILAMENTS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.key = key;
    b.innerHTML = `<i style="background:#${f.color.toString(16).padStart(6, '0')}"></i>${esc(f.label)}`;
    b.setAttribute('aria-pressed', String(app.materials.filament === key));
    b.addEventListener('click', () => {
      app.materials.setFilament(key);
      store.set('filament', key);
      app.rig.refreshLooks();
      for (const o of fil.children) o.setAttribute('aria-pressed', String(o.dataset.key === key));
      app.dirty = true;
    });
    fil.append(b);
  }
  for (const [key, g] of Object.entries(GFX)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.key = key;
    b.textContent = g[0];
    b.addEventListener('click', () => setGraphics(key));
    $('set-gfx').append(b);
  }
  showGraphics();
  const cc = $('set-cart');
  for (const [key, c] of Object.entries(CART_COLOURS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.key = key;
    b.innerHTML = `<i style="background:#${c[1].toString(16).padStart(6, '0')}"></i>${esc(c[0])}`;
    b.setAttribute('aria-pressed', String(app.cartColour === key));
    b.addEventListener('click', () => setCartColour(key));
    cc.append(b);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawers(); e.target.blur?.(); return; }
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { next(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { prev(); e.preventDefault(); }
    else if (e.key === ' ') { $('btn-play').click(); e.preventDefault(); }
    else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key >= '1' && e.key <= '5') document.querySelectorAll('#hud-views button')[+e.key - 1]?.click();
    else if (e.key === '0') $('btn-reframe').click();
    else if (e.key === '/') { openDrawer('toc', 'btn-toc'); $('toc-find').focus(); $('toc-find').select(); e.preventDefault(); }
  });
  window.addEventListener('hashchange', () => {
    const h = parseHash();
    if (!h) return;
    if ((h.variant !== app.variant && VARIANTS[h.variant]) || (h.arms && h.arms !== app.arms)) { pause(); buildVariant(VARIANTS[h.variant] ? h.variant : app.variant, h.arms || app.arms); }
    const i = app.tl.steps.findIndex((s) => s.id === h.step);
    if (i >= 0 && i !== app.index) goTo(i, { u: 1 });
  });
  wirePicking();
}

// #cart-L-j1-horns  <->  variant "cart", step id "L.j1.horns"
function parseHash() {
  const m = /^#(kit|cart)-([A-Za-z0-9-]+)$/.exec(location.hash || '');
  if (!m) return null;
  const want = m[2];
  const all = CHAPTERS.flatMap((c) => c.steps || []);
  const st = all.find((s) => s.id.replace(/[^A-Za-z0-9]+/g, '-') === want);
  return { variant: m[1], step: st?.id, arms: armsFor(st?.id) };
}
// A step that only one of the two arm cases has decides the case: a link to "Fit the left
// wrist camera" is a link into the build with assembled arms.
function armsFor(stepId) {
  const ch = stepId && CHAPTERS.find((c) => (c.steps || []).some((s) => s.id === stepId));
  if (!ch) return undefined;
  if (ch.ifPrebuilt === 'arms') return 'assembled';
  if (ch.prebuilt === 'arms') return 'loose';
  return undefined;
}
function updateHash() {
  const st = currentStep();
  const h = `#${app.variant}-${st.id.replace(/[^A-Za-z0-9]+/g, '-')}`;
  if (location.hash !== h) { try { history.replaceState(null, '', h); } catch { /* sandboxed frame */ } }
  // remember how far the build has got (the overview is not part of the build)
  if (!st.overview && !PRESENT) store.set('pos', { variant: app.variant, step: st.id });
}

// A visit that starts at the top offers to go back to where the last one stopped.
function offerResume(saved) {
  if (!saved || saved.variant !== app.variant) return;
  const i = app.tl.steps.findIndex((s) => s.id === saved.step);
  const firstBuild = app.tl.steps.findIndex((s) => !s.overview);
  if (i <= firstBuild) return;
  const st = app.tl.steps[i];
  const el = $('resume');
  el.innerHTML = `<button type="button" id="resume-go"><span class="k">Continue where you stopped</span><span class="t"><b>${st.chapterIndex + 1}.${String(st.indexInChapter + 1).padStart(2, '0')}</b> ${esc(st.title)}</span></button><button type="button" id="resume-no" title="Dismiss"><span class="ico ico-x" aria-hidden="true"></span><span class="sr">Dismiss</span></button>`;
  el.hidden = false;
  $('hint').hidden = true;
  $('resume-go').addEventListener('click', () => goTo(i, { autoplay: !reducedMotion }));
  $('resume-no').addEventListener('click', () => { el.hidden = true; });
}

// -------------------------------------------------------------------------------- tweak mode
// ?tweak=1 turns the step sheet into an editor: change the JSON of the current step, press
// Apply to recompile and preview, then copy it back into tutorial/steps.js.
function renderTweak() {
  const host = $('p-tweak');
  host.hidden = false;
  const step = currentStep();
  const authored = app.chaptersData.flatMap((c) => c.steps || []).find((s) => s.id === step.id);
  const clean = (({ id, title, text, view, focus, pad, source, tips, warn, hardware, actions }) => ({ id, title, text, view, focus, pad, source, tips, warn, hardware, actions }))(authored || step);
  const sel = app.selected;
  const anchors = sel ? Object.keys(app.robot.anchors).filter((a) => a.startsWith(sel + ':')) : [];
  host.innerHTML = `<h2>Tweak this step</h2>
    <textarea id="tw-json" spellcheck="false"></textarea>
    <div class="row"><button type="button" id="tw-apply">Apply</button><button type="button" id="tw-copy">Copy JSON</button><button type="button" id="tw-cam">Copy camera</button></div>
    <pre id="tw-info"></pre>`;
  $('tw-json').value = JSON.stringify(clean, null, 2);
  const warn = [...new Set(app.tl.warnings)];
  $('tw-info').textContent = `views: ${Object.keys(VIEWS).join(', ')}\nspots: ${Object.keys(SPOTS).join(', ')}\n${sel ? `selected: ${sel}\nanchors: ${anchors.join(', ') || '(none)'}\n` : 'tap a part to see its id and anchors\n'}${warn.length ? `\nwarnings:\n${warn.join('\n')}` : ''}`;
  $('tw-apply').addEventListener('click', () => {
    let edited;
    try { edited = JSON.parse($('tw-json').value); } catch (e) { $('tw-info').textContent = 'JSON error: ' + e.message; return; }
    app.chaptersData = app.chaptersData.map((c) => ({ ...c, steps: (c.steps || []).map((s) => (s.id === step.id ? { ...s, ...edited } : s)) }));
    const keep = app.index;
    buildVariant(app.variant);
    goTo(keep, { autoplay: true });
  });
  const copy = (text) => navigator.clipboard?.writeText(text).catch(() => { $('tw-json').select(); });
  $('tw-copy').addEventListener('click', () => copy($('tw-json').value));
  $('tw-cam').addEventListener('click', () => {
    const c = app.viewer.camera.position.clone().sub(app.viewer.controls.target).normalize();
    copy(`view: [${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)}]`);
  });
}

boot();
