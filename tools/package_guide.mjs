#!/usr/bin/env node
// Package the static guide and manuals for readers without a web server.
// npm install --prefix build/offline --ignore-scripts --no-save esbuild@0.28.2 fflate@0.8.2 marked@16.4.2
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildSync } from '../build/offline/node_modules/esbuild/lib/main.js';
import { zipSync } from '../build/offline/node_modules/fflate/esm/index.mjs';
import { marked } from '../build/offline/node_modules/marked/lib/marked.esm.js';
import { FILMS, FILM_FPS } from '../tutorial/media.js';

const arg = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
const tracks = arg('--tracks', 'docs/video');
const destination = arg('--out', 'build/portable');
const repo = arg('--repo', 'agent-lennrt/xlerobot-assembly-guide');
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Invalid repository name');
const github = 'https://github.com/' + repo;
const source = github + '/blob/main/';
const text = (name) => fs.readFileSync(name, 'utf8');
const archive = Object.create(null);
const add = (name, content) => {
  if (archive[name]) throw new Error('Duplicate file ' + name);
  archive[name] = typeof content === 'string' ? Buffer.from(content) : content;
};

function bundle() {
  const { outputFiles } = buildSync({
    entryPoints: ['src/main.js'], write: false, bundle: true, minify: true, format: 'esm',
    target: 'es2022', charset: 'utf8', legalComments: 'inline',
  });
  if (outputFiles.length !== 1) throw new Error('Expected a standalone ES module');
  const js = outputFiles[0].text.replaceAll('docs/assumptions.md', 'docs/assumptions.html');
  if (/<\/script/i.test(js)) throw new Error('Unescaped script tag');
  return js;
}

function embedded(id, data) {
  return `<script type="application/json" id="${id}">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
}

function guide() {
  const assets = {};
  for (const name of ['cad.json', 'meshes.json', 'motion.json', 'meshes.bin', 'motion.bin']) {
    assets[name] = name.endsWith('.json') ? JSON.parse(text('assets/' + name))
      : fs.readFileSync('assets/' + name).toString('base64');
  }
  const films = { base: `https://raw.githubusercontent.com/${repo}/main/docs/video/` };
  for (const { file, length } of Object.values(FILMS)) {
    const vtt = text(path.join(tracks, file + '.vtt'));
    const srt = text(path.join(tracks, file + '.srt'));
    const time = vtt.match(/--> \d\d:\d\d:\d\d\.\d{3}/g)?.at(-1)?.slice(4);
    if (!time || !vtt.startsWith('WEBVTT') || !srt.startsWith('1\n')) throw new Error('Bad subtitles for ' + file);
    const [h, m, s] = time.split(':').map(Number);
    if (Math.abs(length / FILM_FPS - (h*3600 + m*60 + s)) > 10) throw new Error('Check subtitle length for ' + file);
    const cover = file.replace('xlerobot-assembly-', 'poster-') + '.jpg';
    const jpeg = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(tracks, cover), '-vf', 'scale=800:450',
      '-q:v', '3', '-c:v', 'mjpeg', '-f', 'image2pipe', '-frames:v', '1', '-']);
    films[file] = { vtt, srt, poster: 'data:image/jpeg;base64,' + jpeg.toString('base64') };
    for (const ext of ['srt', 'vtt', 'chapters.txt']) {
      add(`docs/video/${file}.${ext}`, text(`${tracks}/${file}.${ext}`));
    }
  }
  const css = text('src/app.css').replace(/url\("\.\.\/vendor\/fonts\/([\w-]+\.woff2)"\)/g,
    (_, font) => 'url(data:font/woff2;base64,' + fs.readFileSync('vendor/fonts/' + font).toString('base64') + ')');
  const html = text('index.html')
    .replace(/<link rel="stylesheet" href="src\/app\.css"[^>]*>/, () => `<style>\n${css}\n</style>`)
    .replace('<!-- page:body -->', () => embedded('packed-guide', assets) + '\n' + embedded('packed-films', films))
    .replace(/<script type="module" src="src\/main\.js"[^>]*><\/script>/,
      () => `<script type="module" id="workbench-entry">${bundle()}</script>`);
  if (!html.includes('id="packed-guide"') || html.includes('src="src/main.js"')) throw new Error('Incomplete bundle');
  return html;
}

// Resolve every repeated image to one actual copy in the ZIP.
const canonical = new Map();
function manual(key, film) {
  const ids = new Map(Object.entries(film.steps).map(([id, [start]]) => [start, id]));
  const [variant, arms = 'loose'] = key.split('-');
  return text(`docs/manual-${key}.html`)
    .replaceAll('assumptions.md', 'assumptions.html')
    .replace(/href="video\/([\w-]+)\.mp4#t=([\d.]+)"/g, (_, name, time) => {
      const id = ids.get(Math.round(Number(time) * FILM_FPS));
      if (!id || name !== film.file) throw new Error(`Bad manual time ${name} ${time}`);
      const slug = id.replace(/[^A-Za-z0-9]+/g, '-');
      return `href="../index.html?arms=${arms}&amp;film=1#${variant}-${slug}"`;
    })
    .replace(/"(steps\/[\w-]+\/[\w-]+\.jpg|parts\/[\w-]+\.jpg)"/g, (_, name) => {
      const bytes = fs.readFileSync('docs/' + name);
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (!canonical.has(hash)) {
        canonical.set(hash, name);
        add('docs/' + name, bytes);
      }
      return '"' + canonical.get(hash) + '"';
    });
}

function assumptions() {
  const html = marked.parse(text('docs/assumptions.md').replace('> [!WARNING]\n', ''))
    .replace(/href="\.\.\/([^"]+)"/g, (_, file) => file === 'NOTICE' ? 'href="../NOTICE"' : `href="${source}${file}"`);
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Assembly checks and assumptions · XLeRobot 0.4.0</title>
<style>
@font-face{font-family:Inter;src:url(../vendor/fonts/inter.woff2)}body{max-width:58rem;margin:auto;padding:4vw;font:1rem/1.62 Inter,system-ui,sans-serif;color:#162839}
h1,h2{line-height:1.25} h2{margin-top:1.75em} a{color:#085d8a} blockquote{margin:2em 0;padding:.25em 1.5em;background:#fff2d7;border-left:4px solid #ea762d}
th,td{vertical-align:top;text-align:left;border-bottom:1px solid #d7e2e8;padding:.7em}td:first-child{font-weight:650}li+li{margin-top:.6em}
@media print{body{padding:0;font-size:10pt}tr,blockquote,li{break-inside:avoid}h2{break-after:avoid}}
@media (max-width:570px){th,thead{display:none}tr,td{display:block}td:first-child{border:none;padding-bottom:0}}
</style><body><a href="../index.html">← XLeRobot 0.4.0 assembly guide</a>${html}</body></html>\n`;
}

add('index.html', guide());
add('docs/assumptions.html', assumptions());
for (const [key, film] of Object.entries(FILMS)) add('docs/manual-' + key + '.html', manual(key, film));
for (const name of ['NOTICE', 'LICENSE']) add(name, fs.readFileSync(name));
for (const dir of ['licenses', 'vendor/fonts']) {
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.startsWith('.')) add(dir + '/' + file, fs.readFileSync(dir + '/' + file));
  }
}
add('Start here.txt', `XLeRobot 0.4.0 · Unofficial assembly guide
By Lennart Rudolph · @lennrt · Apache 2.0

Extract the whole folder and open index.html in a recent browser with WebGL 2.
The 3D guide, print manuals and subtitles work offline. Select your platform
and arm type before you begin. Read docs/assumptions.html before fitting parts.

Use Watch film to choose online playback or open the matching downloaded MP4.
The films are separate downloads. The selected file stays on your device.
Open Chapters to read or print the illustrated manual for your configuration.
If your browser blocks local HTML, serve the extracted folder with
python3 -m http.server --bind 127.0.0.1 and open http://127.0.0.1:8000/

Full films and source files
${github}
`);
fs.mkdirSync(destination, { recursive: true });
const entries = {};
for (const name of Object.keys(archive).sort()) {
  entries['XLeRobot/' + name] = [archive[name], { level: name.endsWith('.jpg') ? 0 : 7 }];
  if (process.argv.includes('--extract')) {
    const dest = path.join(destination, 'XLeRobot', name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, archive[name]);
  }
}
const zipped = zipSync(entries, { mtime: new Date(2026, 0, 1) });
if (zipped.length >= 100 * 2**20) throw new Error('Archive exceeds the GitHub file limit');
const target = path.join(destination, 'XLeRobot-guide.zip');
fs.writeFileSync(target, zipped);
console.log(target, (zipped.length / 2**20).toFixed(1), 'MiB,', canonical.size, 'illustrations');
