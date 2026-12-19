#!/usr/bin/env node
// Exercise the published MP4s through the same Python range server a reader runs.
// node tools/test_films.cjs [cart|kit|cart-assembled|kit-assembled]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { ROOT, launch, ready } = require('./lib/browser.cjs');

async function ranges(url, file) {
  const size = fs.statSync(file).size;
  const head = await fetch(url, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('accept-ranges'), 'bytes');
  assert.equal(head.headers.get('content-type'), 'video/mp4');
  assert.equal(Number(head.headers.get('content-length')), size);
  const fd = fs.openSync(file, 'r');
  try {
    for (const [range, start] of [['0-31', 0], ['1024-1055', 1024], ['-32', size-32]]) {
      const result = await fetch(url, { headers: { range: 'bytes=' + range } });
      assert.equal(result.status, 206);
      assert.equal(result.headers.get('content-range'), `bytes ${start}-${start+31}/${size}`);
      const expected = Buffer.alloc(32);
      fs.readSync(fd, expected, 0, 32, start);
      assert.deepEqual(Buffer.from(await result.arrayBuffer()), expected);
    }
    const invalid = await fetch(url, { headers: { range: 'bytes=' + size + '-' } });
    assert.equal(invalid.status, 416);
  } finally {
    fs.closeSync(fd);
  }
}

async function inspect(browser, base, key, film, fps) {
  const [variant, arms = 'loose'] = key.split('-');
  const ids = Object.keys(film.steps);
  const mp4 = 'docs/video/' + film.file + '.mp4';
  await ranges(base + mp4, path.join(ROOT, mp4));
  const page = await browser.newPage({
    viewport: arms === 'assembled' ? { width: 390, height: 844 } : { width: 1350, height: 900 },
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(240000);
  const errors = [], responses = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (r) => { if (r.url() === base + mp4) responses.push(r.status()); });
  try {
    const initial = ids.indexOf('p.kit');
    await page.goto(`${base}?variant=${variant}&arms=${arms}&film=1&step=p.kit&static=1`);
    await ready(page);
    await page.waitForFunction(() => {
      const v = document.getElementById('film-video');
      if (!document.getElementById('film-error').hidden) throw new Error(document.getElementById('film-error').textContent);
      return v.readyState >= 2 && !v.seeking;
    });
    const info = await page.evaluate(() => {
      const v = document.getElementById('film-video');
      v.pause();
      v.textTracks[0].mode = 'showing';
      return { src: v.currentSrc, width: v.videoWidth, height: v.videoHeight,
        selected: Number(document.getElementById('film-step').value),
        steps: document.querySelectorAll('#film-step option').length,
        duration: v.duration, time: v.currentTime };
    });
    assert.equal(info.src, base + mp4);
    assert.equal(info.width, 2560);
    assert.equal(info.height, 1440);
    assert.equal(info.selected, initial);
    assert.equal(info.steps, ids.length);
    assert.ok(Math.abs(info.duration * fps - film.length) < 1);
    assert.ok(Math.abs(info.time - film.steps[ids[initial]][0] / fps) < 1, 'link opened near the wrong step');
    await page.waitForFunction(() => document.querySelector('#film-video track').readyState === 2);
    // Really seek and decode at every step, including backwards across chapters.
    // Alternate from the ends of the timeline, finishing with an interior step.
    const order = ids.map((_, i) => i % 2 ? ids.length - 1 - Math.floor(i/2) : i/2);
    const result = await page.evaluate(async ({ order, fps, film }) => {
      const byId = (id) => document.getElementById(id);
      const v = byId('film-video'), select = byId('film-step');
      const steps = window.__xle.tl.steps;
      let last = -1;
      for (const i of order) {
        const step = steps[i], frame = film.steps[step.id][0];
        select.value = String(i);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        if (v.seeking) {
          await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Seek timeout at ' + step.id)), 45000);
            v.addEventListener('seeked', () => { clearTimeout(timeout); resolve(); }, { once: true });
          });
        }
        if (v.error || !byId('film-error').hidden || Math.abs(v.currentTime * fps - frame) > .05 ||
            Number(select.value) !== i || byId('film-title').textContent !== step.title) {
          throw new Error(`Seek failed at ${step.id}, requested frame ${frame}, read ${v.currentTime * fps}`);
        }
        last = i;
      }
      return { last, cues: v.textTracks[0].cues.length, label: byId('film-status').textContent };
    }, { order, fps, film });
    assert.ok(result.cues >= ids.length, 'English subtitles did not load');
    assert.match(result.label, /^\d+:\d{2} \/ \d+:\d{2}$/);
    await page.click('#film-inspect');
    await page.waitForFunction(() => !document.getElementById('film-video').hasAttribute('src'));
    assert.equal(await page.evaluate(() => window.__xle.index), result.last, 'Return to 3D');
    assert.ok(responses.includes(206), 'Browser did not receive any byte ranges');
    assert.deepEqual(errors, []);
    console.log(`${key} · ${ids.length} seeks · ${result.cues} cues · range requests and return to 3D passed`);
  } finally {
    await page.close();
  }
}

(async () => {
  const { FILMS, FILM_FPS } = await import('../tutorial/media.js');
  const { filmIndex } = await import('../src/player.js');
  const keys = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  if (!keys.length) keys.push(...Object.keys(FILMS));
  for (const key of keys) {
    const film = FILMS[key];
    assert.ok(film, 'Unknown build ' + key);
    const tl = { steps: Object.keys(film.steps).map((id) => ({ id })) };
    for (const [i, step] of tl.steps.entries()) {
      const [start] = film.steps[step.id];
      assert.equal(filmIndex(tl, film, start / FILM_FPS), i, step.id);
      assert.equal(filmIndex(tl, film, (start - 0.5) / FILM_FPS), Math.max(0, i-1), step.id);
    }
    assert.equal(filmIndex(tl, film, film.length / FILM_FPS), tl.steps.length-1);
    console.log(key, '·', tl.steps.length, 'step boundaries passed');
  }
  if (process.argv.includes('--index-only')) return;
  const server = spawn('python3', ['-u', 'tools/serve.py', '0'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] });
  let browser;
  try {
    const [line] = await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw new Error('Python server failed to start'); }),
    ]);
    const base = String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
    browser = await launch({ software: true });
    for (const key of keys) await inspect(browser, base, key, FILMS[key], FILM_FPS);
  } finally {
    server.kill();
    if (browser) await browser.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
