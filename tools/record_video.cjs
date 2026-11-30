#!/usr/bin/env node
// Render the build (or part of it) to a video file, frame by frame.
//
//   node tools/record_video.cjs --variant cart --out xlerobot-cart.mp4
//   node tools/record_video.cjs --variant kit --from w.motor --to w.right --size 1280x720 --out wheels.mp4
//   node tools/record_video.cjs --variant cart --arms assembled --out xlerobot-cart-assembled-arms.mp4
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
//   --by-chapter DIR   render one file per chapter into DIR, then join them into the output
//                      (.mp4 only). A chapter already rendered with the same settings is not
//                      rendered again, so a long recording can be stopped and resumed, and
//                      after a change to some steps only their chapters are redone.
//
// Needs ffmpeg on the PATH and Playwright with its Chromium:
//   npm install --no-save playwright && npx playwright install chromium
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { serve, launch, ready, message } = require('./lib/browser.cjs');

const OPTIONS = {
  variant: ['cart', 'build option: cart or kit'],
  arms: ['loose', 'how the arms arrived: loose (build them) or assembled (leave the arm chapters out)'],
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
  'by-chapter': ['', 'folder for one file per chapter; finished chapters are reused (.mp4 only)'],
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

// ------------------------------------------------------------------- chapters and subtitles
const plain = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const clock = (sec, sep) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};

// steps: [{ t0, d, no, title, text, chapter, check }] on the build clock -> times in the video
// `at` maps a moment on the build clock to its time in the video; `end` is the video's length.
function sidecars(steps, { at, end, title }) {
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

// Renders the frames of [t0, t1) on the build clock into one file. Returns the number of frames.
async function renderRange(page, { t0, t1, intro, hold, fps, speed, out, quality, meta, label }) {
  const body = Math.max(1, Math.round(((t1 - t0) / speed) * fps));
  const introFrames = Math.round(intro * fps);
  const frames = body + Math.round(hold * fps);
  const ffmpeg = spawn('ffmpeg', encoderArgs(out, fps, quality, meta), { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    ffmpeg.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? 'ffmpeg was not found on the PATH' : e.message)));
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });
  ffmpeg.stdin.on('error', () => { /* reported through "close" */ });
  const send = async (shot) => { if (!ffmpeg.stdin.write(shot)) await new Promise((r) => ffmpeg.stdin.once('drain', r)); };
  const shoot = () => page.screenshot({ type: 'jpeg', quality: 95 });
  try {
    if (introFrames > 0) {
      // the opening card over the first frame: held, then faded out over the last half second
      await page.evaluate((time) => { window.__xle.api.seek(time); window.__xle.api.titleCard(1); return new Promise((r) => requestAnimationFrame(r)); }, t0);
      const fade = Math.min(Math.round(fps * 0.5), introFrames - 1);
      const card = await shoot();
      for (let n = 0; n < introFrames - fade; n++) await send(card);
      for (let n = 1; n <= fade; n++) {
        await page.evaluate((v) => { window.__xle.api.titleCard(v); return new Promise((r) => requestAnimationFrame(r)); }, 1 - n / (fade + 1));
        await send(await shoot());
      }
      await page.evaluate(() => window.__xle.api.titleCard(0));
    }
    const started = Date.now();
    for (let n = 0; n < frames; n++) {
      // stop a hair before the end of the range: the instant a step ends is also the start of the
      // next one, and the closing hold must keep showing the step that was recorded
      const t = Math.min(t1 - 1e-4, t0 + (n * speed) / fps);
      await page.evaluate((time) => { window.__xle.api.seek(time); return new Promise((r) => requestAnimationFrame(r)); }, t);
      await send(await shoot());
      if (n % Math.max(1, Math.round(fps * 2)) === 0 || n === frames - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const left = n > 0 ? (elapsed / n) * (frames - n) : 0;
        const eta = n === frames - 1 ? 'done' : n > 0 ? `about ${Math.ceil(left / 60)} min left` : '';
        process.stdout.write(`\r  ${label}frame ${n + 1}/${frames}  ${(((n + 1) / frames) * 100).toFixed(0)}%  ${eta}            `);
      }
    }
    process.stdout.write('\n');
    ffmpeg.stdin.end();
    await done;
  } finally {
    if (ffmpeg.exitCode === null) ffmpeg.kill();
  }
  return introFrames + frames;
}

const run = (cmd, args) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `${cmd} was not found on the PATH` : e.message)));
  p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`))));
});

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const m = /^(\d+)x(\d+)$/.exec(o.size);
  if (!m) throw new Error('--size must look like 1920x1080');
  const [width, height] = [+m[1], +m[2]];
  const fps = +o.fps;
  const speed = +o.speed;
  const hold = +o.hold;
  if (!(fps > 0) || !(speed > 0)) throw new Error('--fps and --speed must be positive numbers');
  if (!['loose', 'assembled'].includes(o.arms)) throw new Error('--arms must be loose or assembled');
  const build = `${o.variant}${o.arms === 'assembled' ? '-assembled' : ''}`; // names this build in file names
  const out = path.resolve(o.out || `xlerobot-${build}.mp4`);
  const ext = path.extname(out).toLowerCase();
  const dir = o['by-chapter'] ? path.resolve(o['by-chapter']) : null;
  if (dir && ext !== '.mp4') throw new Error('--by-chapter writes .mp4 only');

  const { server, base } = await serve();
  const browser = await launch({ software: o.software, headed: o.headed });
  let metaFile = null;
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +o.scale, colorScheme: o.theme === 'dark' ? 'dark' : 'light' });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`${base}/index.html?present=1&static=1&variant=${encodeURIComponent(o.variant)}&arms=${o.arms}${o.captions === 'off' ? '&caption=0' : ''}`);
    await ready(page);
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

    const intro = o.intro !== '' ? Math.max(0, +o.intro || 0) : range.first && !['.gif', '.webp'].includes(ext) ? 3 : 0;
    const title = `${range.title}, ${o.variant === 'cart' ? 'with the IKEA cart' : 'kit only'}${o.arms === 'assembled' ? ', arms assembled' : ''}`;
    const stem = out.replace(/\.[^.\\/]+$/, '');
    const writeSidecars = (side) => {
      fs.writeFileSync(`${stem}.srt`, side.srt);
      fs.writeFileSync(`${stem}.chapters.txt`, side.list);
      fs.writeFileSync(`${stem}.ffmeta`, side.ffmeta);
      console.log(`wrote ${stem}.srt, .chapters.txt and .ffmeta (${range.cues.length} steps, ${side.chapters.length} chapters)`);
    };
    const common = { fps, speed, quality: o.quality };

    if (!dir) {
      // one run, one file
      const side = sidecars(range.cues, { at: (t) => intro + (t - range.t0) / speed, end: intro + (range.t1 - range.t0) / speed + hold, title });
      if (o.subtitles || o['sidecars-only']) writeSidecars(side);
      if (o['sidecars-only']) return;
      if (['.mp4', '.webm'].includes(ext)) { metaFile = path.join(os.tmpdir(), `xlerobot-${process.pid}.ffmeta`); fs.writeFileSync(metaFile, side.ffmeta); }
      console.log(`${range.steps} steps, ${((range.t1 - range.t0) / speed).toFixed(1)} s of video (${intro ? `${intro} s opening card, ` : ''}+${hold} s hold) at ${width * o.scale}x${height * o.scale} -> ${out}`);
      await renderRange(page, { ...common, t0: range.t0, t1: range.t1, intro, hold, out, meta: metaFile, label: '' });
    } else {
      // one file per chapter of the range, reused when nothing about it has changed, then joined
      const parts = [];
      for (const cue of range.cues) {
        const last = parts[parts.length - 1];
        if (last && last.title === cue.chapter) { last.t1 = cue.t0 + cue.d; last.cues.push(cue); } else parts.push({ title: cue.chapter, t0: cue.t0, t1: cue.t0 + cue.d, cues: [cue] });
      }
      const settings = JSON.stringify({ size: o.size, scale: o.scale, fps, speed, quality: o.quality, theme: o.theme, labels: o.labels, captions: o.captions });
      let start = 0;
      for (const [i, part] of parts.entries()) {
        part.intro = i === 0 ? intro : 0;
        part.hold = i === parts.length - 1 ? hold : 0;
        part.frames = Math.round(part.intro * fps) + Math.max(1, Math.round(((part.t1 - part.t0) / speed) * fps)) + Math.round(part.hold * fps);
        part.start = start;
        start += part.frames / fps;
        part.file = path.join(dir, `${build}-${String(i + 1).padStart(2, '0')}-${part.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mp4`);
        // what the chapter shows: if the steps, their text or the settings change, it is rendered again
        part.stamp = JSON.stringify({ settings, intro: part.intro, hold: part.hold, cues: part.cues, total: await page.evaluate(() => window.__xle.tl.total) });
      }
      const at = (t) => { const part = parts.find((x) => t < x.t1) || parts[parts.length - 1]; return part.start + part.intro + (Math.min(t, part.t1) - part.t0) / speed; };
      const side = sidecars(range.cues, { at, end: start, title });
      for (const [i, part] of parts.entries()) { side.chapters[i].start = part.start; side.chapters[i].end = part.start + part.frames / fps; }
      const clockStamp = (sec) => { const t = Math.floor(sec + 0.05); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
      side.list = parts.map((x) => `${clockStamp(x.start)} ${x.title}`).join('\n') + '\n';
      side.ffmeta = [';FFMETADATA1', `title=${title}`, ...parts.flatMap((x) => ['[CHAPTER]', 'TIMEBASE=1/1000', `START=${Math.round(x.start * 1000)}`, `END=${Math.round((x.start + x.frames / fps) * 1000)}`, `title=${x.title}`])].join('\n') + '\n';
      if (o.subtitles || o['sidecars-only']) writeSidecars(side);
      if (o['sidecars-only']) return;
      fs.mkdirSync(dir, { recursive: true });
      console.log(`${range.steps} steps in ${parts.length} chapters, ${start.toFixed(1)} s of video at ${width * o.scale}x${height * o.scale}, one file per chapter in ${dir}`);
      for (const [i, part] of parts.entries()) {
        const done = `${part.file}.json`;
        if (fs.existsSync(part.file) && fs.existsSync(done) && fs.readFileSync(done, 'utf8') === part.stamp) { console.log(`  ${i + 1}/${parts.length} ${part.title}: already rendered`); continue; }
        fs.rmSync(done, { force: true });
        await renderRange(page, { ...common, t0: part.t0, t1: part.t1, intro: part.intro, hold: part.hold, out: part.file, meta: null, label: `${i + 1}/${parts.length} ${part.title}: ` });
        fs.writeFileSync(done, part.stamp);
      }
      const list = path.join(dir, `${build}-join.txt`);
      fs.writeFileSync(list, parts.map((x) => `file '${x.file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
      metaFile = path.join(dir, `${build}-chapters.ffmeta`);
      fs.writeFileSync(metaFile, side.ffmeta);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', metaFile, '-map', '0:v', '-map_metadata', '1', '-map_chapters', '1', '-c', 'copy', '-movflags', '+faststart', out]);
      metaFile = null; // kept beside the chapter files
    }
    console.log(`wrote ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
  } finally {
    if (metaFile) fs.rmSync(metaFile, { force: true });
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(`\nrecord_video: ${message(e)}`); process.exit(1); });
