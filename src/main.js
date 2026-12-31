// App controller: loads the assets, builds the robot for the chosen build option, compiles the
// timeline and wires the 3D view to the step sheet and the transport.
import * as THREE from '../vendor/three/three.module.min.js';
import { loadAssets } from './engine/assets.js';
import { MotionDetail } from './engine/motion.js';
import { Materials, FILAMENTS } from './engine/materials.js';
import { buildRobot } from './engine/robot.js';
import { Rig } from './engine/rig.js';
import { compileTimeline } from './engine/timeline.js';
import { arrange, layoutFasteners } from './engine/director.js';
import { benchCamera, benchState, buildKey, followsGreeting, inspect, releaseBench, visibleShots } from './engine/workbench.js';
import { guides } from './guides.js';
import { initPlayer } from './player.js';
import { connectMcp, takeMcpToken } from './mcp.js';
import { Viewer, VIEWS, VIEW_BUTTONS } from './engine/viewer.js';
import { Cables } from './engine/cables.js';
import { buildModel, screwGeometry, cartLayout } from './models/index.js';
import { SCREWS } from './models/dims.js';
import { chapters as CHAPTERS, STEP_ALIASES } from '../tutorial/steps.js';
import { VARIANTS, ARMS, PREBUILT_NAMES, KIT, MOTOR_PLAN, describe, LOOSE_PARTS, SPOTS, cableDefs, FASTENERS, SOURCES } from '../tutorial/kit.js';
import { chapterNeeds, stepHardware as hardwareOf, motorLabel, partsCatalogue } from '../tutorial/summary.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const portable = !!document.getElementById('packed-guide');
const TWEAK = params.has('tweak');
// ?present=1 swaps the controls for captions and drives the camera from the timeline alone,
// so any moment looks the same every time it is shown. tools/record_video.cjs uses it.
const PRESENT = params.has('present');
const CAPTION = PRESENT && params.get('caption') !== '0'; // &caption=0: the picture alone
const STILL = PRESENT && params.has('still'); // &still=1: one picture per step, new parts named (tools/render_steps.cjs)
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const CART_COLOURS = { sage: ['Grey-green', 0x8fa39a], white: ['White', 0xe7e5df], yellow: ['Yellow', 0xe2b227], black: ['Black', 0x2a2c30] };

const resolveStep = (id) => Object.hasOwn(STEP_ALIASES, id) ? STEP_ALIASES[id] : id;
const mcpToken = !portable && !PRESENT && !TWEAK && takeMcpToken();
let sendToMcp;
// A linked tab has its own progress. Never mix a server's checklist with
// work saved in a standalone guide, even if the loopback port is reused.
const session = mcpToken && new Map();
const store = {
  get(k, d) {
    if (session) return session.get(k) ?? d;
    try { const v = localStorage.getItem('xle.' + k); return v === null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    if (session) { session.set(k, v); return; }
    try { localStorage.setItem('xle.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ }
  },
};

const app = {
  variant: 'cart', assets: null, materials: null, viewer: null, rig: null, cables: null, tl: null, robot: null,
  layout: null, index: 0, u: 0, playing: false, speed: 1, stepwise: true, follow: true, showLabels: true,
  explodeOverride: null, selected: null, poseCache: new Map(), chaptersData: CHAPTERS, labelEls: [], state: null,
  detail: null, layoutScrews: [], dirty: true, ghost: true, viewOverride: null, needs: [], totals: {},
};
window.__xle = app; // handy in the console and for automated checks
app.api = {
  detail: (n, auto) => showDetail(n, auto), goTo: (...a) => goTo(...a), play: () => play(), pause: () => pause(), buildVariant: (v, arms) => buildVariant(v, arms), setArms: (arms) => setArms(arms), select: (id) => select(id),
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
    app.assets = await loadAssets(portable ? '' : new URL('../assets/', import.meta.url).href, (p, note) => { $('load-fill').style.width = `${Math.round(p * 100)}%`; $('load-note').textContent = note; });
  } catch (e) { return fail(`${e.message}. Check the files under assets/ and reload.`); }

  app.viewer.motion = new MotionDetail(app.assets);
  app.materials = new Materials();
  const fil = store.get('filament', 'frost');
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
  const arms = params.get('arms') || fromHash?.arms || armsFor(resolveStep(params.get('step'))) || store.get('arms', 'loose');
  app.arms = ARMS[arms] ? arms : 'loose';
  const saved = store.get('pos', null); // where the last visit stopped; read before it is overwritten
  presentShift(); // before any camera pose is worked out
  buildVariant(VARIANTS[variant] ? variant : 'cart');
  wireUi();
  initPlayer(app, buildLabel);
  const startId = resolveStep(params.get('step') || fromHash?.step);
  const start = startId ? app.tl.steps.findIndex((s) => s.id === startId) : -1;
  goTo(start >= 0 ? start : 0, { u: params.has('u') ? +params.get('u') : (start >= 0 || reducedMotion ? 1 : 0), fly: false, auto: true });
  if (!PRESENT && start < 0) offerResume(saved);
  $('app').dataset.ready = '1';
  app.viewer.onFrame(tick);
  app.viewer.afterRender = updateLabels;
  app.viewer.onResize = () => { app.poseCache.clear(); presentShift(); if ((app.follow || app.detail) && !app.viewer.userMoved) frameStep(false); };
  app.viewer.onUserCamera = () => { $('hint').classList.add('gone'); if (app.viewOverride) { app.viewOverride = null; syncViewButtons(); } };
  if (mcpToken) sendToMcp = connectMcp(mcpToken, applyMcpState);
  else if (!PRESENT && params.get('film') === '1') $('btn-film').click();
  else if (!reducedMotion && !startId && !params.has('static')) play();
  setTimeout(() => $('hint').classList.add('gone'), 9000);
}

function fail(message) {
  const card = document.querySelector('.load-card');
  card.classList.add('error');
  card.querySelector('.load-title').textContent = 'Could not start the 3D view';
  $('load-note').textContent = message;
  card.querySelector('.load-bar').hidden = true;
  $('load-manuals').hidden = false;
}

function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function applyTheme() {
  const dark = cssVar('color-scheme').includes('dark') || getComputedStyle(document.documentElement).colorScheme.includes('dark');
  document.documentElement.classList.toggle('night', dark);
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
  releaseBench(app);
  app.detail = app.state = null;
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

  const { layout, totals, kinds } = arrange({ rig, robot, tl, variant });
  Object.assign(app, { robot, rig, cables, tl, layout, totals, kinds });
  app.layoutScrews = layoutFasteners(app);
  for (const m of app.layoutScrews) v.scene.add(m);
  app.needs = chapterNeeds(tl, robot, variant).map(needsRows);

  // the mat covers the layout and the work area in front of it
  const matBox = layout.bounds.clone();
  matBox.expandByPoint(new THREE.Vector3(-1.35, 0, 1.3));
  matBox.expandByPoint(new THREE.Vector3(1.35, 0, 1.3));
  v.setMatBounds(matBox, 0.14);

  v.scene.add(rig.root);
  v.scene.add(cables.group);
  if (tl.warnings.length) console.warn('[xlerobot] timeline warnings:\n' + [...new Set(tl.warnings)].join('\n'));

  const done = store.get('done.' + buildKey(app), []);
  app.completed = new Set(Array.isArray(done) ? done : []);
  buildLabels();
  buildToc();
  buildScrubChapters();
  for (const b of document.querySelectorAll('.variant button')) {
    b.setAttribute('aria-checked', String(b.dataset.variant === variant));
    b.tabIndex = b.dataset.variant === variant ? 0 : -1;
  }
  $('set-cart-wrap').hidden = variant !== 'cart';
  $('about-text').innerHTML = `An independent guide to the ${esc(KIT.product)}. Check your revision against the <a href="https://www.youtube.com/watch?v=4bXCFw57T60" target="_blank" rel="noopener">WowRobo video</a> (<a href="https://www.bilibili.com/video/BV1JpiqBfEuf/" target="_blank" rel="noopener">Bilibili</a>) and <a href="https://xlerobot.readthedocs.io/en/latest/" target="_blank" rel="noopener">official documentation</a>. They take precedence. Steps marked “Check this step” include assumptions from CAD or photos. <a href="docs/assumptions.md" target="_blank" rel="noopener">Read the assumptions</a>.`;
  store.set('variant', variant);
  store.set('arms', app.arms);
  $('arms-toggle').setAttribute('aria-pressed', String(app.arms === 'assembled'));
}

// --------------------------------------------------------------------------------- playback
function currentStep() { return app.tl.steps[app.index]; }

function sharePosition(checked) {
  sendToMcp?.({ build: buildKey(app), step: currentStep().id, view: app.detail ? app.detail.number + 1 : null }, checked);
}

function applyMcpState({ build, step, view, completed }) {
  const changed = build !== buildKey(app);
  if (changed) {
    const [variant, arms = 'loose'] = build.split('-');
    buildVariant(variant, arms);
  }
  app.completed = new Set(completed);
  store.set('done.' + build, completed);
  const index = app.tl.steps.findIndex((s) => s.id === step);
  if (index < 0) throw new Error('Unknown MCP step');
  if (changed || index !== app.index) goTo(index, { u: 1 });
  else highlightToc();
  const detail = view === null ? null : view - 1;
  if (detail !== (app.detail?.number ?? null)) showDetail(detail, false);
}

// Navigation changes the build clock. Looking at an individual fastener
// only changes the inspection clock, so returning to the step is lossless.
function goTo(index, { u = 0, fly = false, autoplay = false, auto = false } = {}) {
  const n = app.tl.steps.length;
  app.playing = false;
  app.detail = null;
  app.index = Math.max(0, Math.min(n - 1, index));
  app.u = Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0;
  if (reducedMotion && autoplay && !auto) { app.u = 1; autoplay = false; }
  app.explodeOverride = null;
  app.selected = null;
  app.viewOverride = null;
  syncViewButtons();
  if (!auto) $('resume').hidden = true;
  $('pick').hidden = true;
  app.viewer.userMoved = false;
  renderPanel();
  applyState();
  if (app.follow || !app.viewer.frames) frameStep(fly);
  if (autoplay) play(); else updateTransport();
  updateHash();
  sharePosition();
}

function showDetail(number, autoplay = !reducedMotion) {
  const d = inspect(app, app.index, number);
  const closing = !d;
  app.detail = d;
  app.playing = !!(d && d.end > d.start && autoplay);
  if (d && !app.playing) d.u = d.end;
  app.selected = app.viewOverride = null;
  $('pick').hidden = $('resume').hidden = true;
  for (const button of document.querySelectorAll('#p-parts button')) button.setAttribute('aria-pressed', 'false');
  app.viewer.userMoved = false;
  syncViewButtons();
  syncDetail();
  applyState();
  frameStep(false);
  updateTransport();
  if (closing && $('detail-back').matches(':focus')) $('btn-reframe').focus();
  sharePosition();
}

function play() {
  if (app.detail) {
    const d = app.detail;
    if (d.end === d.start) { showDetail(null); app.u = 0; }
    else if (d.u >= d.end) d.u = d.start;
  }
  if (!app.detail && app.u >= 1) {
    if (app.stepwise) {
      app.u = 0;
      app.explodeOverride = null;
    } else {
      goTo((app.index + 1) % app.tl.steps.length, { autoplay: true, auto: true });
      return;
    }
  }
  app.playing = true;
  applyState();
  updateTransport();
}
function pause() { app.playing = false; updateTransport(); }

function next() {
  if (app.index < app.tl.steps.length - 1) goTo(app.index + 1, { autoplay: true });
  else goTo(app.index, { u: 1 });
}
function prev() { goTo(Math.max(0, app.index - 1), { autoplay: true }); }

function tick(dt) {
  if (app.playing) {
    const d = app.detail;
    if (d) {
      d.u = Math.min(d.end, d.u + dt * app.speed * (d.end - d.start) / d.seconds);
      if (d.u >= d.end) app.playing = false;
    } else {
      app.u += (dt * app.speed) / Math.max(0.05, currentStep().duration);
      if (app.u >= 1) {
        app.u = 1;
        if (app.stepwise || app.index >= app.tl.steps.length - 1) app.playing = false;
        else { goTo(app.index + 1, { autoplay: true, auto: true }); return; }
      }
    }
    applyState();
    updateTransport();
  } else if (app.dirty) applyState();
}

function applyState() {
  app.bare = false;
  const S = benchState(app);
  if (!app.detail && app.explodeOverride !== null) S.set('x.explode', app.explodeOverride);
  if (app.selected) S.set(`p.${app.selected}.hl`, 1);
  const step = app.detail?.step ?? currentStep();
  app.showLayout = step.focus === 'layout' && !app.detail?.request.isolate;
  for (const mesh of app.layoutScrews) mesh.visible = app.showLayout;
  app.viewer.mat.visible = app.showLayout;
  app.viewer.floor.visible = step.id !== 'c.fit';
  app.state = S;
  app.rig.evaluate(S);
  app.cables.evaluate(S);
  app.viewer.showGhosts = [...app.rig.ghosts].some((g) => g.visible);
  if (PRESENT && !app.viewer.userMoved) app.viewer.setPose(cameraAt(app.index, app.u));
  else if ((app.follow || app.detail) && !app.viewer.userMoved && !app.viewOverride &&
           (followsGreeting(app) || (!app.detail && followsPlacement(step)))) frameStep(false);
  if ($('explode-range')) {
    const pct = Math.round((S.get('x.explode') ?? 0) * 100);
    $('explode-range').value = pct;
    $('explode-val').textContent = pct + '%';
  }
  const cut = S.get('x.cutaway');
  $('cutaway').hidden = !cut;
  $('cutaway').textContent = cut || '';
  app.viewer.dirty = true;
  app.dirty = false;
}

// Jump to a time on the build's clock (seconds) and draw that moment at once. With ?present=1
// the camera is part of the moment, so stepping time by 1/fps gives the frames of a video.
function seek(t) {
  app.playing = false;
  const { index, u } = app.tl.locate(t);
  const changed = index !== app.index || app.detail || app.selected;
  if (changed) goTo(index, { u, fly: false });
  else {
    app.u = u;
    app.explodeOverride = null;
    applyState();
    updateTransport();
  }
  app.viewer.renderNow();
  return { index, u, id: currentStep().id, total: app.tl.total };
}

// ----------------------------------------------------------------------------------- camera
function followsPlacement(step) {
  return !step.focus && step.timed.some(({ act }) => ['place', 'seat'].includes(act.do)) &&
    ['armL', 'armR', 'head', 'wheels', 'top', 'arms'].includes(step.chapter);
}

function placementCamera(i, u, opts = {}) {
  const wide = benchCamera(app, i, u, opts);
  const step = app.tl.steps[i];
  if (opts.detail || opts.view || !followsPlacement(step) || u <= .68) return wide;
  // Keep the initial approach on screen, then settle back onto the part
  // once it is seated. Cap the magnification so nearby features stay visible.
  const end = benchCamera(app, i, u, { still: true });
  const t = Math.min(1, (u - .68) / .31);
  const k = t * t * (3 - 2 * t);
  const distance = wide.position.distanceTo(wide.target);
  const scale = Math.max(.72, end.position.distanceTo(end.target) / distance);
  const target = wide.target.clone().lerp(end.target, k);
  const position = wide.position.clone().sub(wide.target).multiplyScalar(1 + k * (scale - 1)).add(target);
  return { target, position };
}

function frameStep(fly = true) {
  const pose = placementCamera(app.index, app.u, { detail: app.detail, view: app.viewOverride });
  if (fly && !PRESENT && !reducedMotion) app.viewer.flyTo(pose, .46);
  else app.viewer.setPose(pose);
}

// Draw the one picture that sums a step up (see stillU in timeline.js), from the step's own
// viewpoint. Used with ?present=1&caption=0&still=1 to make the pictures of the printed manual.
function still(i) {
  const st = app.tl.steps[i];
  app.playing = false;
  const changed = i !== app.index || app.detail;
  app.detail = null;
  app.index = i; app.u = st.stillU; app.explodeOverride = null;
  if (changed) { app.viewOverride = null; renderPanel(); updateHash(); }
  applyState();
  app.viewer.setPose(benchCamera(app, i, st.stillU, { still: true }));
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
  app.viewer.showGhosts = [...app.rig.ghosts].some((g) => g.visible);
  for (const m of app.layoutScrews) m.visible = false;
  app.viewer.mat.visible = app.viewer.floor.visible = true;
  app.bare = true; // no labels
  const box = app.rig.boxOf(ids);
  app.viewer.setPose(app.viewer.poseFor(box, [0.5, 0.66, 0.56], { pad: 1.18, minRadius: 0.02 }));
  app.viewer.renderNow();
  return { id, size: box.getSize(new THREE.Vector3()).toArray().map((n) => Math.round(n * 1000)) };
}

// Cut between workstations. Flying from a demonstration 2 m away to the
// back of a 6 mm screw can put the camera inside a wall of the model.
function cameraAt(i, u) { return placementCamera(i, u); }

// How much of the picture the camera may fill. The page keeps clear of the buttons along the
// top and the hint along the bottom. In presentation mode the caption covers part of the
// frame, so the picture slides clear of it: to the right on a wide frame, upward on an
// upright one. Without a caption (stills) only a margin for the part names is kept.
function presentShift() {
  const [w, h] = app.viewer.size;
  if (!PRESENT) {
    const top = Math.min(h * .18, w <= 600 ? 42 : 68);
    const bottom = Math.min(h * .15, w <= 600 ? 34 : 48);
    app.viewer.setViewShift(0, (bottom - top) / (2 * h), [.965, 1 - (top + bottom) / h]);
  }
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
  goTo(Math.max(0, i), { u: same ? wasAt : reducedMotion ? 1 : 0, fly: false });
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

function renderViews(step) {
  const host = $('p-views');
  const list = visibleShots(buildKey(app), step.id);
  host.replaceChildren();
  if (!list.length) return;
  const h = document.createElement('h2');
  h.textContent = 'Inspect in 3D';
  host.append(h);
  list.forEach(({ title, note, range, fixing }, index) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.shot = index;
    b.title = range ? 'Play this action in isolation' : 'Study this angle';
    // Give repeated fitting operations distinct faces even on narrow screens.
    const head = fixing != null && note ? note : title;
    const sub = fixing != null && note ? title : note;
    b.innerHTML = `<span class="view-number">${String(index + 1).padStart(2, '0')}</span><span><b>${esc(head)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="ico ${range ? 'ico-play' : 'ico-orbit'}" aria-hidden="true"></span>`;
    b.addEventListener('click', () => showDetail(app.detail?.number === index ? null : index));
    host.append(b);
  });
}

function syncDetail() {
  const d = app.detail;
  for (const b of $('p-views').querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.shot === d?.number));
  $('detail-info').hidden = !d;
  $('stage').classList.toggle('inspecting', !!d);
  if (!d) return;
  $('detail-title').textContent = d.request.title;
  $('detail-note').textContent = d.request.note || '';
  $('detail-scrub').hidden = d.end === d.start;
}

function renderPanel() {
  const step = currentStep();
  const ch = app.tl.chapters[step.chapterIndex];
  const chNo = step.chapterIndex + 1;
  $('p-kicker').innerHTML = `<b>${chNo}.${String(step.indexInChapter + 1).padStart(2, '0')}</b><span>${esc(ch.title)}</span>${step.group || step.kicker ? `<span>· ${esc(step.group || step.kicker)}</span>` : ''}`;
  $('p-title').textContent = step.title;
  const text = (step.text || '').replace(/\b(?:motor \d{1,2}|\d+(?:\.\d+)? (?:V|mm|cm|kg|mm²))\b/gi,
    (term) => `<span class="unit">${term}</span>`);
  $('p-text').innerHTML = `<p>${text}</p>`;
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
    ? `<details class="needs"${store.get('needsOpen', false) ? ' open' : ''}><summary>Gather for this chapter</summary><dl>${needs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></details>`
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
    r.addEventListener('input', () => { const want = +r.value; if (app.detail) showDetail(null); pause(); app.u = 1; app.explodeOverride = want / 100; sync(); applyState(); updateTransport(); });
    sync();
  } else if (step.widget === 'ids') w.innerHTML = idsWidget();
  else if (step.widget === 'arms') w.innerHTML = armsWidget();
  $('hud-step').textContent = `${VARIANTS[app.variant].short}${app.arms === 'assembled' ? ' · arms assembled' : ''} · ${chNo}.${String(step.indexInChapter + 1).padStart(2, '0')}`;
  renderViews(step);
  syncDetail();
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
  const row = (key, cells) => { rows++; if (t[key]) done++; return `<tr class="tickrow${t[key] ? ' on' : ''}"><td class="tk"><input type="checkbox" data-tick="${esc(key)}"${t[key] ? ' checked' : ''} aria-label="Checked ${esc(plainText(cells))}"></td>${cells}</tr>`; };
  let html = '<tr><th colspan="3">In the kit</th></tr>';
  const inTheKit = app.arms === 'assembled' ? [KIT.armsAssembled, ...KIT.inTheKit.slice(1)] : KIT.inTheKit;
  for (const [n, what] of inTheKit) html += row(`kit:${what}`, `<td>${esc(n)} ×</td><td>${esc(what)}</td>`);
  html += '<tr><th colspan="3">You supply</th></tr>';
  const supply = KIT.youSupply.filter(([part]) => app.variant === 'cart' || !part.includes('RÅSKOG'));
  for (const [what, note] of supply) html += row(`you:${what}`, `<td colspan="2"><b>${esc(what)}</b><br><span class="sub">${esc(note)}</span></td>`);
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
  const d = app.detail;
  const atEnd = d ? d.u >= d.end : app.u >= 1;
  const replay = atEnd && (d || app.stepwise);
  ico.className = 'ico ' + (app.playing ? 'ico-pause' : replay ? 'ico-replay' : 'ico-play');
  $('play-label').textContent = app.playing ? 'Pause' : replay ? (d && d.end > d.start ? 'Replay close-up' : 'Replay this step') : 'Play';
  $('btn-play').title = $('play-label').textContent + ' (space)';
  $('btn-prev').disabled = app.index === 0;
  $('btn-next').disabled = app.index === app.tl.steps.length - 1 && app.u === 1 && !d;
  $('scrub').setAttribute('aria-valuetext', `Step ${app.index + 1} of ${app.tl.steps.length}. ${st.title}`);
  if (d && d.end > d.start) {
    const progress = (d.u - d.start) / (d.end - d.start);
    $('detail-scrub').value = Math.round(1000 * progress);
    $('detail-scrub').setAttribute('aria-valuetext', Math.round(progress * 100) + '%');
  }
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
  const build = buildKey(app);
  const manual = portable ? `docs/manual-${build}.html` : new URL(`../docs/manual-${build}.html`, import.meta.url).href;
  const current = () => buildKey(app);
  const link = () => {
    if (build !== current() || body.querySelector('.toc-print')) return;
    const a = document.createElement('a');
    a.className = 'toc-print';
    a.href = manual;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = '<b>Printable manual</b><span>Every step with its picture, laid out for paper or PDF.</span>';
    body.append(a);
  };
  if (portable) link();
  else fetch(manual, { method: 'HEAD' }).then((r) => { if (r.ok) link(); }).catch(() => {});
}
// Only deliberate checkmarks count. A builder may review a later chapter
// or watch the whole animation without having touched a single screw.
function isDone(step) { return !step.overview && app.completed.has(step.id); }
function pendingStep() { return app.tl.steps.find((s) => !s.overview && !isDone(s)); }
function highlightToc() {
  const st = currentStep();
  const steps = app.tl.steps.filter((s) => !s.overview);
  const count = steps.filter(isDone).length;
  $('btn-begin').hidden = !st.overview;
  $('mark-step').hidden = !!st.overview;
  $('step-done').checked = isDone(st);
  $('progress').textContent = st.overview && !count ? `${steps.length} build steps` : `${count} / ${steps.length} done`;
  $('toc-progress').textContent = `${count} of ${steps.length} complete`;
  $('toc-unfinished').hidden = count === steps.length;
  for (const el of document.querySelectorAll('.toc-ch')) {
    const ci = +el.dataset.ch;
    const cur = ci === st.chapterIndex;
    const { first, count } = app.tl.chapters[ci];
    el.classList.toggle('current', cur);
    el.classList.toggle('done', app.tl.steps.slice(first, first + count).every(isDone));
  }
  for (const b of document.querySelectorAll('.toc-steps button')) {
    if (+b.dataset.step === st.index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('done', isDone(app.tl.steps[+b.dataset.step]));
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
  const drawing = guides(app);
  if ($('guides').innerHTML || drawing) $('guides').innerHTML = drawing;
  if (app.bare) { for (const L of app.labelEls) L.el.style.display = 'none'; $('leaders').innerHTML = ''; return; }
  const camDist = v.camera.position.distanceTo(v.controls.target);
  const step = currentStep();
  const layoutView = app.showLayout && !app.detail;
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
  } else if (app.showLabels && !app.detail && app.u < 0.98) {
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
      show = app.showLabels && layoutView && groupsOk;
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
  if (id && app.detail && !app.rig.items.get(id)?.object.visible) showDetail(null);
  if (id) $('resume').hidden = true;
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
  $('pick').addEventListener('click', () => select(null));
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
  const active = document.activeElement?.closest('.drawer');
  for (const el of document.querySelectorAll('#app > header, #app > main, #app > footer')) el.inert = false;
  if (active) $('btn-' + active.id).focus({ preventScroll: true });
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
  for (const el of document.querySelectorAll('#app > header, #app > main, #app > footer')) el.inert = true;
  if (id === 'toc') {
    filterToc();
    document.querySelector('.toc-steps button[aria-current]')?.scrollIntoView({ block: 'center' });
  }
  $(id + '-close').focus({ preventScroll: true });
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

const GFX = { auto: ['Auto', 'Adjusts to your device during motion. Pause for full detail.'], sharp: ['Sharp', 'Full detail and soft shadows.'], fast: ['Fast', 'Simpler distant parts, fewer pixels and no shadows. Zoom in for detail.'] };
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
  if (note) note.textContent = app.gfx === 'auto' && app.viewer.motionQuality > 0 ? 'Auto uses a lighter picture during motion. Pause for full detail, or choose Sharp to keep it throughout.' : GFX[app.gfx][1];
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
      const savedU = app.u;
      pause();
      buildVariant(b.dataset.variant);
      const same = app.tl.steps.findIndex((s) => s.id === id);
      goTo(same >= 0 ? same : 0, { u: same >= 0 ? savedU : reducedMotion ? 1 : 0, fly: false });
      if (same < 0 && !reducedMotion) play();
    });
  }
  $('arms-toggle').addEventListener('click', () => setArms(app.arms === 'assembled' ? 'loose' : 'assembled'));
  $('btn-play').addEventListener('click', () => app.playing ? pause() : play());
  $('btn-begin').addEventListener('click', () => goTo(app.tl.steps.findIndex((st) => !st.overview), { autoplay: true }));
  $('step-done').addEventListener('change', (e) => {
    const id = currentStep().id;
    if (e.target.checked) app.completed.add(id); else app.completed.delete(id);
    store.set('done.' + buildKey(app), [...app.completed]);
    highlightToc();
    sharePosition({ [id]: e.target.checked });
  });
  $('toc-unfinished').addEventListener('click', () => {
    const step = pendingStep();
    closeDrawers();
    if (step) goTo(step.index, { autoplay: true });
  });
  $('detail-back').addEventListener('click', () => showDetail(null));
  $('detail-scrub').addEventListener('input', (e) => {
    const d = app.detail;
    if (!d) return;
    app.playing = false;
    d.u = d.start + (d.end - d.start) * +e.target.value / 1000;
    applyState();
    updateTransport();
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
  $('scrub').addEventListener('input', (e) => seek(+e.target.value / 1000 * app.tl.total));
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
    if (!first || !$('toc-find').value.trim()) return;
    // Focus returns to the trigger during this keydown. Suppress the native
    // button click or Enter immediately opens the chapters a second time.
    e.preventDefault();
    first.click();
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
    if ($('film').open || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (!$('scrim').hidden) closeDrawers();
      else if (app.selected) select(null);
      else if (app.detail) showDetail(null);
      return;
    }
    if (!$('scrim').hidden || (e.key === ' ' && e.target.closest('button, summary'))) return;
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      if (e.target.closest('[role="radio"]')) {
        $(app.variant === 'kit' ? 'variant-cart' : 'variant-kit').click();
        $('variant-' + app.variant).focus();
      } else {
        if (e.key === 'ArrowRight') next(); else prev();
        $('p-title').focus({ preventScroll: true });
      }
      e.preventDefault();
    }
    else if (e.key === ' ') { $('btn-play').click(); e.preventDefault(); }
    else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key >= '1' && e.key <= '6') document.querySelectorAll('#hud-views button')[+e.key - 1]?.click();
    else if (e.key === '0') $('btn-reframe').click();
    else if (e.key === '/') { openDrawer('toc', 'btn-toc'); $('toc-find').focus(); $('toc-find').select(); e.preventDefault(); }
  });
  window.addEventListener('hashchange', () => {
    const h = parseHash();
    if (!h?.step) return;
    const changed = h.variant !== app.variant || h.arms && h.arms !== app.arms;
    if (changed) { pause(); buildVariant(VARIANTS[h.variant] ? h.variant : app.variant, h.arms || app.arms); }
    const i = app.tl.steps.findIndex((s) => s.id === h.step);
    if (i >= 0 && (changed || i !== app.index)) goTo(i, { u: 1 });
  });
  wirePicking();
}

// #cart-L-j1-horns  <->  variant "cart", step id "L.j1.horns"
function parseHash() {
  const m = /^#(kit|cart)-([A-Za-z0-9-]+)$/.exec(location.hash || '');
  if (!m) return null;
  const want = m[2];
  const all = CHAPTERS.flatMap((c) => c.steps || []);
  const id = [...all.map((s) => s.id), ...Object.keys(STEP_ALIASES)].find((id) => id.replace(/[^A-Za-z0-9]+/g, '-') === want);
  return { variant: m[1], step: resolveStep(id), arms: armsFor(resolveStep(id)) };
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
  // Starting parameters from an MCP invite must not override a step link
  // copied later in the same session. The link itself opens standalone.
  const url = mcpToken ? '?arms=' + app.arms + h : h;
  if ((mcpToken ? location.search + location.hash : location.hash) !== url) {
    try { history.replaceState(null, '', url); } catch { /* sandboxed frame */ }
  }
  // remember how far the build has got (the overview is not part of the build)
  if (!st.overview && !PRESENT) store.set('pos', { variant: app.variant, step: st.id, arms: app.arms });
}

// A visit that starts at the top offers to go back to where the last one stopped.
function offerResume(saved) {
  if (!saved || saved.variant !== app.variant || saved.arms && saved.arms !== app.arms) return;
  const i = app.tl.steps.findIndex((s) => s.id === resolveStep(saved.step));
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

boot().catch((error) => fail(error.message));
