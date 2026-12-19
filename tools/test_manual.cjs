#!/usr/bin/env node
// Check local print and phone layouts in Chromium. --pdf also writes A4 proofs
// to build/manuals/. Set an argument such as "kit" to check just that build.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { ROOT, launch, serve } = require('./lib/browser.cjs');

function inspect([mode, expected]) {
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const sheets = all('.sheet');
  const errors = [];
  const name = (el) => el.id || el.closest('[id]')?.id || el.tagName;
  const require = (ok, detail) => { if (!ok) errors.push(detail); };
  const measured = (el) => el.getBoundingClientRect();
  const { innerWidth: width } = window;
  if (mode === 'print') {
    const actual = all('.step').map((s) => s.id);
    require(actual.join(',') === expected.join(','), 'Step IDs differ from the film edit');
    require(all('.step .view > img').length === actual.length, 'Missing step figure');
    for (const el of all('img')) require(el.complete && el.naturalWidth > 0, 'Missing ' + el.getAttribute('src'));
    for (const link of all('a[href^="#"]')) require(document.getElementById(link.hash.slice(1)), 'Broken anchor ' + link.hash);
    const ids = all('[id]').map((el) => el.id);
    require(new Set(ids).size === ids.length, 'Duplicate anchor');
    for (const face of document.fonts) require(face.status === 'loaded', face.family + ' did not load');
    for (const el of all('.sheet > .body, .step, .parts-grid figure')) {
      const bottom = measured(el).bottom;
      const inner = Math.max(...Array.from(el.children, (child) => measured(child).bottom));
      require(inner <= bottom + 1, `${name(el)} ${el.className} overflows by ${Math.ceil(inner - bottom)} px`);
      require(el.scrollWidth <= el.clientWidth + 1, 'Too wide on ' + name(el));
    }
  } else {
    require(document.documentElement.scrollWidth <= width + 1, 'Horizontal scroll at ' + width);
    for (const el of all('header, footer, th, td, dt, dd, h1, h2, h3, p, img, a, .heading, .meta, .chapter, figure')) {
      const r = measured(el);
      require(r.right <= width + 1 && r.left >= -1, `${name(el)} offscreen at ${width} px (${el.textContent.slice(0, 18)})`);
    }
  }
  return { total: sheets.length, errors };
}

(async () => {
  const { FILMS } = await import('../tutorial/media.js');
  const args = process.argv.slice(2);
  const selected = args.filter((a) => !a.startsWith('-'));
  const pdf = args.includes('--pdf');
  const out = path.join(ROOT, 'build/manuals');
  if (pdf) fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  const {server, base} = await serve();
  let issues = 0;
  try {
    for (const build of selected.length ? selected : Object.keys(FILMS)) {
      const steps = Object.keys(FILMS[build].steps).map((s) => s.replace(/[^A-Za-z0-9]+/g, '-'));
      const page = await browser.newPage({ viewport: { width: 920, height: 1190 } });
      page.setDefaultTimeout(240000);
      const file = 'manual-' + build;
      const url = new URL('/docs/' + file + '.html', base);
      await page.emulateMedia({ media: 'print' });
      await page.goto(url.href);
      await page.evaluate(() => document.fonts.ready);
      for (const mode of ['print', 720, 420, 320]) {
        if (mode !== 'print') {
          await page.emulateMedia({ media: 'screen' });
          await page.setViewportSize({ width: mode, height: 780 });
        }
        const report = await page.evaluate(inspect, [mode, steps]);
        if (mode === 'print') {
          console.log(`${file} · ${steps.length} steps · ${report.total} sheets`);
          if (pdf) await page.pdf({ path: path.join(out, file + '.pdf'), preferCSSPageSize: true,
            format: 'A4', printBackground: true, tagged: true, outline: true });
        }
        if (report.errors.length) {
          console.error(mode, report.errors.slice(0, 25), report.errors.length);
          issues += report.errors.length;
        }
      }
      await page.close();
    }
  } finally {
    server.close();
    await browser.close();
  }
  if (issues) throw new Error(issues + ' manual layout errors');
  console.log('Checked print and screen layouts.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
