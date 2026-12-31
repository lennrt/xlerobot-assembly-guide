import test from 'node:test';
import assert from 'node:assert/strict';
import { getGuide, keys } from './guide.mjs';
import { diagnose } from './diagnose.mjs';

function ask(key, id, symptom) {
  const guide = getGuide(key);
  return diagnose(guide, guide.steps.find(s => s.id === id), symptom);
}

const ids = answer => answer.relatedSteps.map(s => s.id);

test('a mismatched clip stops the build, including on the fitted view', () => {
  const reply = ask('cart', 'c.wheelR', 'Can I drill the wheel mount holes to fit?');
  assert.equal(reply.topic, 'clamp');
  assert.match(reply.checks.join(' '), /35\.6 mm.*33\.6 mm.*stop.*Do not drill/);
  assert.ok(ids(reply).includes('c.fit'));
  assert.match(reply.warnings.join(' '), /module can twist/);
  const bench = ask('kit', 'o.intro', 'The clip holes do not line up');
  assert.match(bench.checks.join(' '), /separate.*cart build/);
  assert.ok(!ids(bench).includes('c.fit'));
});

test('electrical and motion faults take priority over mechanical matches', () => {
  const fault = ask('kit', 'w.hub', 'W9 got hot and stopped responding');
  assert.equal(fault.topic, 'fault');
  assert.match(fault.checks.join(' '), /Leave power off/);
  const rating = ask('cart', 'p.ids', 'Will my 7.4V motor work with a 12 volt supply?');
  assert.match(rating.checks.join(' '), /7\.4 V motor can be damaged by 12 V/);
});

test('missing responses suggest a safe check of the correct boards', () => {
  const reply = ask('kit-assembled', 'o.intro', 'My left wheel W9 is missing from the scan');
  assert.equal(reply.topic, 'bus');
  assert.match(reply.stop, /Disconnect USB and servo power/);
  assert.match(reply.checks.join(' '), /Both wheels use the right board.*one isolated motor.*Keep the original arm IDs/);
  assert.ok(reply.sources.some(link => link.includes('xlerobot_2wheels')));
});

test('camera checks distinguish the wrist hardware, head bracket and stream', () => {
  const fitted = ask('cart-assembled', 'a.mountR', 'A screw keeps spinning');
  assert.deepEqual(ids(fitted), ['a.releaseR', 'a.nutsR', 'a.mountR', 'a.camR', 'a.inspect']);
  assert.match(fitted.checks.join(' '), /power-off.*nut has slipped/);
  assert.ok(ids(ask('kit', 'o.intro', 'left wrist camera nuts missing')).includes('L.g.nuts'));
  assert.equal(ask('kit', 'h.cam', 'Depth camera is too wide').topic, 'head');
  assert.equal(ask('kit', 'h.cam', 'Camera goes black').topic, 'video');
});

test('side, cable and joint questions point at the right build and side', () => {
  assert.ok(ids(ask('kit', 'p.kit', 'Which side is left?')).includes('o.doneKit'));
  assert.deepEqual(ids(ask('kit', 'R.j1.motor', 'My shoulder binds')), ['R.done', 'R.chain', 'x.clear']);
  assert.deepEqual(ids(ask('kit-assembled', 'p.kit', 'Right arm is stiff')), ['a.check', 'x.clear']);
  assert.ok(ids(ask('cart', 'p.kit', 'Lead getting pinched')).includes('m.mesh'));
  assert.ok(ids(ask('cart', 'p.kit', 'W10 bearing tilted')).every(id => id.startsWith('w.right.')));
  assert.ok(ids(ask('cart', 't.armR', 'My arm foot is not flush')).includes('t.lockR'));
});

test('every selected step has a usable fallback with valid references and original warnings', () => {
  for (const key of keys) {
    const guide = getGuide(key);
    const all = new Set(guide.steps.map(s => s.id));
    for (const step of guide.steps) {
      const answer = diagnose(guide, step, 'I am stuck here');
      assert.ok(answer.question.endsWith('?'));
      assert.ok(answer.checks.length && answer.checks.every(Boolean));
      assert.deepEqual(answer.warnings, step.warnings);
      assert.ok(ids(answer).length && ids(answer).every(id => all.has(id)));
    }
  }
  const unknown = ask('kit', 't.neck', 'This looks different');
  assert.equal(unknown.topic, 'compare');
  assert.match(unknown.checks.join(' '), /CAD/);
});
