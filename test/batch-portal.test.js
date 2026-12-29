import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDB, makeCtx, userWith } from './d1.js';
import { handle as studioHandle } from '../apps/sektor/src/host/abbayouth/src/routes/studio.js';
import * as batch from '../apps/sektor/src/host/abbayouth/src/routes/batch.js';
import { b64url } from '../apps/sektor/src/host/abbayouth/src/lib/sign.js';

const SECRET = 'test-pass-secret-must-be-at-least-32-bytes-long';
const TOKEN_RE = /^[A-Za-z0-9-]{4,40}\.[A-Za-z0-9_-]{22}$/;
const TEAM = 'abbayouth-test.cloudflareaccess.com';
const AUD = 'aud-test-123456';

async function makeAccessFixture() {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  pubJwk.kid = 'k-test-1';
  const signJwt = async (email) => {
    const hdr = b64url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'k-test-1', typ: 'JWT' })));
    const now = Math.floor(Date.now() / 1000);
    const pay = b64url(new TextEncoder().encode(JSON.stringify({
      aud: [AUD],
      iss: `https://${TEAM}`,
      email,
      nbf: now - 10,
      exp: now + 3600,
    })));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${hdr}.${pay}`));
    return `${hdr}.${pay}.${b64url(new Uint8Array(sig))}`;
  };
  return { jwks: { keys: [pubJwk] }, signJwt };
}

test('batch portal: bulkAdd mints valid TOKEN portalUrl, hides PII publicly, blocks unauth/non-bulk, allows CF_Authorization cookie admin CRUD & revoke', async () => {
  const { jwks, signJwt } = await makeAccessFixture();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === `https://${TEAM}/cdn-cgi/access/certs`) {
      return new Response(JSON.stringify(jwks), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return origFetch(url, init);
  };

  try {
    const db = makeDB();
    await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('admin@church.id', 'admin', 1, 'seed')").run();
    await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('shop@church.id', 'shop_manager', 1, 'seed')").run();
    const formDef = {
      questions: [
        { id: 'name', type: 'text', core: 'name', label: 'Full name', required: true },
        { id: 'email', type: 'email', core: 'email', label: 'Email', required: true },
        { id: 'whatsapp', type: 'phone', core: 'whatsapp', label: 'WhatsApp', required: true },
        { id: 'community', type: 'yesno', label: 'Are you part of AbbaYouth XYZ community?', required: true },
      ],
    };
    await db.prepare("INSERT INTO form_versions (form, status, definition, created_at, published_at) VALUES ('register', 'published', ?, 1, 1)").bind(JSON.stringify(formDef)).run();

    const env = {
      DB: db,
      PASS_SECRET: SECRET,
      SITE_URL: 'https://abbayouthpluit.com',
      ACCESS_TEAM_DOMAIN: TEAM,
      ACCESS_AUD: AUD,
    };
    const ctx = makeCtx();

    // 1. Bulk Add creates batch & returns valid portalUrl
    const bulkReq = new Request('https://abbayouthpluit.com/api/studio/attendees/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'Pluit Cell Group',
        sharedEmail: 'secret-leader@church.id',
        attendees: [
          { name: 'Zara Tan', community: 'yes' },
          { name: 'Aaron Lim', community: 'no' },
        ],
      }),
    });
    const bulkRes = await studioHandle(bulkReq, env, ctx, userWith('admin@church.id', 'admin'), 'attendees/bulk');
    assert.equal(bulkRes.status, 200);
    const bulkBody = await bulkRes.json();
    assert.equal(bulkBody.ok, true);
    assert.equal(bulkBody.count, 2);
    assert.ok(bulkBody.batchId && !bulkBody.batchId.includes('_'), 'batchId must not contain underscores');
    assert.ok(bulkBody.portalUrl.startsWith('https://abbayouthpluit.com/b/'));
    const token = bulkBody.portalUrl.split('/b/')[1];
    assert.match(token, TOKEN_RE);

    // Batches list endpoint returns the created batch
    const batchesRes = await studioHandle(new Request('https://abbayouthpluit.com/api/studio/attendees/batches'), env, ctx, userWith('admin@church.id', 'admin'), 'attendees/batches');
    const batchesBody = await batchesRes.json();
    assert.equal(batchesBody.batches.length, 1);
    assert.equal(batchesBody.batches[0].label, 'Pluit Cell Group');
    assert.equal(batchesBody.batches[0].portalUrl, bulkBody.portalUrl);

    // 2. Public GET /api/batch/<token>: alphabetical, zero PII (no shared_email/email/whatsapp)
    const pubRes = await batch.getBatch(new Request(`https://abbayouthpluit.com/api/batch/${token}`), env, token);
    assert.equal(pubRes.status, 200);
    const pubText = await pubRes.text();
    assert.equal(pubText.includes('secret-leader@church.id'), false, 'must never leak shared_email');
    assert.equal(pubText.includes('whatsapp'), false, 'must never leak whatsapp');
    const pub = JSON.parse(pubText);
    assert.equal(pub.admin, null);
    assert.equal(pub.batch.label, 'Pluit Cell Group');
    assert.deepEqual(pub.members.map((m) => m.name), ['Aaron Lim', 'Zara Tan']);
    assert.match(pub.members[0].code, /^\d{5}$/);
    assert.ok(pub.members[0].qr.startsWith('/qr/p/'));

    // 3. Unauthenticated mutations -> 401
    await assert.rejects(
      batch.addMember(new Request(`https://abbayouthpluit.com/api/batch/${token}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Intruder' }) }), env, token),
      (err) => err.status === 401,
    );
    await assert.rejects(
      batch.toggleRevoke(new Request(`https://abbayouthpluit.com/api/batch/${token}/revoke`, { method: 'POST' }), env, token),
      (err) => err.status === 401,
    );

    // Non-bulk staff via CF_Authorization cookie -> 403
    const shopJwt = await signJwt('shop@church.id');
    await assert.rejects(
      batch.addMember(new Request(`https://abbayouthpluit.com/api/batch/${token}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `other=1; CF_Authorization=${encodeURIComponent(shopJwt)}` },
        body: JSON.stringify({ name: 'Shop Add' }),
      }), env, token),
      (err) => err.status === 403,
    );

    // 4. Authenticated admin via CF_Authorization cookie unlocks admin mode + full CRUD + revoke
    const adminJwt = await signJwt('admin@church.id');
    const cookieHdr = { Cookie: `CF_Authorization=${encodeURIComponent(adminJwt)}` };

    const admGet = await (await batch.getBatch(new Request(`https://abbayouthpluit.com/api/batch/${token}`, { headers: cookieHdr }), env, token)).json();
    assert.deepEqual(admGet.admin, { email: 'admin@church.id', canEdit: true });

    // Add member
    const addRes = await batch.addMember(new Request(`https://abbayouthpluit.com/api/batch/${token}/members`, {
      method: 'POST',
      headers: { ...cookieHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bella Wijaya', community: 'yes' }),
    }), env, token);
    assert.equal(addRes.status, 201);
    const added = (await addRes.json()).member;
    assert.equal(added.name, 'Bella Wijaya');

    // Rename & update community
    const updRes = await batch.updateMember(new Request(`https://abbayouthpluit.com/api/batch/${token}/members/${added.id}`, {
      method: 'PUT',
      headers: { ...cookieHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bella Santoso', community: 'no' }),
    }), env, token, added.id);
    assert.equal(updRes.status, 200);
    assert.equal((await updRes.json()).member.name, 'Bella Santoso');

    // Delete member
    const delRes = await batch.deleteMember(new Request(`https://abbayouthpluit.com/api/batch/${token}/members/${added.id}`, {
      method: 'DELETE',
      headers: cookieHdr,
    }), env, token, added.id);
    assert.equal(delRes.status, 200);

    // Revoke batch -> public gets 410, admin still gets 200 with revoked=true
    const revRes = await batch.toggleRevoke(new Request(`https://abbayouthpluit.com/api/batch/${token}/revoke`, {
      method: 'POST',
      headers: { ...cookieHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoked: true }),
    }), env, token);
    assert.equal((await revRes.json()).revoked, true);

    const pubRevoked = await batch.getBatch(new Request(`https://abbayouthpluit.com/api/batch/${token}`), env, token);
    assert.equal(pubRevoked.status, 410);

    const admRevoked = await batch.getBatch(new Request(`https://abbayouthpluit.com/api/batch/${token}`, { headers: cookieHdr }), env, token);
    assert.equal(admRevoked.status, 200);
    assert.equal((await admRevoked.json()).revoked, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});
