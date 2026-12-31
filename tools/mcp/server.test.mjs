import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT } from '../lib/build.mjs';
import { createSession } from './session.mjs';

test('a stdio client can walk a build, inspect a JPEG, and report a blocker without a browser', async t => {
  const client = new Client({ name: 'bench-test', version: '1' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(ROOT, 'tools/mcp/server.mjs')], cwd: tmpdir(),
  }));
  t.after(() => client.close());
  async function call(name, args = {}) {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, r.content[0].text);
    assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent);
    return r.structuredContent;
  }

  const { tools } = await client.listTools();
  for (const name of ['get_step', 'navigate', 'record_progress', 'troubleshoot']) {
    assert.equal(tools.find(t => t.name === name)._meta.ui.resourceUri, 'ui://xlerobot/step.html');
  }
  const { resources } = await client.listResources();
  assert.equal(resources.find(r => r.uri === 'ui://xlerobot/step.html').mimeType, 'text/html;profile=mcp-app');
  const safety = await client.readResource({ uri: 'xlerobot://guide/assumptions' });
  assert.match(safety.contents[0].text, /Do not drill/);
  assert.equal((await call('build_status')).viewerConnected, false);
  assert.equal((await call('search_steps', { query: 'clamp holes' })).matches[0].id, 'c.fit');
  const { step } = await call('navigate', { build: 'cart', step: '8.01' });
  assert.equal(step.id, 'c.fit');
  const picture = await client.callTool({ name: 'get_step', arguments: { image: true } });
  assert.equal(picture.content[1].mimeType, 'image/jpeg');
  assert.deepEqual(Buffer.from(picture.content[1].data, 'base64'), readFileSync(join(ROOT, step.illustration)));
  const { diagnosis } = await call('troubleshoot', { symptom: 'The clamp is off by 2 mm' });
  assert.equal(diagnosis.topic, 'clamp');
  const blocked = await call('record_progress', { build: 'cart', step: 'c.fit', status: 'blocked', note: '2 mm offset' });
  assert.deepEqual(blocked.progress.blocked, ['c.fit']);
  const prompt = await client.getPrompt({ name: 'build_with_me', arguments: {} });
  assert.match(prompt.messages[0].content.text, /c\.fit/);
  assert.equal((await call('get_chapter')).steps[0].status, 'blocked');
  for (const args of [{ step: 'c.fit', build: 'kit' }, { step: '../index.html' }, { view: 17 },
    { step: 'o.done', move: 'next' }, { move: 'next', typo: 'oops' }]) {
    assert.equal((await client.callTool({ name: 'navigate', arguments: args })).isError, true);
  }
  assert.equal((await call('get_step')).step.note, '2 mm offset');
  assert.equal((await call('navigate', { move: 'next' })).step.id, 'c.frame');
  assert.equal((await call('navigate', { move: 'previous' })).step.id, 'c.fit');
  assert.equal((await call('navigate', { build: 'kit-assembled', move: 'unfinished' })).step.id, 'p.kit');
  assert.equal((await call('build_status')).total, 61);
  assert.equal((await call('get_step', { build: 'cart' })).step.status, 'blocked');
  assert.equal((await call('build_status')).activeBuild, 'kit-assembled');
});

test('the viewer cannot change notes or overwrite newer work with a stale snapshot', () => {
  const session = createSession();
  const position = { build: 'cart', step: 'p.kit', view: null };
  const stale = { ...position, revision: 0, checked: { 'p.kit': true } };
  session.record({ ...position, status: 'blocked', note: 'Missing tool' });
  assert.deepEqual(session.sync(stale).completed, []);
  assert.throws(() => session.sync({ ...stale, revision: 1, note: 'discard' }));
  assert.throws(() => session.sync({ ...stale, revision: 1, checked: { 'p.kit': true, 'o.intro': true } }));
  assert.deepEqual(session.progress().blocked, ['p.kit']);
  assert.deepEqual(session.sync({ ...stale, revision: 1 }).completed, ['p.kit']);
  assert.equal(session.lookup().step.note, 'Missing tool');
  assert.equal(session.sync({}).note, undefined);
  assert.equal(session.progress().completed, 1);
});

test('opt-in progress survives a restart and a changed or invalid file is never overwritten', t => {
  const dir = mkdtempSync(join(tmpdir(), 'xle-state-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'progress.json');
  const first = createSession(path);
  first.navigate({ build: 'kit', step: 'L.j1.shoulder', view: 3 });
  first.record({ build: 'cart', step: 'p.kit', status: 'done', note: 'Inventory checked' });
  const second = createSession(path);
  assert.deepEqual(second.lookup(), first.lookup());
  assert.equal(second.lookup('cart', 'p.kit').step.note, 'Inventory checked');
  assert.equal(second.progress().completed, 0);
  second.navigate({ move: 'next' });
  assert.throws(() => first.navigate({ move: 'previous' }), /changed/);
  writeFileSync(path, '{}');
  assert.throws(() => createSession(path));
  assert.equal(readFileSync(path, 'utf8'), '{}');
});
