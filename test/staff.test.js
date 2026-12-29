// Owner staff list (/api/host/staff): owner-only access, the creator guard and role changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDB } from './d1.js';
import { staff } from '../apps/sektor/src/host/abbayouth/src/routes/staff.js';

const URL_ = 'https://abbayouthpluit.com/api/host/staff';
const owner = { email: 'owner@example.com', role: 'owner' };

function setup() {
  const env = { DB: makeDB() };
  const add = env.DB.raw.prepare('INSERT INTO roles (email, role, added_at, added_by) VALUES (?, ?, 1, ?)');
  add.run('boss@example.com', 'creator', 'seed');
  add.run('door@example.com', 'registration', 'seed');
  add.run(owner.email, 'admin', 'seed');
  env.DB.raw.prepare('INSERT INTO staff_seen (email, at) VALUES (?, ?)').run('door@example.com', 42);
  const call = (who, change, origin = 'https://abbayouthpluit.com') => staff(
    new Request(URL_, change ? { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(change) } : {}),
    env,
    async () => who,
  );
  const rolesOf = (email) => env.DB.raw.prepare('SELECT role FROM roles WHERE email = ? ORDER BY role').all(email).map((r) => r.role);
  return { call, rolesOf };
}

test('staff: only a Sektor owner gets in', async () => {
  const { call, rolesOf } = setup();
  assert.equal((await call(null)).status, 401);
  for (const role of ['editor', 'viewer']) {
    assert.equal((await call({ email: 'x@example.com', role })).status, 403);
    assert.equal((await call({ email: 'x@example.com', role }, { email: 'door@example.com', remove: true })).status, 403);
  }
  assert.deepEqual(rolesOf('door@example.com'), ['registration']);
  const res = await call(owner);
  assert.equal(res.status, 200);
  const door = (await res.json()).roles.find((r) => r.email === 'door@example.com');
  assert.deepEqual([door.added_at, door.added_by, door.last_seen], [1, 'seed', 42]);
});

test('staff: the last creator cannot be changed or removed', async () => {
  const { call, rolesOf } = setup();
  assert.equal((await call(owner, { email: 'boss@example.com', remove: true })).status, 409);
  assert.equal((await call(owner, { email: 'boss@example.com', role: 'registration' })).status, 409);
  assert.equal((await call(owner, { email: 'boss@example.com', role: 'creator', on: false })).status, 400);
  assert.deepEqual(rolesOf('boss@example.com'), ['creator']);
});

test('staff: role change and removal follow the studio rules', async () => {
  const { call, rolesOf } = setup();
  assert.equal((await call(owner, { email: 'Door@Example.com', role: 'admin' })).status, 200);
  assert.deepEqual(rolesOf('door@example.com'), ['admin']);
  assert.equal((await call(owner, { email: 'door@example.com', role: 'creator' })).status, 400);
  assert.equal((await call(owner, { email: 'door@example.com', role: 'king' })).status, 400);
  assert.equal((await call(owner, { email: 'nobody@example.com', role: 'admin' })).status, 404);
  assert.equal((await call(owner, { email: owner.email, remove: true })).status, 409);
  assert.equal((await call(owner, { email: 'door@example.com', remove: true }, 'https://evil.example')).status, 403);
  assert.equal((await call(owner, { email: 'door@example.com', remove: true })).status, 200);
  assert.deepEqual(rolesOf('door@example.com'), []);
});
