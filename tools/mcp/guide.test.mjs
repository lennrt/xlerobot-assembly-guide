import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from '../lib/build.mjs';
import { getGuide, keys, searchSteps } from './guide.mjs';

const step = (key, id) => getGuide(key).steps.find(s => s.id === id);

test('all four builds match the published step order, numbers and pictures', () => {
  const counts = { cart: 119, kit: 107, 'cart-assembled': 73, 'kit-assembled': 61 };
  assert.deepEqual(keys, Object.keys(counts));
  assert.throws(() => getGuide('unknown'), /Unknown build/);
  for (const key of keys) {
    const guide = getGuide(key);
    const { chapters, steps } = guide;
    assert.equal(steps.filter(s => !s.overview).length, counts[key]);
    assert.deepEqual(JSON.parse(JSON.stringify(guide)), guide);
    const manual = readFileSync(join(ROOT, 'docs', `steps-${key}.md`), 'utf8');
    const headings = Array.from(manual.matchAll(/^### (\d+\.\d+ .+)$/gm), m => m[1]);
    assert.deepEqual(steps.map(s => `${s.number} ${s.title}`), headings);
    for (const s of steps) {
      assert.ok(existsSync(join(ROOT, s.illustration)), s.illustration);
      assert.ok(manual.includes(`![${s.number} ${s.title}](${s.illustration.slice(5)})`), s.id);
    }
    assert.deepEqual(chapters.flatMap(c => steps.slice(c.first, c.first + c.count).map(s => s.chapter)),
      chapters.flatMap(c => Array(c.count).fill(c.id)));
  }
});

test('cart-only checks preserve the warning and the limits of the evidence', () => {
  assert.equal(step('kit', 'c.fit'), undefined);
  const fit = step('cart-assembled', 'c.fit');
  assert.match(fit.warnings.join(' '), /Do not force or drill/);
  assert.equal(fit.source.key, 'cad');
  assert.equal(fit.source.check, true);
  assert.equal(fit.views.length, 1);
  assert.equal(step('cart', 'c.wheelL').source.key, 'photo');
});

test('step fixings, close-ups and chapter supplies describe the same arm', () => {
  const joint = step('cart', 'L.j1.shoulder');
  assert.equal(joint.hardware[0].count, 8);
  assert.equal(joint.hardware[0].name, 'M3 × 6');
  assert.equal(joint.views.find(v => v.note === 'Reverse side').number, 3);
  assert.equal(step('cart', 'o.layout').views.length, 0);
  const { gather } = getGuide('cart').chapters.find(c => c.id === joint.chapter);
  assert.ok(gather.tools.includes(joint.hardware[0].tool));
  assert.deepEqual(gather.motors, ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
  assert.equal(step('cart-assembled', joint.id), undefined);
});

test('inventory and motor setup reflect the platform and installed hardware', () => {
  const kit = step('kit-assembled', 'p.kit').table;
  assert.match(kit.inTheKit[0][1], /assembled/);
  assert.ok(!kit.youSupply.some(([name]) => name.includes('RÅSKOG')));
  const [left, right] = step('kit-assembled', 'p.ids').table.checklist;
  const loose = board => board.motors.filter(m => !m.installed).map(m => m.label);
  assert.deepEqual(loose(left), ['H7', 'H8']);
  assert.deepEqual(loose(right), ['W9', 'W10']);
  assert.deepEqual(step('kit', 'p.bus').table.boards[1].rows[1], ['9', 'left drive wheel']);
});

test('search resolves common bench questions, references, sizes and warnings', () => {
  const find = (q, limit) => searchSteps(getGuide('cart'), q, limit).map(s => s.id);
  assert.deepEqual(find('clamp holes', 1), ['c.fit']);
  assert.deepEqual(find('left shoulder', 1), ['L.j1.shoulder']);
  assert.deepEqual(find('motor ID', 1), ['p.ids']);
  assert.deepEqual(find('3.05'), ['L.j1.shoulder']);
  assert.deepEqual(find(' l.J1.SHOULDER '), ['L.j1.shoulder']);
  assert.ok(find('M3x6').includes('L.j1.shoulder'));
  assert.deepEqual(find('M3x6'), find('M3 × 6'));
  assert.deepEqual(find('7.4V'), ['p.rating']);
  assert.deepEqual(find('Raskog'), find('RÅSKOG'));
  assert.deepEqual(find(''), []);
  assert.deepEqual(find('unobtainium'), []);
});
