// Shared by the tools that drive the page in a headless browser: a static server for the
// repository on a free loopback port, the Playwright launch, and waiting for the page.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.woff2': 'font/woff2', '.webp': 'image/webp' };

// Stream a file already selected and authorized by the caller.
function serveFile(req, res, file) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404).end('not found'); return; }
    const n = stat.size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const start = !range ? 0 : range[1] ? Number(range[1]) : Math.max(0, n - Number(range[2]));
    const end = range?.[1] && range[2] ? Math.min(n - 1, Number(range[2])) : n - 1;
    if (range && start > end) { res.writeHead(416, { 'content-range': 'bytes */' + n }).end(); return; }
    const headers = {
      'cache-control': 'no-store', 'accept-ranges': 'bytes', 'content-length': end - start + 1,
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    };
    if (range) headers['content-range'] = `bytes ${start}-${end}/${n}`;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || !n) { res.end(); return; }
    const input = fs.createReadStream(file, { start, end });
    res.on('close', () => input.destroy());
    input.on('error', () => res.destroy()).pipe(res);
  });
}

// Serves the repository (GET and HEAD) on 127.0.0.1; resolves to the server and its base URL.
function serve(root = ROOT) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    serveFile(req, res, file);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

function playwright() {
  try { return require('playwright'); } catch {
    throw new Error('Playwright is not installed. Run: npm install --no-save playwright && npx playwright install chromium');
  }
}

// software: force software rendering (no GPU); headed: show the window
function launch({ software = false, headed = false } = {}) {
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(software ? ['--use-gl=angle', '--use-angle=swiftshader'] : [])];
  const { chromium } = playwright();
  const system = '/usr/bin/chromium';
  const executablePath = process.env.CHROMIUM_PATH ||
    (!fs.existsSync(chromium.executablePath()) && fs.existsSync(system) ? system : undefined);
  return chromium.launch({ headless: !headed, args, executablePath });
}

const ready = (page, timeout = 180000) => page.waitForFunction('document.getElementById("app").dataset.ready === "1"', null, { timeout });

// the sentence of an error raised inside the page, without Playwright's wrapping and stack
const message = (e) => String(e.message).split('\n')[0].replace(/^page\.\w+: (Error: )?/, '');

module.exports = { ROOT, serve, serveFile, launch, ready, message };
