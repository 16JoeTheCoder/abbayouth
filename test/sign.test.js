import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken, tokenFrom, safeEqual, signUrl, verifyUrl, randomCode } from '../apps/sektor/src/host/abbayouth/src/lib/sign.js';

const S = 'x'.repeat(48);

test('signed pass token verifies and round-trips through a URL', async () => {
  const t = await signToken(S, 'p', 'abc123defg');
  assert.equal(await verifyToken(S, 'p', t), 'abc123defg');
  assert.equal(tokenFrom(`https://abbayouthpluit.com/p/${t}`, 'p'), t);
  assert.equal(tokenFrom(`https://abbayouthpluit.com/p/${t}?x=1`, 'p'), t);
  assert.equal(tokenFrom(t, 'p'), t);
});

test('forged, tampered or cross-kind tokens fail', async () => {
  const t = await signToken(S, 'p', 'abc123defg');
  const [id, sig] = t.split('.');
  assert.equal(await verifyToken(S, 'p', `abc123defh.${sig}`), null);
  assert.equal(await verifyToken(S, 'p', `${id}.${sig.slice(0, -1)}${sig.at(-1) === 'A' ? 'B' : 'A'}`), null);
  assert.equal(await verifyToken(S, 'o', t), null, 'pass token must not work as an order ticket');
  assert.equal(await verifyToken('y'.repeat(48), 'p', t), null);
  assert.equal(await verifyToken(S, 'p', 'garbage'), null);
  assert.equal(await verifyToken(S, 'p', ''), null);
});

test('short secrets are refused', async () => {
  await assert.rejects(() => signToken('short', 'p', 'abcd'));
});

test('constant-time compare', () => {
  assert.ok(safeEqual('abc', 'abc'));
  assert.ok(!safeEqual('abc', 'abd'));
  assert.ok(!safeEqual('abc', 'abcd'));
});

test('signed URLs expire', async () => {
  const now = 1_800_000_000_000;
  const u = await signUrl(S, '/files/proof/XYZ-AAAAA', 60_000, now);
  const q = new URL(u, 'https://x').searchParams;
  assert.ok(await verifyUrl(S, '/files/proof/XYZ-AAAAA', q.get('exp'), q.get('sig'), now + 1000));
  assert.ok(!(await verifyUrl(S, '/files/proof/XYZ-AAAAA', q.get('exp'), q.get('sig'), now + 61_000)));
  assert.ok(!(await verifyUrl(S, '/files/proof/XYZ-BBBBB', q.get('exp'), q.get('sig'), now)));
});

test('manual codes are 5 digits', () => {
  for (let i = 0; i < 500; i++) assert.match(randomCode(), /^\d{5}$/);
});
