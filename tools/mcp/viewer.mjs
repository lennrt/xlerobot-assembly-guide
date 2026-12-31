import { randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { ROOT, serveFile } from '../lib/browser.cjs';

// The test server exposes the checkout. This listener shares only guide files.
// Match raw paths, excluding escapes, dot segments and platform separators.
const files = [
  /^\/(?:index\.html|LICENSE|NOTICE|src\/app\.css|docs\/assumptions\.md)$/,
  /^\/src\/(?:main|mcp|guides|player)\.js$/,
  /^\/src\/engine\/(?:assets|cables|contact|director|inspection|layout|materials|motion|rig|robot|timeline|viewer|workbench)\.js$/,
  /^\/src\/models\/(?:cart|dims|electronics|hardware|index|supports|tools|util)\.js$/,
  /^\/tutorial\/(?:kit|media|steps|summary)\.js$/,
  /^\/assets\/(?:cad\.json|(?:meshes|motion)\.(?:bin|json))$/,
  /^\/vendor\/fonts\/(?:inter|ibm-plex-mono|space-grotesk)\.woff2$/,
  /^\/vendor\/three\/(?:three\.module\.min|addons\/(?:controls\/OrbitControls|environments\/RoomEnvironment|geometries\/RoundedBoxGeometry|utils\/BufferGeometryUtils))\.js$/,
  /^\/docs\/manual-(?:cart|kit)(?:-assembled)?\.html$/,
  /^\/docs\/(?:steps\/(?:cart|kit)(?:-assembled)?|parts)\/[\w-]+\.jpg$/,
  /^\/docs\/video\/xlerobot-assembly-(?:with-cart|kit-only)(?:-assembled-arms)?\.(?:mp4|srt|vtt)$/,
];

export async function startViewer(session) {
  const token = randomBytes(32).toString('base64url');
  const bearer = Buffer.from('Bearer ' + token);
  let lastSeen = -Infinity;
  const server = createServer({ requestTimeout: 10_000 }, async (req, res) => {
    const { host, origin, authorization } = req.headers;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; connect-src 'self'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (host !== address || (origin !== undefined && origin !== base)) return res.writeHead(403).end();
    if (req.url === '/mcp/sync') {
      if (req.method !== 'POST') return res.writeHead(405).end();
      const auth = Buffer.from(authorization || '');
      if (origin !== base || auth.length !== bearer.length || !timingSafeEqual(auth, bearer)) return res.writeHead(403).end();
      if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();
      const size = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(size)) return res.writeHead(411).end();
      if (size > 8192) return res.writeHead(413).end();
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return res.writeHead(400).end();
        const { revision, build, step, view, completed } = session.sync(payload);
        lastSeen = Date.now();
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ revision, build, step, view, completed }));
      } catch {
        res.writeHead(400).end();
      }
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const path = req.url.split('?', 1)[0];
    const asset = path === '/' ? '/index.html' : path;
    if (!files.some(allowed => allowed.test(asset))) return res.writeHead(404).end();
    const file = join(ROOT, asset);
    if (await realpath(file).catch(() => null) !== file) return res.writeHead(404).end();
    serveFile(req, res, file);
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const address = '127.0.0.1:' + server.address().port;
  const base = 'http://' + address;
  server.unref();
  return {
    url() {
      const { build, step } = session.sync({});
      const [variant, arms = 'loose'] = build.split('-');
      const query = new URLSearchParams({ variant, arms, step, static: '1' });
      return `${base}/?${query}#mcp=${token}`;
    },
    connected: () => server.listening && Date.now() - lastSeen < 4000,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
