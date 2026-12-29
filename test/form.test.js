import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FORM, validateDefinition, checkAll, visible, labelFor, prune, normalizePhone } from '../apps/sektor/src/host/public/js/shared/form.js';

const F = DEFAULT_FORM;

test('default form is valid', () => assert.deepEqual(validateDefinition(F), []));

test('dynamic label follows the occupation answer', () => {
  const q = F.questions.find((x) => x.id === 'place');
  assert.equal(labelFor(q, { occupation: 'university' }), 'which university?');
  assert.equal(labelFor(q, {}), 'where?');
});

test('full valid submission', () => {
  const r = checkAll(F, { name: 'Alyssa', birthday: '2008-04-09', whatsapp: '0812 3456 7890', email: ' A@X.com ', occupation: 'work', place: 'Bank', heard: 'friend' });
  assert.deepEqual(r.errors, {});
  assert.equal(r.core.email, 'a@x.com');
  assert.equal(r.core.whatsapp, '+6281234567890');
});

test('missing required + bad values', () => {
  const r = checkAll(F, { name: 'A', whatsapp: '123', email: 'nope', birthday: '2008-02-30', heard: 'other' });
  for (const k of ['name', 'whatsapp', 'email', 'birthday', 'occupation', 'heard']) assert.ok(r.errors[k], k);
});

test('hidden questions are pruned; other text kept only with other', () => {
  const def = structuredClone(F);
  def.questions.splice(6, 0, { id: 'uni_year', type: 'text', label: 'which year?', when: [{ q: 'occupation', values: ['university'] }] });
  assert.ok(visible(def, { occupation: 'university' }).some((q) => q.id === 'uni_year'));
  assert.ok(!visible(def, { occupation: 'work' }).some((q) => q.id === 'uni_year'));
  assert.deepEqual(prune(def, { occupation: 'work', uni_year: '2', heard: 'friend', 'heard.other': 'x' }), { occupation: 'work', heard: 'friend' });
});

test('definition validation refuses forward/deleted refs, broken core fields', () => {
  const bad = structuredClone(F);
  bad.questions[0].when = [{ q: 'occupation', values: ['school'] }];
  assert.ok(validateDefinition(bad).some((e) => e.includes('core field')));
  const fwd = structuredClone(F);
  fwd.questions[1].when = [{ q: 'heard', values: ['friend'] }];
  assert.ok(validateDefinition(fwd).some((e) => e.includes('later, missing or removed')));
  const ret = structuredClone(F);
  ret.questions[4].retired = true;
  assert.ok(validateDefinition(ret).some((e) => e.includes('removed')), 'place takes its label from a retired question');
  const noEmail = structuredClone(F);
  noEmail.questions = noEmail.questions.filter((q) => q.id !== 'email');
  assert.ok(validateDefinition(noEmail).some((e) => e.includes('exactly one email')));
  const opt = structuredClone(F);
  opt.questions[2].required = false;
  assert.ok(validateDefinition(opt).some((e) => e.includes('must stay required')));
});

test('phone normalisation', () => {
  assert.equal(normalizePhone('+62 812-3456'), '+628123456');
  assert.equal(normalizePhone('0812 3456'), '+628123456');
  assert.equal(normalizePhone(''), '');
});
