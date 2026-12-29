import test from 'node:test';
import assert from 'node:assert/strict';
import { safeNext } from '../apps/sektor/src/host/login-next.ts';

const origin = 'https://abbayouthpluit.com';

test('login next: paths on this site are kept', () => {
  assert.equal(safeNext('/admin/pages?x=1#y', origin), '/admin/pages?x=1#y');
  assert.equal(safeNext('/desk', origin), '/desk');
});

test('login next: anything else falls back to /admin', () => {
  for (const bad of [null, '', 'admin', 'https://evil.example/', '//evil.example', '/\\evil.example', '/\t/evil.example', '/..//evil.example', 'javascript:alert(1)', '/admin/login', '/admin/login/?next=/x']) {
    assert.equal(safeNext(bad, origin), '/admin', String(bad));
  }
});
