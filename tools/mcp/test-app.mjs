// Run separately with Playwright installed: node tools/mcp/test-app.mjs
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { ROOT, launch } from '../lib/browser.cjs';

const client = new Client({ name: 'guide-app-test', version: '1.0.0' });
const browser = await launch();
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(ROOT, 'tools/mcp/server.mjs')],
  }));
  const { tools } = await client.listTools();
  const uri = tools.find(tool => tool.name === 'get_step')._meta.ui.resourceUri;
  assert.equal(uri, 'ui://xlerobot/step.html');
  const { contents: [resource] } = await client.readResource({ uri });
  assert.equal(resource.mimeType, RESOURCE_MIME_TYPE);

  const page = await browser.newPage({ viewport: { width: 960, height: 1350 }, deviceScaleFactor: 1 });
  const errors = [], calls = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.abort());
  await page.exposeBinding('callTool', async ({ frame }, params) => {
    assert.equal(frame, page.mainFrame());
    assert.ok(['navigate', 'record_progress', 'troubleshoot'].includes(params.name));
    const result = await client.callTool(params);
    assert.ok(!result.isError, result.content[0]?.text);
    const { step } = result.structuredContent;
    calls.push([params.name, step.id, step.status]);
    return result;
  });

  // The host owns the SDK bridge. Only its postMessage transport crosses the sandbox.
  await page.route('https://host.test/', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><iframe style="border:0" sandbox="allow-scripts" width="320" height="1300"></iframe>',
  }));
  await page.goto('https://host.test/');
  const host = buildSync({
    stdin: { contents: 'export { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge"', resolveDir: ROOT },
    bundle: true, write: false, format: 'iife', globalName: 'Host', minify: true, target: 'es2022',
  });
  await page.addScriptTag({ content: host.outputFiles[0].text });
  await page.evaluate(async html => {
    const frame = document.querySelector('iframe');
    const bridge = new Host.AppBridge(null, { name: 'Test host', version: '1.0.0' }, { serverTools: {} });
    bridge.oncalltool = params => window.callTool(params);
    bridge.oninitialized = () => {
      window.show = async ({ args, result }) => {
        await bridge.sendToolInput({ arguments: args });
        await bridge.sendToolResult(result);
      };
    };
    await bridge.connect(new Host.PostMessageTransport(frame.contentWindow, frame.contentWindow));
    frame.srcdoc = html;
  }, resource.text);
  await page.waitForFunction(() => !!window.show);
  async function show(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, result.content[0]?.text);
    await page.evaluate(data => window.show(data), { args, result });
    return result.structuredContent;
  }

  const app = page.frameLocator('iframe');
  async function capture(file) {
    if (!process.env.MCP_SHOTS) return;
    await page.mouse.move(950, 5);
    const frame = page.locator('iframe');
    await frame.evaluate(el => { el.style.width = '920px'; });
    await app.locator('main').evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await app.locator('main').screenshot({ path: join(process.env.MCP_SHOTS, file) });
    await frame.evaluate(el => { el.style.width = '320px'; });
  }
  const target = { build: 'cart', step: 'c.fit' };
  await show('get_step', target);
  const heading = app.getByRole('heading', { name: 'Compare the clamp holes' });
  await heading.waitFor();
  await app.getByText(/35\.6 mm/).first().waitFor();
  await app.getByText(/Stop if the patterns differ/).first().waitFor();
  const picture = app.locator('img#picture');
  await picture.waitFor();
  await picture.evaluate(img => img.decode());
  assert.match(await picture.getAttribute('src'), /^data:image\/jpeg;base64,/);
  await capture('mcp-step.png');
  const invite = await client.callTool({ name: 'connect_viewer', arguments: {} });
  const viewer = await browser.newPage({ reducedMotion: 'reduce' });
  await viewer.goto(invite.structuredContent.url);
  await viewer.waitForSelector('#mcp-status[data-state="connected"]');
  await app.locator('#zoom').click();
  await app.locator('#zoom[aria-pressed=true]').waitFor();
  await app.locator('#zoom').click();
  await app.locator('#next').click();
  await app.getByRole('heading', { name: 'Assemble the uprights' }).waitFor();
  await app.locator('#previous').click();
  await heading.waitFor();
  await app.locator('#done').click();
  await app.locator('#done[aria-pressed=true]').waitFor();
  await viewer.waitForURL(/#cart-c-fit$/);
  await viewer.waitForSelector('#step-done:checked');
  const { structuredContent: { progress } } = await client.callTool({ name: 'get_step', arguments: target });
  assert.deepEqual(calls, [
    ['navigate', 'c.frame', 'open'], ['navigate', 'c.fit', 'open'], ['record_progress', 'c.fit', 'done'],
  ]);
  assert.equal(progress.completed, 1);
  await app.locator('#done').click();
  await app.locator('#done[aria-pressed=false]').waitFor();
  await viewer.waitForSelector('#step-done:not(:checked)');
  await viewer.close();
  const { diagnosis } = await show('troubleshoot', { ...target, symptom: 'The clip holes do not line up' });
  assert.ok(diagnosis.relatedSteps.some(s => s.id === 'c.wheelL'));
  await app.getByText(diagnosis.question).first().waitFor();
  await app.getByText(/Do not drill, bend/).first().waitFor();
  assert.ok(await app.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth), 'overflow at 320px');
  await capture('mcp-troubleshoot.png');
  await app.getByRole('button', { name: /Clamp the left drive/ }).click();
  await app.getByRole('heading', { name: 'Clamp the left drive' }).waitFor();
  await app.getByText('Something doesn’t match?').click();
  await app.getByRole('textbox').fill('The clip holes are off by 2 mm');
  await app.getByRole('button', { name: 'Check symptom' }).click();
  await app.getByText(diagnosis.question).first().waitFor();
  assert.deepEqual(calls.slice(-2), [['navigate', 'c.wheelL', 'open'], ['troubleshoot', 'c.wheelL', 'open']]);
  assert.deepEqual(errors, []);
  console.log('Sandboxed MCP App passed image, warning, navigation, progress and troubleshooting checks at 320px.');
} finally {
  await Promise.all([client.close(), browser.close()]);
}
