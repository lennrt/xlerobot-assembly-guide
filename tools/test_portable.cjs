#!/usr/bin/env node
// Run on the extracted ZIP. Allow local documents, deny external network
// requests, and insist that the 3D page has no supporting file requests.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serve, launch, ready } = require('./lib/browser.cjs');
const arg = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
const folder = path.resolve(arg('--root', 'build/portable/XLeRobot'));
const films = path.resolve(arg('--videos', 'docs/video'));
const proof = arg('--proof', null);

async function inspectManual(page, base, key, film) {
  const [variant, arms = 'loose'] = key.split('-');
  await page.goto(`${base}/docs/manual-${key}.html`, { waitUntil: 'domcontentloaded' });
  const { links, files, missing } = await page.evaluate(() => ({
    links: Array.from(document.querySelectorAll('.step-num'), (a) => [
      a.href, a.parentElement.querySelector('.clock').href,
    ]),
    files: [...new Set(Array.from(document.querySelectorAll('a[href],img[src]'), (a) => a.href || a.src))],
    missing: Array.from(document.querySelectorAll('a[href^="#"]')).filter((a) => !document.getElementById(a.hash.slice(1))).length,
  }));
  assert.equal(missing, 0);
  const ids = Object.keys(film.steps);
  assert.equal(links.length, ids.length);
  for (const [i, [guide, time]] of links.entries()) {
    const hash = '#' + variant + '-' + ids[i].replace(/[^A-Za-z0-9]+/g, '-');
    assert.equal(guide, `${base}/index.html?arms=${arms}${hash}`);
    assert.equal(time, `${base}/index.html?arms=${arms}&film=1${hash}`);
  }
  for (const url of files) {
    if (url.startsWith(base + '/')) assert.ok(fs.existsSync(path.join(folder, new URL(url).pathname)), url);
  }
  return links;
}

async function testPlayer(page, key, film, links, fps) {
  const ids = Object.keys(film.steps);
  const selected = ids.indexOf('h.link');
  const time = (i) => film.steps[ids[i]][0] / fps;
  const url = new URL(links[selected][1]);
  url.searchParams.set('gfx', 'fast');
  await page.goto(url.href);
  await ready(page);
  const build = key.split('-');
  const state = () => page.evaluate(() => {
    const a = window.__xle;
    return [a.variant, a.arms, a.tl.steps[a.index].id, a.playing];
  });
  const expected = (i) => [build[0], build[1] || 'loose', ids[i], false];
  assert.deepEqual(await state(), expected(selected));
  assert.ok(await page.isVisible('#film-choice'));
  assert.equal(await page.getAttribute('#film-video', 'src'), null);
  assert.equal(await page.inputValue('#film-step'), String(selected));
  assert.match(await page.getAttribute('.toc-print', 'href'), new RegExp('manual-' + key + '.html$'));
  assert.equal(await page.locator('#film-step option').count(), ids.length);
  if (proof) await page.screenshot({ path: path.join(proof, key + '-choose.png') });
  const pick = (file) => page.setInputFiles('#film-picker', file);
  if (key === 'cart') {
    await pick(path.resolve('docs/video/hello.mp4'));
    await page.waitForSelector('#film-error:visible');
    assert.match(await page.textContent('#film-error'), /length does not match/);
  }
  await pick(path.join(films, film.file + '.mp4'));
  await page.waitForFunction(() => {
    const video = document.getElementById('film-video');
    return (video.readyState >= 2 && !video.seeking) || !document.getElementById('film-error').hidden;
  });
  assert.equal(await page.isVisible('#film-error'), false, await page.textContent('#film-error'));
  const moment = await page.evaluate(() => {
    const video = document.getElementById('film-video');
    video.pause();
    video.textTracks[0].mode = 'showing';
    return video.currentTime;
  });
  assert.ok(Math.abs(moment - time(selected)) < 3, `${moment} versus ${time(selected)}`);
  await page.waitForFunction(() => document.querySelector('#film-video track').readyState === 2);
  if (proof) await page.screenshot({ path: path.join(proof, key + '-playing.png') });
  const next = ids.indexOf('w.hub');
  await page.selectOption('#film-step', String(next));
  await page.waitForFunction((t) => {
    const v = document.getElementById('film-video');
    return !v.seeking && Math.abs(v.currentTime - t) < .08;
  }, time(next));
  await page.click('#film-inspect');
  await page.waitForFunction(() => !document.getElementById('film-video').hasAttribute('src'));
  assert.deepEqual(await state(), expected(next));
  await page.click('#btn-film');
  await page.waitForFunction(() => document.getElementById('film-video').readyState >= 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#film').open);
  assert.deepEqual(await state(), expected(next));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
}

(async () => {
  const { FILMS, FILM_FPS } = await import('../tutorial/media.js');
  const { server, base } = await serve(folder);
  const browser = await launch();
  const problems = [];
  try {
    for (const [key, film] of Object.entries(FILMS)) {
      const phone = key.endsWith('assembled');
      const page = await browser.newPage({ viewport: phone ? { width: 390, height: 780 } : { width: 1330, height: 880 } });
      page.setDefaultTimeout(120000);
      page.on('pageerror', (e) => problems.push(e.message));
      await page.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
        if (!u.startsWith(base + '/') || (page.url().includes('/index.html') && !route.request().isNavigationRequest())) {
          problems.push('Unexpected resource ' + u.slice(0, 120));
          return route.abort();
        }
        return route.continue();
      });
      const links = await inspectManual(page, base, key, film);
      await testPlayer(page, key, film, links, FILM_FPS);
      await page.close();
      assert.deepEqual(problems, []);
      console.log(key, '·', links.length, 'pairs of links · local playback and captions passed');
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
