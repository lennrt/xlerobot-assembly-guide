#!/usr/bin/env node
// Render the build (or part of it) to a video file, frame by frame.
//
//   node tools/record_video.cjs --variant cart --out xlerobot-cart.mp4
//   node tools/record_video.cjs --variant kit --from w.motor --to w.right --size 1280x720 --out wheels.mp4
//
// It opens the guide in presentation mode (?present=1: captions instead of controls, camera
// driven by the timeline), steps the build clock by 1/fps, and pipes a screenshot of every
// frame to ffmpeg. Nothing is played back in real time, so a slow machine only takes longer;
// the result is the same. The output format follows the file extension: .mp4, .webm, .gif
// or .webp. An .mp4 or .webm gets a chapter marker for every chapter of the guide.
//
//   --subtitles        also write <out>.srt (the text of every step, timed), <out>.chapters.txt
//                      (a chapter list for a video description) and <out>.ffmeta
//   --captions off     leave the caption box out of the picture (use with --subtitles)
//   --sidecars-only    write those three files for the range and render nothing
//   --intro 3          seconds of opening card (title, build option, "unofficial" notice).
//                      A recording that starts at the first step gets 3 s unless told otherwise.
//
// Needs ffmpeg on the PATH and Playwright with its Chromium:
//   npm install --no-save playwright && npx playwright install chromium
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OPTIONS = {
  variant: ['cart', 'build option: cart or kit'],
  out: ['', 'output file (default xlerobot-<variant>.mp4)'],
  size: ['1920x1080', 'frame size in pixels'],
  fps: ['30', 'frames per second'],
  speed: ['1', 'playback speed (2 = twice as fast)'],
  from: ['', 'id of the first step to record (default: the first step)'],
  to: ['', 'id of the last step to record (default: the last step)'],
  theme: ['light', 'light or dark'],
  scale: ['1', 'device pixel ratio; 2 renders at twice the size'],
  quality: ['18', 'x264/VP9 quality (CRF): lower is better and larger'],
  hold: ['1.5', 'seconds to hold the last frame'],
  intro: ['', 'seconds of opening card; default 3 when recording from the first step, else 0'],
  labels: ['on', 'part callouts in the 3D view: on or off'],
  captions: ['on', 'the caption box in the picture: on or off'],
  subtitles: [false, 'also write <out>.srt, <out>.chapters.txt and <out>.ffmeta'],
  'sidecars-only': [false, 'write the subtitle and chapter files and render nothing'],
  software: [false, 'force software rendering (no GPU)'],
  headed: [false, 'show the browser window while recording'],
};

function parseArgs(argv) {
  const o = Object.fromEntries(Object.entries(OPTIONS).map(([k, [d]]) => [k, d]));
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { usage(); process.exit(0); }
    const key = a.replace(/^--/, '');
    if (!a.startsWith('--') || !(key in OPTIONS)) { console.error(`unknown option ${a}\n`); usage(); process.exit(2); }
    if (typeof OPTIONS[key][0] === 'boolean') o[key] = true;
    else { if (argv[i + 1] === undefined) { console.error(`${a} needs a value`); process.exit(2); } o[key] = argv[++i]; }
  }
  return o;
}
function usage() {
  console.log('usage: node tools/record_video.cjs [options]\n');
  for (const [k, [d, help]] of Object.entries(OPTIONS)) console.log(`  --${k.padEnd(14)} ${help}${d !== '' && d !== false ? ` (default ${d})` : ''}`);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.bin': 'application/octet-stream', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ------------------------------------------------------------------- chapters and subtitles
const plain = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const clock = (sec, sep) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};

// steps: [{ t0, d, no, title, text, chapter, check }] on the build clock -> times in the video
function sidecars(steps, { t0, speed, hold, title, lead = 0 }) {
  const at = (t) => lead + (t - t0) / speed;
  const end = at(steps[steps.length - 1].t0 + steps[steps.length - 1].d) + hold;
  const chapters = [];
  for (const s of steps) {
    const last = chapters[chapters.length - 1];
    if (last && last.title === s.chapter) last.end = at(s.t0 + s.d); else chapters.push({ title: s.chapter, start: at(s.t0), end: at(s.t0 + s.d) });
  }
  chapters[chapters.length - 1].end = end;
  chapters[0].start = 0; // the opening card belongs to the first chapter
  const srt = steps.map((s, i) => {
    const stop = i === steps.length - 1 ? end : at(s.t0 + s.d) - 0.05;
    const check = s.check ? '\n(Check this step: not in the written manual yet.)' : '';
    return `${i + 1}\n${clock(at(s.t0), ',')} --> ${clock(stop, ',')}\n${s.no} ${s.title}\n${plain(s.text)}${check}\n`;
  }).join('\n');
  const stamp = (sec) => { const t = Math.floor(sec + 0.05); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const list = chapters.map((c) => `${stamp(c.start)} ${c.title}`).join('\n') + '\n';
  const esc = (v) => String(v).replace(/([=;#\\\n])/g, '\\$1');
  const ffmeta = [';FFMETADATA1', `title=${esc(title)}`, ...chapters.flatMap((c) => ['[CHAPTER]', 'TIMEBASE=1/1000', `START=${Math.round(c.start * 1000)}`, `END=${Math.round(c.end * 1000)}`, `title=${esc(c.title)}`])].join('\n') + '\n';
  return { srt, list, ffmeta, chapters };
}

function encoderArgs(out, fps, quality, meta) {
  const frames = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-'];
  // chapter markers travel in a second input; only the container formats that can hold them get it
  const input = meta ? [...frames, '-i', meta, '-map', '0:v', '-map_metadata', '1', '-map_chapters', '1'] : frames;
  switch (path.extname(out).toLowerCase()) {
    case '.mp4': return [...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', quality, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];
    case '.webm': return [...input, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(+quality + 14), '-pix_fmt', 'yuv420p', out];
    case '.gif': return [...frames, '-filter_complex', 'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', out];
    case '.webp': return [...frames, '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '72', '-compression_level', '5', '-loop', '0', out];
    default: throw new Error(`unsupported output type "${path.extname(out)}": use .mp4, .webm, .gif or .webp`);
  }
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const m = /^(\d+)x(\d+)$/.exec(o.size);
  if (!m) throw new Error('--size must look like 1920x1080');
  const [width, height] = [+m[1], +m[2]];
  const fps = +o.fps;
  const speed = +o.speed;
  if (!(fps > 0) || !(speed > 0)) throw new Error('--fps and --speed must be positive numbers');
  const out = path.resolve(o.out || `xlerobot-${o.variant}.mp4`);

  let chromium;
  try { ({ chromium } = require('playwright')); } catch {
    throw new Error('Playwright is not installed. Run: npm install --no-save playwright && npx playwright install chromium');
  }
  const server = await serve();
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(o.software ? ['--use-gl=angle', '--use-angle=swiftshader'] : [])];
  const browser = await chromium.launch({ headless: !o.headed, args });
  let ffmpeg;
  let metaFile = null;
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +o.scale, colorScheme: o.theme === 'dark' ? 'dark' : 'light' });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?present=1&static=1&variant=${encodeURIComponent(o.variant)}${o.captions === 'off' ? '&caption=0' : ''}`);
    await page.waitForFunction('document.getElementById("app").dataset.ready === "1"', null, { timeout: 180000 });
    await page.evaluate(() => document.fonts.ready);

    const range = await page.evaluate(([from, to, labels]) => {
      const app = window.__xle;
      app.showLabels = labels;
      const steps = app.tl.steps;
      const find = (id, fallback) => { if (!id) return fallback; const i = steps.findIndex((s) => s.id === id); if (i < 0) throw new Error(`no step "${id}" in this build option; ids: ${steps.map((s) => s.id).join(' ')}`); return i; };
      const a = find(from, 0);
      const b = find(to, steps.length - 1);
      if (b < a) throw new Error('--to comes before --from');
      const cues = app.api.stepInfo().slice(a, b + 1).map((s) => ({ ...s, d: s.duration }));
      return { t0: steps[a].t0, t1: steps[b].t0 + steps[b].duration, steps: b - a + 1, first: a === 0, variant: app.variant, cues, title: `${document.querySelector('.brand-text strong')?.textContent || document.title} assembly` };
    }, [o.from, o.to, o.labels !== 'off']);
    if (range.variant !== o.variant) throw new Error(`unknown build option "${o.variant}": use cart or kit`);

    const still = ['.gif', '.webp'].includes(path.extname(out).toLowerCase());
    const intro = o.intro !== '' ? Math.max(0, +o.intro || 0) : range.first && !still ? 3 : 0;
    const side = sidecars(range.cues, { t0: range.t0, speed, hold: +o.hold, lead: intro, title: `${range.title}, ${o.variant === 'cart' ? 'with the IKEA cart' : 'kit only'}` });
    const stem = out.replace(/\.[^.\\/]+$/, '');
    if (o.subtitles || o['sidecars-only']) {
      fs.writeFileSync(`${stem}.srt`, side.srt);
      fs.writeFileSync(`${stem}.chapters.txt`, side.list);
      fs.writeFileSync(`${stem}.ffmeta`, side.ffmeta);
      console.log(`wrote ${stem}.srt, .chapters.txt and .ffmeta (${range.cues.length} steps, ${side.chapters.length} chapters)`);
    }
    if (o['sidecars-only']) return;
    const withChapters = ['.mp4', '.webm'].includes(path.extname(out).toLowerCase());
    if (withChapters) { metaFile = path.join(os.tmpdir(), `xlerobot-${process.pid}.ffmeta`); fs.writeFileSync(metaFile, side.ffmeta); }

    const span = (range.t1 - range.t0) / speed;
    const frames = Math.max(1, Math.round(span * fps)) + Math.round(+o.hold * fps);
    console.log(`${range.steps} steps, ${span.toFixed(1)} s of video (${intro ? `${intro} s opening card, ` : ''}+${o.hold} s hold), ${frames} frames at ${width * o.scale}x${height * o.scale} -> ${out}`);

    ffmpeg = spawn('ffmpeg', encoderArgs(out, fps, o.quality, metaFile), { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((resolve, reject) => {
      ffmpeg.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? 'ffmpeg was not found on the PATH' : e.message)));
      ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
    });
    ffmpeg.stdin.on('error', () => { /* reported through "close" */ });

    const send = async (shot) => { if (!ffmpeg.stdin.write(shot)) await new Promise((r) => ffmpeg.stdin.once('drain', r)); };
    if (intro > 0) {
      // the opening card over the first frame: held, then faded out over the last half second
      await page.evaluate((time) => { window.__xle.api.seek(time); window.__xle.api.titleCard(1); return new Promise((r) => requestAnimationFrame(r)); }, range.t0);
      const fade = Math.min(Math.round(fps * 0.5), Math.round(intro * fps) - 1);
      const card = await page.screenshot({ type: 'jpeg', quality: 95 });
      for (let n = 0; n < Math.round(intro * fps) - fade; n++) await send(card);
      for (let n = 1; n <= fade; n++) {
        await page.evaluate((v) => { window.__xle.api.titleCard(v); return new Promise((r) => requestAnimationFrame(r)); }, 1 - n / (fade + 1));
        await send(await page.screenshot({ type: 'jpeg', quality: 95 }));
      }
      await page.evaluate(() => window.__xle.api.titleCard(0));
    }
    const started = Date.now();
    for (let n = 0; n < frames; n++) {
      // stop a hair before the end of the range: the instant a step ends is also the start of the
      // next one, and the closing hold must keep showing the step that was recorded
      const t = Math.min(range.t1 - 1e-4, range.t0 + (n * speed) / fps);
      await page.evaluate((time) => { window.__xle.api.seek(time); return new Promise((r) => requestAnimationFrame(r)); }, t);
      await send(await page.screenshot({ type: 'jpeg', quality: 95 }));
      if (n % Math.max(1, Math.round(fps * 2)) === 0 || n === frames - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const left = n > 0 ? (elapsed / n) * (frames - n) : 0;
        const eta = n === frames - 1 ? 'done' : n > 0 ? `about ${Math.ceil(left / 60)} min left` : '';
        process.stdout.write(`\r  frame ${n + 1}/${frames}  ${(((n + 1) / frames) * 100).toFixed(0)}%  ${eta}            `);
      }
    }
    process.stdout.write('\n');
    ffmpeg.stdin.end();
    await done;
    console.log(`wrote ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
  } finally {
    if (ffmpeg && ffmpeg.exitCode === null) ffmpeg.kill();
    if (metaFile) fs.rmSync(metaFile, { force: true });
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  // an error raised inside the page arrives wrapped, with a stack: keep the sentence
  const message = String(e.message).split('\n')[0].replace(/^page\.\w+: (Error: )?/, '');
  console.error(`\nrecord_video: ${message}`);
  process.exit(1);
});
