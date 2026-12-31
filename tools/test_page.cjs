#!/usr/bin/env node
// Browser tests for the page: loads it in headless Chromium and exercises what a person would
// use. They complement tools/check.mjs, which checks the step data without drawing anything.
//
//   node tools/test_page.cjs              the interaction tests (a few minutes without a GPU)
//   node tools/test_page.cjs --full       also draw every step of all four builds
//   node tools/test_page.cjs --only resume,graphics
//   node tools/test_page.cjs --software   force software rendering
//
// Exit status 1 if a test fails. Needs Playwright with its Chromium (see tools/record_video.cjs).
'use strict';
const assert = require('assert');
const path = require('path');
const { ROOT, serve, launch, ready, message } = require('./lib/browser.cjs');

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const only = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const WAIT = 180000;

const tests = [];
const test = (name, fn, opts = {}) => tests.push({ name, fn, opts });

// ---- helpers that run in the page -----------------------------------------------------------
const state = (page) => page.evaluate(() => { const a = window.__xle; return { variant: a.variant, index: a.index, id: a.tl.steps[a.index].id, u: +a.u.toFixed(3), playing: a.playing, steps: a.tl.steps.length }; });
const goTo = (page, id, u = 1) => page.evaluate(([id, u]) => { const a = window.__xle; const i = a.tl.steps.findIndex((s) => s.id === id); if (i < 0) throw new Error('no step ' + id); a.api.pause(); a.api.goTo(i, { u, fly: false }); return new Promise((r) => requestAnimationFrame(() => r(i))); }, [id, u]);
const cameraDir = (page) => page.evaluate(() => { const v = window.__xle.viewer; const d = v.camera.position.clone().sub(v.controls.target).normalize(); return [d.x, d.y, d.z]; });
const stopped = (page) => page.waitForFunction('!window.__xle.playing', null, { timeout: WAIT });
const ghosts = (page) => page.evaluate(() => [...window.__xle.rig.ghosts].filter((g) => g.visible).map((g) => g.name));

// ---- tests ----------------------------------------------------------------------------------
test('loads', async ({ open }) => {
  for (const variant of ['cart', 'kit']) {
    const page = await open(`?static=1&gfx=sharp&variant=${variant}`);
    const info = await page.evaluate(() => { const a = window.__xle; return { variant: a.variant, meshes: a.assets.meshes.size, steps: a.tl.steps.length, warnings: a.tl.warnings, title: document.getElementById('p-title').textContent }; });
    assert.equal(info.variant, variant);
    assert.deepEqual(info.warnings, [], 'the timeline compiles without warnings');
    assert.ok(info.meshes > 20 && info.steps > 50, `meshes ${info.meshes}, steps ${info.steps}`);
    assert.ok(info.title.length > 0, 'the first step has a title');
    await page.close();
  }
});

test('playback', async ({ open }) => {
  const page = await open('?gfx=sharp&variant=cart');
  assert.equal((await state(page)).playing, true, 'a first visit starts playing');
  await page.evaluate(() => { window.__xle.speed = 40; }); // steps would take minutes at real speed without a GPU
  await stopped(page);
  let s = await state(page);
  assert.deepEqual([s.index, s.u], [0, 1], 'step by step: playback stops at the end of the first step');
  await page.click('#btn-next');
  await stopped(page);
  assert.equal((await state(page)).index, 1, 'Next plays the next step');
  // the exploded-view slider lives in this step
  await page.evaluate(() => { const r = document.getElementById('explode-range'); r.value = 30; r.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await page.evaluate(() => window.__xle.state.get('x.explode')), 0.3, 'the slider sets the exploded view');
  await page.keyboard.press('ArrowRight');
  await stopped(page);
  assert.equal((await state(page)).index, 2, 'the right arrow key steps forward');
  await page.keyboard.press(' ');
  s = await state(page);
  assert.ok(s.playing && s.index === 2, 'space replays a finished step');
  await page.evaluate(() => window.__xle.api.pause());
  await page.evaluate(() => { const r = document.getElementById('scrub'); r.value = 900; r.dispatchEvent(new Event('input', { bubbles: true })); });
  s = await state(page);
  assert.ok(s.index > s.steps * 0.75, `the scrubber jumps through the build (step ${s.index} of ${s.steps})`);
  await page.close();
});

test('chapters', async ({ open }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart');
  await page.click('#btn-toc');
  assert.equal(await page.evaluate(() => document.getElementById('toc').hidden), false);
  await page.click('.toc-ch[data-ch="4"] > button');
  await page.evaluate(() => window.__xle.api.pause());
  const s = await state(page);
  assert.equal(await page.evaluate(() => window.__xle.tl.steps[window.__xle.index].chapterIndex), 4, 'a chapter heading jumps to its first step');
  assert.equal(await page.evaluate(() => document.getElementById('toc').hidden), true, 'the drawer closes after the jump');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.toc-ch.done').length), 0, 'jumping ahead cannot complete a chapter');
  await page.waitForSelector('.toc-print', { state: 'attached', timeout: WAIT });
  assert.match(await page.evaluate(() => document.querySelector('.toc-print').getAttribute('href')), /docs\/manual-cart\.html$/, 'the printable manual is linked');
  // switching build option keeps the step when both have it
  await page.click('#variant-kit');
  const k = await state(page);
  assert.deepEqual([k.variant, k.id], ['kit', s.id]);
  assert.match(await page.evaluate(() => location.hash), /^#kit-/);
  await page.close();
});

test('find and keyboard', async ({ open }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart', { reducedMotion: 'reduce' });
  await page.keyboard.press('/');
  assert.equal(await page.evaluate(() => !document.getElementById('toc').hidden && document.activeElement.id === 'toc-find'), true, '/ opens the chapter list with the search box focused');
  await page.keyboard.type('wrist camera');
  const found = await page.evaluate(() => [...document.querySelectorAll('.toc-ch:not([hidden]) .toc-steps li:not([hidden]) button')].map((b) => b.dataset.title));
  assert.ok(found.length >= 2 && found.includes('Fit the left wrist camera') && found.includes('Fit the right wrist camera'), `steps that mention both words are listed (${found.length} found)`);
  assert.ok(found.length < (await state(page)).steps / 4, 'and the others are not');
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.__xle.api.pause());
  assert.equal(await page.evaluate(() => window.__xle.tl.steps[window.__xle.index].title), found[0], 'Enter opens the first match');
  assert.equal(await page.evaluate(() => document.activeElement.id === 'btn-toc'), true, 'the closed search box returns focus to its trigger');
  await page.keyboard.press('/');
  await page.fill('#toc-find', 'zzzz');
  assert.match(await page.evaluate(() => (document.getElementById('toc-none').hidden ? '' : document.getElementById('toc-none').textContent)), /No step mentions/);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('toc').hidden), true, 'Escape closes the list from the search box');
  const before = await cameraDir(page);
  await page.keyboard.press('5');
  assert.ok((await cameraDir(page))[1] > 0.9, '5 looks from the top');
  await page.keyboard.press('0');
  assert.ok(Math.abs((await cameraDir(page))[1] - before[1]) < 0.01, "0 returns to the step's own view");
  await page.close();
});

test('deep link and tweak editor', async ({ open }) => {
  let page = await open('?gfx=sharp#cart-c-wheelL');
  let s = await state(page);
  assert.deepEqual([s.variant, s.id, s.playing], ['cart', 'c.wheelL', false], 'a link opens its step and does not autoplay');
  await page.close();
  page = await open('?tweak=1&static=1&gfx=sharp&step=w.hub');
  assert.equal(await page.evaluate(() => document.getElementById('p-tweak').hidden), false);
  await page.evaluate(() => { const t = document.getElementById('tw-json'); const o = JSON.parse(t.value); o.title = 'EDITED TITLE'; t.value = JSON.stringify(o); });
  await page.click('#tw-apply');
  await page.waitForFunction('document.getElementById("p-title").textContent === "EDITED TITLE"', null, { timeout: WAIT });
  s = await state(page);
  assert.equal(s.id, 'w.hub', 'applying an edit keeps the step');
  await page.close();
});

test('picking and viewpoints', async ({ open }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart', { reducedMotion: 'reduce' }); // camera moves jump, so directions can be compared at once
  await goTo(page, 'L.base');
  const at = await page.evaluate(() => { const a = window.__xle; const c = a.rig.boxOf(['L.base']).getCenter(a.viewer.camera.position.clone()); const p = a.viewer.project(c, {}); const r = a.viewer.renderer.domElement.getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; });
  await page.mouse.click(at.x, at.y);
  await page.waitForFunction('window.__xle.selected === "L.base"', null, { timeout: WAIT });
  assert.match(await page.evaluate(() => document.getElementById('pick').textContent), /Arm base/, 'tapping a part names it');
  const before = await cameraDir(page);
  await page.click('#hud-views button[data-view="top"]');
  const top = await cameraDir(page);
  assert.ok(top[1] > 0.9 && top[1] > before[1], `Top looks down (direction ${top.map((n) => n.toFixed(2))})`);
  assert.equal(await page.evaluate(() => document.querySelector('#hud-views button[data-view="top"]').getAttribute('aria-pressed')), 'true');
  await page.click('#btn-reframe');
  const back = await cameraDir(page);
  assert.ok(Math.abs(back[1] - before[1]) < 0.01, "the target button returns to the step's own view");
  await page.close();
});

test('destination copies and chapter lists', async ({ open }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart');
  await goTo(page, 'L.j1.shoulder', 0.2);
  assert.deepEqual(await ghosts(page), ['ghost:L.shoulder'], 'a part on its way has a blue copy at its destination');
  await page.click('#btn-settings');
  await page.click('#opt-ghost');
  await page.waitForFunction('[...window.__xle.rig.ghosts].every((g) => !g.visible)', null, { timeout: WAIT }); // the switch under View turns the copies off
  await page.click('#opt-ghost');
  await page.waitForFunction('[...window.__xle.rig.ghosts].some((g) => g.visible)', null, { timeout: WAIT });
  await page.click('#settings-close');
  await goTo(page, 'L.j1.shoulder', 1);
  assert.deepEqual(await ghosts(page), [], 'no copy once the part is fitted');
  await goTo(page, 'L.base');
  const needs = await page.evaluate(() => [...document.querySelectorAll('#p-needs dt')].map((e) => e.textContent));
  for (const row of ['Motors', 'Horns', 'Parts', 'Screws', 'Cables', 'Tools']) assert.ok(needs.includes(row), `the chapter list has a ${row} row`);
  await goTo(page, 'x.usb', 0.25);
  assert.ok(await page.evaluate(() => (window.__xle.state.get('c.usb.L.hl') || 0) > 0.5), 'the cable being connected is highlighted');
  await goTo(page, 'p.kit');
  const totals = await page.evaluate(() => { const a = window.__xle; const shown = [...document.querySelectorAll('#p-table tr')].map((r) => r.textContent); return { heading: shown.some((t) => /Screws this build uses/.test(t)), sum: Object.values(a.totals).reduce((x, y) => x + y, 0) }; });
  assert.ok(totals.heading && totals.sum > 200, 'the kit checklist counts the screws of the build');
  await page.close();
});

test('checklists', async ({ open }) => {
  let page = await open('?static=1&gfx=sharp&variant=cart#cart-p-kit');
  await page.click('#p-table input[data-tick] >> nth=0');
  await page.click('#p-table input[data-tick] >> nth=3');
  assert.match(await page.textContent('#tick-count'), /^2 of \d+ ticked$/);
  await goTo(page, 'p.ids');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.idchips button')].map((b) => b.textContent)), ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'H7', 'H8', 'W9', 'W10'], 'one button per motor, in the order of the ID table');
  await page.click('.idchips button >> nth=7');
  assert.equal(await page.textContent('#ids-count'), '1 of 16');
  assert.equal(await page.evaluate(() => window.__xle.selected), 'R.s2', 'ticking a motor points it out in the 3D view');
  await page.close();
  page = await open('?static=1&gfx=sharp&variant=cart#cart-p-kit'); // the ticks are still there on the next visit
  assert.match(await page.textContent('#tick-count'), /^2 of /);
  await page.click('#tick-clear');
  assert.match(await page.textContent('#tick-count'), /^0 of /);
  await goTo(page, 'p.ids');
  assert.equal(await page.textContent('#ids-count'), '1 of 16', 'clearing the kit list leaves the motor ticks alone');
  await page.close();
});

test('read aloud', async ({ open }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart');
  // no sound in a headless browser: catch what the page asks the browser to say
  await page.evaluate(() => { window.__said = []; speechSynthesis.speak = (u) => window.__said.push(u.text); speechSynthesis.cancel = () => {}; });
  await page.click('#btn-settings');
  if (await page.evaluate(() => document.getElementById('lbl-speak').hidden)) { await page.close(); return; } // this browser has no speech
  await page.click('#opt-speak');
  assert.match((await page.evaluate(() => window.__said)).at(-1) || '', /^Meet XLeRobot\. Assemble the 0\.4\.0/, 'turning it on reads the current step');
  await page.click('#settings-close');
  await goTo(page, 'L.j1.motor');
  assert.match((await page.evaluate(() => window.__said)).at(-1), /^Seat motor 1 in the base\..*You need 4 M2 by 6\.$/, 'a step is read with its screws');
  await goTo(page, 'x.power');
  assert.match((await page.evaluate(() => window.__said)).at(-1), /Warning\. The computer needs its own rated input/, 'and with its warnings');
  const n = (await page.evaluate(() => window.__said)).length;
  await goTo(page, 'x.power', 0.5);
  assert.equal((await page.evaluate(() => window.__said)).length, n, 'moving inside a step does not read it again');
  await page.close();
});

test('assembled arms', async ({ open }) => {
  let page = await open('?static=1&gfx=sharp&variant=cart#cart-p-kit');
  const before = await page.evaluate(() => ({ steps: window.__xle.tl.steps.length, chapters: window.__xle.tl.chapters.map((c) => c.id) }));
  assert.ok(before.chapters.includes('armL') && before.chapters.includes('armR'), 'arms are loose parts unless told otherwise');
  assert.equal(await page.getAttribute('#arms-toggle', 'aria-pressed'), 'false');
  await page.click('#p-widget button[data-arms="assembled"]'); // the question in "Check what you have"
  let s = await page.evaluate(() => { const a = window.__xle; return { arms: a.arms, id: a.tl.steps[a.index].id, steps: a.tl.steps.length, chapters: a.tl.chapters.map((c) => c.id), warnings: a.tl.warnings, stored: localStorage.getItem('xle.arms'), first: document.querySelector('#p-table tr.tickrow td:last-child').textContent, motors: a.layout.groups.find((g) => g.id === 'servos').title }; });
  assert.deepEqual([s.arms, s.id, s.stored], ['assembled', 'p.kit', '"assembled"'], 'the choice is kept and the step stays open');
  assert.ok(!s.chapters.includes('armL') && !s.chapters.includes('armR') && s.chapters.includes('arms'), 'the two arm chapters make way for a short one');
  assert.deepEqual([before.steps, s.steps], [123, 77]);
  assert.deepEqual(s.warnings, []);
  assert.match(s.first, /SO-101 arms, assembled/, 'the kit list says the arms are assembled');
  assert.equal(s.motors, 'Motors × 4', 'only the four loose motors lie in the parts layout');
  assert.equal(await page.getAttribute('#arms-toggle', 'aria-pressed'), 'true');
  // both arms stand finished from the first step, cables and all
  const built = await page.evaluate(() => { const a = window.__xle; const S = a.tl.initialState; return ['L.s3', 'R.jaw', 'L.board'].every((id) => S.get(`p.${id}.stage`) === 1 && S.get(`p.${id}.seat`) === 1) && S.get('c.L.c3.draw') === 1 && S.get('p.L.cam.stage') === 0; });
  assert.ok(built, 'the arms start assembled, without their wrist cameras');
  await goTo(page, 'p.ids');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.idchips button')].map((b) => b.textContent)), ['H7', 'H8', 'W9', 'W10'], 'IDs are only set on the loose motors');
  assert.match(await page.textContent('#p-warn'), /Disconnect servo power and USB before swapping leads/);
  await goTo(page, 't.join');
  assert.match(await page.textContent('#p-needs'), /Came assembled.*left arm.*right arm/i);
  await goTo(page, 'a.camL');
  assert.match(await page.evaluate(() => location.hash), /^#cart-a-camL$/);
  await page.click('#arms-toggle'); // back to loose parts from a step only this build has
  s = await page.evaluate(() => { const a = window.__xle; a.api.pause(); return { arms: a.arms, id: a.tl.steps[a.index].id, steps: a.tl.steps.length }; });
  assert.deepEqual([s.arms, s.id, s.steps], ['loose', 'L.base', before.steps], 'switching back lands on the first arm step');
  await page.close();
  // a link to a step that only one case has opens that case, whatever was chosen last
  page = await open('?static=1&gfx=sharp#cart-a-camR');
  s = await page.evaluate(() => ({ arms: window.__xle.arms, id: window.__xle.tl.steps[window.__xle.index].id }));
  assert.deepEqual([s.arms, s.id], ['assembled', 'a.camR']);
  await page.close();
  page = await open('?static=1&gfx=sharp&arms=assembled&variant=kit');
  // in an arm chapter of the loose build, the banner offers the switch
  await page.evaluate(() => window.__xle.api.setArms('loose'));
  await goTo(page, 'L.base');
  await page.click('#p-optional button');
  s = await page.evaluate(() => { const a = window.__xle; a.api.pause(); return { arms: a.arms, id: a.tl.steps[a.index].id, variant: a.variant }; });
  assert.deepEqual([s.arms, s.id, s.variant], ['assembled', 'a.check', 'kit']);
  await page.close();
});

test('resume', async ({ open }) => {
  let page = await open('?static=1&gfx=sharp&variant=cart');
  assert.equal(await page.evaluate(() => document.getElementById('resume').hidden), true, 'nothing to resume on a first visit');
  await goTo(page, 'h.yaw');
  await page.close();
  page = await open('?static=1&gfx=sharp');
  assert.equal(await page.evaluate(() => document.getElementById('resume').hidden), false, 'a second visit offers to continue');
  assert.match(await page.evaluate(() => document.getElementById('resume').textContent), /Fasten the pan link/);
  await page.click('#resume-go');
  await page.evaluate(() => window.__xle.api.pause());
  assert.equal((await state(page)).id, 'h.yaw');
  await page.close();
});

test('presentation and stills', async ({ open }) => {
  let page = await open('?present=1&static=1&variant=cart');
  const shown = await page.evaluate(() => ['topbar', 'panel', 'transport', 'stage-hud'].map((id) => getComputedStyle(document.getElementById(id)).display));
  assert.deepEqual(shown, ['none', 'none', 'none', 'none'], 'the controls are hidden');
  const probe = (id, f) => page.evaluate(([id, f]) => { const a = window.__xle; const st = a.tl.steps.find((s) => s.id === id); a.api.seek(st.t0 + st.duration * f); return { title: document.getElementById('cap-title').textContent, check: !document.getElementById('cap-check').hidden, camera: a.viewer.camera.position.toArray().map((n) => +n.toFixed(5)) }; }, [id, f]);
  const a = await probe('t.armL', 0.45);
  assert.equal(a.title, 'Mount the left arm');
  assert.equal(a.check, true, 'a reconstructed step says so in its caption');
  const b = await probe('L.j1.motor', 0.5);
  assert.equal(b.check, false, 'a step from a written guide does not');
  assert.deepEqual((await probe('t.armL', 0.45)).camera, a.camera, 'the camera is a function of the clock: seeking away and back gives the same picture');
  await page.evaluate(() => window.__xle.api.titleCard(1));
  assert.match(await page.evaluate(() => (document.getElementById('titlecard').hidden ? '' : document.getElementById('titlecard').textContent)), /Unofficial assembly guide[\s\S]*IKEA/);
  const info = await page.evaluate(() => window.__xle.api.stepInfo());
  assert.ok(info.length > 50 && info.every((s) => s.duration > 0 && s.title && s.chapter), 'the recorder gets every step with its timing');
  await page.close();
  page = await open('?present=1&caption=0&still=1&static=1&variant=kit');
  const still = await page.evaluate(() => { const a = window.__xle; const i = a.tl.steps.findIndex((s) => s.id === 'L.j1.shoulder'); a.api.still(i); return { u: a.u, stillU: a.tl.steps[i].stillU, labels: a.labelEls.filter((l) => l.kind === 'part' && l.el.style.display !== 'none').map((l) => l.el.textContent), caption: getComputedStyle(document.getElementById('caption')).display }; });
  assert.equal(still.u, still.stillU);
  assert.deepEqual(still.labels, ['Shoulder'], 'a still names what the step adds');
  assert.equal(still.caption, 'none', 'caption=0 leaves the caption out');
  const cat = await page.evaluate(() => { const a = window.__xle; const items = a.api.catalogue().flatMap((sec) => sec.items); a.api.partShot('L.forearm'); return { n: items.length, files: new Set(items.map((i) => i.file)).size, motors: items.find((i) => i.name.startsWith('Motor')).qty, visible: [...a.rig.items.values()].filter((i) => i.object.visible).map((i) => i.part.id) }; });
  assert.ok(cat.n > 30 && cat.files === cat.n, 'the catalogue lists each different part once');
  assert.equal(cat.motors, 16);
  assert.deepEqual(cat.visible, ['L.forearm'], 'a part picture shows that part alone');
  await page.close();
});

test('graphics', async ({ open }) => {
  const level = (page) => page.evaluate(() => { const v = window.__xle.viewer; return { mode: window.__xle.gfx, quality: v.quality, shadows: v.key.castShadow, ratio: v.renderer.getPixelRatio() }; });
  let page = await open('?static=1&variant=kit&step=L.j1.horns', { deviceScaleFactor: 2 });
  assert.deepEqual(await level(page), { mode: 'auto', quality: 0, shadows: true, ratio: 2 }, 'Auto starts sharp');
  // Simulate a run of slow frames. Auto adapts, then restores the paused view.
  let l = await page.evaluate(() => new Promise((resolve) => {
    const v = window.__xle.viewer;
    v._frameMs = 200;
    v._slowFrames = 16;
    v._moving = v.dirty = true;
    // Capture inside the first frame, before a slow readback can restore full detail.
    requestAnimationFrame(() => resolve({ quality: v.quality, ratio: v.renderer.getPixelRatio() }));
  }));
  assert.deepEqual(l, { quality: 1, ratio: 1.25 }, 'Auto steps down when frames stay slow');
  await page.waitForFunction('window.__xle.viewer.quality === 0 && window.__xle.viewer.motion.ready');
  assert.deepEqual(await level(page), { mode: 'auto', quality: 0, shadows: true, ratio: 2 });
  const motion = await page.evaluate(() => {
    const v = window.__xle.viewer;
    window.__xle.api.goTo(0, { u: .45, fly: false });
    const before = new Map();
    v.scene.traverseVisible((o) => { if (o.isMesh) before.set(o, o.geometry); });
    let swapped;
    try {
      v.motion.draw(v, () => {
        swapped = [...before].filter(([o, g]) => o.geometry !== g).length;
        throw new Error('cancelled');
      });
    } catch (e) { if (e.message !== 'cancelled') throw e; }
    const restored = [...before].every(([o, g]) => o.geometry === g);
    window.__xle.api.goTo(window.__xle.tl.steps.findIndex((s) => s.id === 'L.j1.horns'), { u: 1, fly: false });
    return { swapped, restored };
  });
  assert.ok(motion.swapped > 0 && motion.restored, 'temporary meshes never affect part picking or camera fit');
  await page.click('#btn-settings');
  assert.match(await page.evaluate(() => document.getElementById('gfx-note').textContent), /lighter picture/);
  await page.click('#set-gfx button[data-key="fast"]');
  l = await level(page);
  assert.deepEqual([l.mode, l.quality, l.shadows, l.ratio], ['fast', 2, false, 1]);
  await page.close();
  page = await open('?static=1&gfx=sharp&variant=kit&step=L.j1.horns', { deviceScaleFactor: 2 });
  l = await level(page);
  assert.deepEqual([l.mode, l.quality], ['sharp', 0], '?gfx= overrides the stored choice');
  await page.close();
});

test('phone', async ({ open, context, base }) => {
  const page = await open('?static=1&gfx=sharp&variant=cart#cart-L-j1-shoulder', { viewport: { width: 390, height: 780 } });
  const m = await page.evaluate(() => { const r = document.querySelector('.hud-tools').getBoundingClientRect(); return { scrolls: document.documentElement.scrollWidth > innerWidth, left: r.left, right: r.right, width: innerWidth, stage: document.getElementById('stage').clientHeight }; });
  assert.equal(m.scrolls, false, 'the page does not scroll sideways');
  assert.ok(m.left >= 0 && m.right <= m.width, 'the viewpoint buttons fit');
  assert.ok(m.stage > 250, `the 3D view keeps a usable height (${m.stage}px)`);
  await page.close();
  // the widest case: both build choices on, a long chapter title, and the web font missing
  const wide = await context.newPage();
  await wide.setViewportSize({ width: 360, height: 740 });
  await wide.route(/\/vendor\/fonts\//, (route) => route.abort());
  await wide.goto(`${base}/index.html?static=1&gfx=sharp&variant=cart&arms=assembled#cart-a-check`);
  await ready(wide);
  const w = await wide.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth, toggle: document.getElementById('arms-toggle').getBoundingClientRect().right, stage: document.getElementById('stage').clientHeight }));
  assert.ok(w.scroll <= w.width, `no sideways scroll at ${w.width}px (content is ${w.scroll}px wide)`);
  assert.ok(w.toggle <= w.width, 'the arms toggle is on screen');
  assert.ok(w.stage > 220, `the 3D view keeps a usable height (${w.stage}px)`);
  await wide.close();
});

test('inspection angles and labels', async ({ open }) => {
  const page = await open('?static&gfx=fast#cart-L-j1-motor', { reducedMotion: 'reduce' });
  await goTo(page, 'L.j1.motor', .33);
  await page.click('#p-views button[data-shot="2"]');
  assert.equal(await page.textContent('#detail-note'), 'Reverse side');
  assert.ok((await cameraDir(page))[1] < -.9, 'the camera goes underneath the base');
  assert.equal(await page.evaluate(() => __xle.detail.request.fixing), 1);
  const u = await page.evaluate(() => {
    const s = document.getElementById('detail-scrub');
    s.value = '500';
    s.dispatchEvent(new Event('input'));
    const d = __xle.detail;
    return [d.u, d.start, d.end];
  });
  assert.ok(Math.abs(u[0] - (u[1] + u[2])/2) < .001);
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#detail-info'));
  assert.equal((await state(page)).u, .33, 'inspection leaves the main clock where it was');
  await goTo(page, 'c.fit');
  await page.waitForSelector('#guides text');
  assert.deepEqual(await page.locator('#guides text').allTextContents(), ['Clip · 35.6 mm', 'Mount · 33.6 mm']);
  await goTo(page, 'p.isolate');
  await page.click('#p-views button[data-shot="1"]');
  await page.waitForFunction('document.querySelector("#guides").textContent.includes("Both on B")');
  assert.equal(await page.evaluate(() => __xle.state.get('c.H.c7.draw')), 0);
  await goTo(page, 'L.base');
  await page.click('#p-views button[data-shot="1"]');
  assert.equal(await page.evaluate(() => __xle.state.get('x.singleLead')), 'L.c1');
  assert.equal(await page.evaluate(() => [...__xle.cables.items.values()].filter((c) => c.mesh.visible).length), 1);
  await page.close();
});

test('progress and legacy links', async ({ open }) => {
  const page = await open('?static&gfx=fast#cart-R-joint3', { reducedMotion: 'reduce' });
  assert.equal((await state(page)).id, 'R.j3.horns');
  assert.match(await page.textContent('.guide-credit'), /Lennart Rudolph.*@lennrt.*Apache 2.0/);
  assert.equal(await page.isChecked('#step-done'), false);
  await page.check('#step-done');
  await page.click('#btn-next');
  assert.equal(await page.isChecked('#step-done'), false);
  await page.click('#btn-prev');
  assert.equal(await page.isChecked('#step-done'), true, 'previous goes back one full step');
  await page.click('#variant-kit');
  assert.equal(await page.isChecked('#step-done'), false, 'progress belongs to the build');
  await page.click('#variant-cart');
  await page.reload();
  await ready(page);
  assert.equal(await page.isChecked('#step-done'), true, 'progress survives a reload');
  await page.click('#btn-toc');
  assert.equal(await page.locator('.toc-steps button.done').count(), 1);
  await page.click('#toc-unfinished');
  assert.equal((await state(page)).id, 'p.kit');
  await page.close();
});

test('unavailable modules and static manuals', async ({ context, base }) => {
  const page = await context.newPage();
  await page.route('**/src/main.js', (route) => route.abort());
  await page.goto(base + '/index.html');
  await page.waitForSelector('.load-card.error');
  assert.match(await page.textContent('.load-title'), /could not load/);
  assert.equal(await page.isVisible('.load-bar'), false);
  const links = await page.locator('#load-manuals a:visible').evaluateAll((a) => a.map((link) => link.href));
  assert.equal(links.length, 4);
  for (const url of links) assert.equal((await context.request.head(url)).status(), 200);
  await page.close();

  const noScript = await context.browser().newContext({ javaScriptEnabled: false });
  try {
    const reader = await noScript.newPage();
    await reader.goto(base + '/index.html');
    assert.equal(await reader.locator('#load-manuals a:visible').count(), 4);
  } finally { await noScript.close(); }
});

test('opened from disk', async ({ context }) => {
  // no server: the browser will not load the modules, and the page has to say what to do
  const page = await context.newPage();
  try {
    await page.goto('file://' + path.join(ROOT, 'index.html'));
  } catch (e) {
    if (!e.message.includes('net::ERR_BLOCKED_BY_ADMINISTRATOR')) throw e;
    return { skipped: 'Local file navigation disabled by browser policy' };
  }
  await page.waitForFunction('document.querySelector(".load-title").textContent === "This page needs a web server"', null, { timeout: WAIT });
  assert.match(await page.textContent('#load-note'), /tools\/serve\.sh/);
  await page.close();
});

test('every step draws', async ({ open }) => {
  for (const [variant, arms] of [['cart', 'loose'], ['kit', 'loose'], ['cart', 'assembled'], ['kit', 'assembled']]) {
    const page = await open(`?static=1&gfx=sharp&variant=${variant}&arms=${arms}`, { viewport: { width: 900, height: 620 } });
    const n = (await state(page)).steps;
    for (let i = 0; i < n; i++) {
      for (const u of [0.4, 1]) {
        await page.evaluate(([i, u]) => { const a = window.__xle; a.api.goTo(i, { u, fly: false }); a.viewer.renderNow(); }, [i, u]);
      }
      if (i % 10 === 0) process.stdout.write(`\r  ${variant}, arms ${arms}: step ${i + 1} of ${n}   `);
    }
    process.stdout.write(`\r  ${variant}, arms ${arms}: ${n} steps drawn part-way and at their end\n`);
    await page.close(); // console errors and warnings (such as a step with nothing to frame) fail the test
  }
}, { full: true });

// ---- runner ---------------------------------------------------------------------------------
async function main() {
  const { server, base } = await serve();
  const browser = await launch({ software: flag('software') });
  let failed = 0;
  let ran = 0;
  let skipped = 0;
  try {
    for (const t of tests) {
      if (only ? !only.has(t.name.split(' ')[0]) && !only.has(t.name) : t.opts.full && !flag('full')) continue;
      ran++;
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      context.setDefaultTimeout(WAIT);
      const problems = [];
      const open = async (query, opts = {}) => {
        const page = await context.newPage();
        if (opts.viewport) await page.setViewportSize(opts.viewport);
        if (opts.reducedMotion) await page.emulateMedia({ reducedMotion: opts.reducedMotion });
        if (opts.deviceScaleFactor) { const cdp = await context.newCDPSession(page); const v = page.viewportSize(); await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: opts.deviceScaleFactor, mobile: false }); }
        page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
        page.on('console', (m) => { const text = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver Message/.test(text)) problems.push(`console ${m.type()}: ${text.slice(0, 300)}`); });
        await page.goto(`${base}/index.html${query}`);
        await ready(page);
        return page;
      };
      const started = Date.now();
      try {
        const result = await t.fn({ open, context, base });
        if (result?.skipped) {
          skipped++;
          console.log(`skip  ${t.name} (${result.skipped})`);
          continue;
        }
        assert.deepEqual(problems, [], 'no errors or warnings in the console');
        console.log(`ok    ${t.name} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
      } catch (e) {
        failed++;
        console.log(`FAIL  ${t.name}: ${e.code === 'ERR_ASSERTION' ? e.message : message(e)}`);
        if (e.code === 'ERR_ASSERTION' && e.generatedMessage === false && e.actual !== undefined && typeof e.actual !== 'boolean') console.log(`      got ${JSON.stringify(e.actual)}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`\n${ran - skipped - failed} passed, ${failed} failed, ${skipped} skipped.`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(`test_page: ${message(e)}`); process.exit(1); });
