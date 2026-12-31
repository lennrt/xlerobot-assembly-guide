import assert from 'node:assert/strict';
import { request } from 'node:http';
import test from 'node:test';
import { startViewer } from './viewer.mjs';

async function fixture(t) {
  const state = { revision: 0, build: 'cart-assembled', step: 'c.fit', view: null, completed: [] };
  const viewer = await startViewer({
    sync(payload) {
      if (payload.step === 'invalid') throw new Error('Private error details');
      if (payload.step) {
        state.step = payload.step;
        state.revision++;
      }
      return { ...state, notes: 'Private build notes' };
    },
  });
  t.after(() => viewer.close());
  const url = new URL(viewer.url());
  const token = new URLSearchParams(url.hash.slice(1)).get('mcp');
  const headers = { origin: url.origin, authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const post = (body, overrides) => fetch(url.origin + '/mcp/sync', { method: 'POST', headers: { ...headers, ...overrides }, body });
  return { viewer, url, token, post, state };
}

test('link follows the build, while only a successful poll counts as connected', async t => {
  const { viewer, url, token, post, state } = await fixture(t);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.searchParams.get('arms'), 'assembled');
  assert.equal(url.searchParams.get('variant'), 'cart');
  assert.equal(url.searchParams.get('step'), state.step);
  assert.ok(token.length >= 32 && !url.search.includes(token));
  assert.equal(viewer.connected(), false);
  const poll = await post('{}');
  assert.equal(poll.headers.get('cache-control'), 'no-store');
  assert.equal(poll.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await poll.json(), state);
  assert.equal(viewer.connected(), true);
  const write = await post(JSON.stringify({ revision: 0, build: state.build, step: 'o.intro', view: null }));
  assert.deepEqual(await write.json(), { ...state, revision: 1, step: 'o.intro' });
  assert.equal(new URL(viewer.url()).searchParams.get('step'), 'o.intro');
  viewer.close();
  assert.equal(viewer.connected(), false);
});

test('the listener requires same-origin authenticated JSON and hides errors', async t => {
  const { viewer, post, url } = await fixture(t);
  for (const [code, body, headers] of [
    [403, '{}', { authorization: '' }],
    [403, '{}', { authorization: 'Bearer ' + '!'.repeat(43) }],
    [403, '{}', { origin: 'https://example.org' }],
    [403, '{}', { origin: 'null' }],
    [415, '{}', { 'content-type': 'text/plain' }],
    [413, ' '.repeat(8193)],
    [400, '{'], [400, 'null'], [400, '[]'], [400, '{"step":"invalid"}'],
  ]) {
    const response = await post(body, headers);
    assert.equal(response.status, code);
    assert.equal(await response.text(), '');
  }
  assert.equal((await fetch(url.origin + '/mcp/sync')).status, 405);
  assert.equal(viewer.connected(), false);
});

test('only guide assets are available, including video byte ranges', async t => {
  const { url, token } = await fixture(t);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.ok(!(await page.text()).includes(token));
  for (const path of ['/src/main.js', '/src/engine/workbench.js', '/assets/meshes.bin', '/docs/manual-cart.html', '/docs/steps/cart/c-fit.jpg']) {
    assert.equal((await fetch(url.origin + path, { method: 'HEAD' })).status, 200, path);
  }
  const video = await fetch(url.origin + '/docs/video/xlerobot-assembly-with-cart.mp4', { headers: { range: 'bytes=0-7' } });
  assert.equal(video.status, 206);
  assert.equal((await video.arrayBuffer()).byteLength, 8);
  // Use raw HTTP so neither a URL parser nor fetch normalizes these requests.
  function status(path, host = url.host) {
    return new Promise((resolve, reject) => {
      request(url.origin, { path, headers: { host } }, res => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject).end();
    });
  }
  assert.equal(await status('/', 'other.example'), 403);
  for (const path of ['/.git/config', '/.env', '/tools/mcp/viewer.mjs', '/build/session.json',
    '/assets/%2e%2e/index.html', '/src/../index.html', '/assets/private.json', '/src/notes.js']) {
    assert.equal(await status(path), 404, path);
  }
});
