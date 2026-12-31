// Run separately with Playwright installed: node tools/mcp/test-viewer.mjs
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, launch, ready } from '../lib/browser.cjs';

const client = new Client({ name: 'guide-viewer-test', version: '1.0.0' });
async function call(name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  assert.ok(!response.isError, response.content[0]?.text);
  return response.structuredContent;
}

// Browser updates cross the loopback server before the stdio client sees them.
async function expectStep(build, id, view = null, status = 'open') {
  const deadline = Date.now() + 15000;
  const expected = { build, id, view, status };
  for (;;) {
    const current = await call('get_step');
    const actual = { build: current.build, id: current.step.id, view: current.view, status: current.step.status };
    if (Object.keys(expected).every(k => actual[k] === expected[k])) return;
    if (Date.now() > deadline) assert.deepEqual(actual, expected);
    await delay(100);
  }
}

const browser = await launch();
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(ROOT, 'tools/mcp/server.mjs')],
  }));
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const { url } = await call('connect_viewer');
  await page.goto(url);
  await ready(page);
  await page.waitForSelector('#mcp-status[data-state="connected"]');
  assert.ok(!page.url().includes('mcp='), 'the shared URL must lose its invitation token');

  const shoulder = { build: 'cart', step: 'L.j1.shoulder' };
  await call('navigate', { ...shoulder, view: 3 });
  await page.waitForURL(/#cart-L-j1-shoulder$/);
  await page.waitForSelector('#p-views [data-shot="2"][aria-pressed="true"]');
  assert.equal(await page.textContent('#detail-note'), 'Reverse side');
  await call('record_progress', { ...shoulder, status: 'done' });
  await page.waitForSelector('#step-done:checked');
  await page.uncheck('#step-done');
  await expectStep('cart', shoulder.step, 3);
  await page.click('#p-views [data-shot="1"]');
  await expectStep('cart', shoulder.step, 2);
  await page.check('#step-done');
  await expectStep('cart', shoulder.step, 2, 'done');
  await page.click('#btn-next');
  await expectStep('cart', 'L.j1.holder2');
  await page.click('#variant-kit');
  await expectStep('kit', 'L.j1.holder2');
  await page.click('#arms-toggle');
  await expectStep('kit-assembled', 'a.check');

  await call('navigate', shoulder);
  await page.waitForURL(/\?arms=loose#cart-L-j1-shoulder$/);
  await page.waitForSelector('#step-done:checked');
  await page.click('#mcp-disconnect');
  await page.waitForSelector('#mcp-status[data-state="disconnected"]');
  await page.uncheck('#step-done');
  await page.click('#btn-next');
  await page.waitForURL(/#cart-L-j1-holder2$/);
  await expectStep('cart', shoulder.step, null, 'done');
  await page.click('#mcp-disconnect'); // Reconnect to the server's copy.
  await page.waitForSelector('#mcp-status[data-state="connected"]');
  await page.waitForURL(/#cart-L-j1-shoulder$/);
  await page.waitForSelector('#step-done:checked');

  // Reopening the ordinary step link must neither reconnect nor import ticks.
  await page.reload();
  await ready(page);
  assert.ok(await page.isHidden('#mcp-status'));
  assert.ok(!await page.isChecked('#step-done'));
  assert.deepEqual(errors, []);
  console.log('Linked 3D viewer passed navigation, close-ups, progress, build changes and isolation.');
} finally {
  await Promise.all([client.close(), browser.close()]);
}
