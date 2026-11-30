#!/usr/bin/env node
// Renders the pictures of the illustrated listings and the printable manual:
//
//   docs/steps/<build option>/<step>.jpg   one per step: the step finished, with what it adds
//                                          highlighted and named, from the step's own viewpoint
//   docs/parts/<part>.jpg                  one per distinct part, alone on the centimetre grid
//
//   node tools/render_steps.cjs                       every step of both build options
//   node tools/render_steps.cjs --variant kit         one build option
//   node tools/render_steps.cjs --only h.base,h.yaw   only these steps (after changing them)
//   node tools/render_steps.cjs --parts-only          only the part pictures
//   node tools/render_steps.cjs --pdf                 also print docs/manual-*.html to PDF
//
// Run tools/export_steps.mjs afterwards: it links the pictures into the listings. Needs
// Playwright with its Chromium (see tools/record_video.cjs); no ffmpeg.
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, serve, launch, ready, message } = require('./lib/browser.cjs');

const OPTIONS = {
  variant: ['', 'build option: cart or kit (default: both)'],
  only: ['', 'comma-separated step ids to render (default: all)'],
  size: ['880x550', 'picture size in pixels'],
  quality: ['82', 'JPEG quality'],
  theme: ['light', 'light or dark'],
  out: ['docs/steps', 'output folder'],
  'parts-only': [false, 'render only the part pictures (docs/parts)'],
  pdf: [false, 'also print docs/manual-<build option>.html to a PDF beside it'],
  'pdf-only': [false, 'print the PDFs and render no pictures'],
  software: [false, 'force software rendering (no GPU)'],
};

function parseArgs(argv) {
  const o = Object.fromEntries(Object.entries(OPTIONS).map(([k, [d]]) => [k, d]));
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const key = a.replace(/^--/, '');
    if (a === '-h' || a === '--help') { for (const [k, [d, help]] of Object.entries(OPTIONS)) console.log(`  --${k.padEnd(9)} ${help}${d !== '' && d !== false ? ` (default ${d})` : ''}`); process.exit(0); }
    if (!a.startsWith('--') || !(key in OPTIONS)) { console.error(`unknown option ${a}`); process.exit(2); }
    if (typeof OPTIONS[key][0] === 'boolean') o[key] = true;
    else { if (argv[i + 1] === undefined) { console.error(`${a} needs a value`); process.exit(2); } o[key] = argv[++i]; }
  }
  return o;
}

const slug = (id) => id.replace(/[^A-Za-z0-9]+/g, '-');

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const m = /^(\d+)x(\d+)$/.exec(o.size);
  if (!m) throw new Error('--size must look like 880x550');
  const variants = o.variant ? [o.variant] : ['cart', 'kit'];
  const only = o.only ? new Set(o.only.split(',').map((s) => s.trim())) : null;
  const { server, base } = await serve();
  const browser = await launch({ software: o.software });
  try {
    // the part pictures come from the with-cart build, which has every part of both
    if (!o['pdf-only'] && !only && (o['parts-only'] || variants.includes('cart'))) {
      const page = await browser.newPage({ viewport: { width: 520, height: 390 }, deviceScaleFactor: 1, colorScheme: o.theme === 'dark' ? 'dark' : 'light' });
      page.on('pageerror', (e) => console.error('page error:', e.message));
      await page.goto(`${base}/index.html?present=1&caption=0&still=1&static=1&variant=cart`);
      await ready(page);
      const items = (await page.evaluate(() => window.__xle.api.catalogue())).flatMap((sec) => sec.items);
      const dir = path.resolve(ROOT, path.dirname(o.out), 'parts');
      fs.mkdirSync(dir, { recursive: true });
      for (const [n, item] of items.entries()) {
        await page.evaluate((id) => { window.__xle.api.partShot(id); return new Promise((r) => requestAnimationFrame(r)); }, item.id);
        await page.screenshot({ path: path.join(dir, item.file), type: 'jpeg', quality: +o.quality });
        process.stdout.write(`\r  parts: ${n + 1} picture${n ? 's' : ''}   `);
      }
      const stale = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg') && !items.some((i) => i.file === f));
      if (stale.length) console.log(`\n  not used by any part: ${stale.join(', ')}`);
      process.stdout.write(`\r  parts: ${items.length} pictures in ${path.relative(ROOT, dir)}\n`);
      await page.close();
    }
    for (const variant of o['pdf-only'] || o['parts-only'] ? [] : variants) {
      const page = await browser.newPage({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: 1, colorScheme: o.theme === 'dark' ? 'dark' : 'light' });
      page.on('pageerror', (e) => console.error('page error:', e.message));
      await page.goto(`${base}/index.html?present=1&caption=0&still=1&static=1&variant=${encodeURIComponent(variant)}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      const steps = await page.evaluate(() => ({ variant: window.__xle.variant, ids: window.__xle.tl.steps.map((s) => s.id) }));
      if (steps.variant !== variant) throw new Error(`unknown build option "${variant}": use cart or kit`);
      if (only) for (const id of only) if (!steps.ids.includes(id) && variants.length === 1) throw new Error(`no step "${id}" in the ${variant} build`);
      const dir = path.resolve(ROOT, o.out, variant);
      fs.mkdirSync(dir, { recursive: true });
      let n = 0;
      for (let i = 0; i < steps.ids.length; i++) {
        if (only && !only.has(steps.ids[i])) continue;
        await page.evaluate((k) => { window.__xle.api.still(k); return new Promise((r) => requestAnimationFrame(r)); }, i);
        await page.screenshot({ path: path.join(dir, `${slug(steps.ids[i])}.jpg`), type: 'jpeg', quality: +o.quality });
        n++;
        process.stdout.write(`\r  ${variant}: ${n} picture${n === 1 ? '' : 's'}   `);
      }
      // pictures of steps that no longer exist are linked by nothing: say so, and leave deleting to the person
      const stale = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg') && !steps.ids.some((id) => `${slug(id)}.jpg` === f));
      if (stale.length) console.log(`\n  not used by any step of the ${variant} build: ${stale.join(', ')}`);
      process.stdout.write(`\r  ${variant}: ${n} picture${n === 1 ? '' : 's'} in ${path.relative(ROOT, dir)}\n`);
      await page.close();
    }
    if (o.pdf || o['pdf-only']) {
      for (const variant of variants) {
        const html = `docs/manual-${variant}.html`;
        if (!fs.existsSync(path.join(ROOT, html))) { console.error(`${html} does not exist yet: run node tools/export_steps.mjs first`); continue; }
        const page = await browser.newPage();
        await page.goto(`${base}/${html}`, { waitUntil: 'load' });
        const pdf = path.join(ROOT, `docs/manual-${variant}.pdf`);
        await page.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
        console.log(`  wrote docs/manual-${variant}.pdf (${(fs.statSync(pdf).size / 1e6).toFixed(1)} MB)`);
        await page.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(`\nrender_steps: ${message(e)}`); process.exit(1); });
