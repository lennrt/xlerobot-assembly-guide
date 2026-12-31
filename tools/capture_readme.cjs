#!/usr/bin/env node
// Actual workbench screenshots at twice CSS density. Select names on the
// command line to reproduce individual views. Review before copying to docs/.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, serve, launch, ready } = require('./lib/browser.cjs');
const out = path.join(ROOT, 'build', 'previews');
const requested = process.argv.slice(2);
const wanted = (name) => !requested.length || requested.includes(name);
const views = [
  // File, step, fraction, optional inspection view and its own fraction.
  ['step', 'L.j1.shoulder', .134],
  ['reverse', 'L.j1.shoulder', 1, 2, .50],
  ['fit', 'c.fit', 1],
  ['chapter', 'p.isolate', 1, 1, .72],
  ['wave', 'o.intro', .28],
  ['finished', 'f.cart', 1],
  ['layout', 'o.layout', 1],
  ['mobile', 'L.j1.motor', 1, 2, .52],
  ['phone-fit', 'c.fit', 1],
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { server, base } = await serve();
  const browser = await launch({ software: true });
  const page = await browser.newPage({
    viewport: { width: 1480, height: 1020 }, deviceScaleFactor: 2,
    reducedMotion: 'no-preference', colorScheme: 'light',
  });
  page.setDefaultTimeout(240000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  try {
    if (views.some(([name]) => wanted(name))) {
      await page.goto(base + '/?static=1&gfx=sharp&step=L.j1.motor');
      await ready(page);
    }
    for (const [name, id, u, detail, phase] of views) {
      if (!wanted(name)) continue;
      const phone = name === 'mobile' || name.startsWith('phone-');
      const viewport = phone ? { width: 393, height: 852 } : { width: 1480, height: 1020 };
      await page.setViewportSize(viewport);
      await page.evaluate(async ({ id, u, detail, phase }) => {
        const a = window.__xle;
        const step = a.tl.steps.find((s) => s.id === id);
        a.api.goTo(step.index, { u, fly: false });
        document.querySelector('#hint').classList.add('gone');
        if (detail != null) {
          a.api.detail(detail, false);
          const slider = document.querySelector('#detail-scrub');
          if (!slider.hidden && a.detail.end > a.detail.start) {
            slider.value = phase * 1000;
            slider.dispatchEvent(new Event('input'));
          }
        }
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (a.viewer.dirty) a.viewer.renderNow();
        if (document.documentElement.scrollWidth > innerWidth) throw new Error('Horizontal overflow');
        const credit = document.querySelector('.guide-credit');
        if (credit.clientHeight === 0 || !credit.textContent.includes('Lennart Rudolph')) throw new Error('Missing byline');
      }, { id, u, detail, phase });
      await page.screenshot({ path: path.join(out, 'preview-' + name + '.png'), animations: 'disabled' });
      console.log(name, '·', id, '·', viewport.width * 2, '×', viewport.height * 2);
    }
    if (wanted('manual')) {
      await page.setViewportSize({ width: 930, height: 1240 });
      await page.emulateMedia({ media: 'print' });
      await page.goto(base + '/docs/manual-cart.html');
      await page.evaluate(() => document.fonts.ready);
      const sheet = page.locator('.sheet:has(#L-j1-shoulder)');
      await sheet.screenshot({ path: path.join(out, 'preview-manual.png') });
      console.log('manual · shoulder');
    }
    if (problems.length) throw new Error(problems.join('\n'));
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
