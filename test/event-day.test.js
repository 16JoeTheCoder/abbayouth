// Event-day upgrade tests: /qr, /lost 301, /quick-register, shared Wi-Fi /api/lost RL,
// /admin role redirect, /scan manifest & theme opt-out, /api/scan/me, /api/scan/guests,
// and /api/scan/door check-in / duplicate / undo idempotency.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDB, makeCtx } from './d1.js';
import worker from '../src/index.js';
import { wibDayStartMs } from '../src/routes/scan.js';
import { DEFAULT_FORM } from '../public/js/shared/form.js';
import { bust } from '../src/lib/store.js';

const SECRET = 'test-pass-secret-must-be-at-least-32-bytes-long';

// Minimal HTMLRewriter shim for Node unit tests (matches head append, icon/manifest strip, and script#page-data).
class MockHTMLRewriter {
  constructor() {
    this.handlers = [];
  }
  on(selector, handler) {
    this.handlers.push({ selector, handler });
    return this;
  }
  transform(response) {
    const handlers = this.handlers;
    const bodyPromise = response.text().then((html) => {
      let out = html;
      let headAppended = '';
      let headBeforeEnd = '';
      for (const { selector, handler } of handlers) {
        if (!handler.element) continue;
        if (selector.includes('link[rel="manifest"]')) {
          out = out.replace(/<link\b[^>]*rel=["'](?:icon|shortcut icon|apple-touch-icon|manifest)["'][^>]*>/gi, '');
          out = out.replace(/<meta\b[^>]*name=["']theme-color["'][^>]*>/gi, '');
        }
        if (selector === 'head') {
          handler.element({
            append(chunk) {
              headAppended += chunk;
            },
            onEndTag(cb) {
              cb({
                before(chunk) {
                  headBeforeEnd += chunk;
                },
              });
            },
          });
        }
        if (selector === 'script#page-data') {
          let inner = null;
          handler.element({
            setInnerContent(content) {
              inner = content;
            },
          });
          if (inner !== null) {
            out = out.replace(/(<script\b[^>]*id=["']page-data["'][^>]*>)[\s\S]*?(<\/script>)/i, `$1${inner}$2`);
          }
        }
      }
      if (headAppended || headBeforeEnd) {
        out = out.replace(/<\/head>/i, `${headAppended}${headBeforeEnd}</head>`);
      }
      return out;
    });
    return {
      get body() {
        return new ReadableStream({
          async start(controller) {
            const text = await bodyPromise;
            controller.enqueue(new TextEncoder().encode(text));
            controller.close();
          },
        });
      },
    };
  }
}

function makeLimiter(limit) {
  const counts = new Map();
  return {
    counts,
    async limit({ key }) {
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return { success: n <= limit };
    },
  };
}

function makeAssets() {
  return {
    async fetch(req) {
      const url = new URL(typeof req === 'string' ? req : req.url);
      const rel = url.pathname.replace(/^\/+/, '');
      try {
        const data = readFileSync(join(process.cwd(), 'public', rel), 'utf8');
        const ct = rel.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
        return new Response(data, { status: 200, headers: { 'Content-Type': ct } });
      } catch {
        return new Response('not found', { status: 404 });
      }
    },
  };
}

async function makeEnv({ regClose = Date.now() + 86400e3, rlPublicLimit = 60, rlStrictLimit = 6, rlScanLimit = 20 } = {}) {
  bust();
  const db = makeDB();
  await db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('set:reg_close', ?, 1)").bind(JSON.stringify(regClose)).run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('admin@church.id', 'admin', 1, 'seed')").run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('usher@church.id', 'registration', 1, 'seed')").run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('shop@church.id', 'shop_manager', 1, 'seed')").run();
  await db
    .prepare("INSERT INTO form_versions (form, status, definition, created_at, published_at) VALUES ('register', 'published', ?, 1, 1)")
    .bind(JSON.stringify(DEFAULT_FORM))
    .run();

  return {
    DB: db,
    ASSETS: makeAssets(),
    PASS_SECRET: SECRET,
    SITE_URL: 'https://abbayouthpluit.com',
    DEV_MODE: '1',
    DEV_AUTH_EMAIL: 'admin@church.id',
    TURNSTILE_SECRET: 'dev-skip',
    TURNSTILE_SITEKEY: 'test-sitekey',
    RL_PUBLIC: makeLimiter(rlPublicLimit),
    RL_STRICT: makeLimiter(rlStrictLimit),
    RL_SCAN: makeLimiter(rlScanLimit),
  };
}

async function withMockRewriter(fn) {
  const prev = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = MockHTMLRewriter;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = prev;
  }
}

test('GET /qr returns 200 without legacy theme injection and GET /lost 301s to /qr', async () => {
  await withMockRewriter(async () => {
    const env = await makeEnv();
    const ctx = makeCtx();

    const qrRes = await worker.fetch(new Request('https://abbayouthpluit.com/qr'), env, ctx);
    assert.equal(qrRes.status, 200);
    const html = await qrRes.text();
    assert.equal(html.includes('--panel:#0B0012'), false, 'must not inject legacy D1 theme --panel');
    assert.ok(html.includes('id="lostForm"'), 'includes lost-QR form');
    assert.ok(html.includes('href="/quick-register"'), 'includes /quick-register link');

    const lostRes = await worker.fetch(new Request('https://abbayouthpluit.com/lost?from=ig'), env, ctx);
    assert.equal(lostRes.status, 301);
    assert.equal(lostRes.headers.get('Location'), 'https://abbayouthpluit.com/qr?from=ig');
  });
});

test('GET /quick-register and POST /api/register with quick:true work even after reg_close', async () => {
  await withMockRewriter(async () => {
    const pastClose = Date.now() - 86400e3;
    const env = await makeEnv({ regClose: pastClose });
    const ctx = makeCtx();

    const pageRes = await worker.fetch(new Request('https://abbayouthpluit.com/quick-register'), env, ctx);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.equal(html.includes('--panel:#0B0012'), false, 'must not inject legacy D1 theme --panel');
    const dataMatch = html.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(dataMatch, 'page-data script present');
    const pageData = JSON.parse(dataMatch[1]);
    assert.equal(pageData.open, true);
    assert.equal(pageData.quick, true);
    assert.ok(Array.isArray(pageData.form?.questions) && pageData.form.questions.length > 0);

    const answers = {
      name: 'Grace Tan',
      birthday: '2006-05-10',
      email: 'grace@example.com',
      whatsapp: '+6281234567890',
      occupation: 'work',
      place: 'Bank',
      heard: 'friend',
    };

    // Normal registration is still blocked after reg_close
    const closedRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com' },
        body: JSON.stringify({ answers, consent: true, turnstile: 'ok' }),
      }),
      env,
      ctx,
    );
    assert.equal(closedRes.status, 403);

    // Quick registration bypasses reg_close and returns /p/<token>
    const quickRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com' },
        body: JSON.stringify({ answers, consent: true, turnstile: 'ok', quick: true }),
      }),
      env,
      ctx,
    );
    assert.equal(quickRes.status, 200);
    const body = await quickRes.json();
    assert.equal(body.ok, true);
    assert.match(body.pass, /^\/p\/[A-Za-z0-9-]+\.[A-Za-z0-9_-]{22}$/);
    await ctx.done();
  });
});

test('POST /api/lost allows 7+ distinct identifiers from shared venue IP while throttling same identifier', async () => {
  const env = await makeEnv({ rlPublicLimit: 60, rlStrictLimit: 6 });
  const ctx = makeCtx();
  const sharedIp = '203.0.113.44';

  // 10 distinct guests behind the same church Wi-Fi NAT IP must all succeed
  for (let i = 1; i <= 10; i++) {
    const res = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/lost', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://abbayouthpluit.com',
          'CF-Connecting-IP': sharedIp,
        },
        body: JSON.stringify({ identifier: `guest${i}@example.com`, turnstile: 'ok' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200, `distinct guest #${i} should not hit 429`);
  }

  // Repeated spam to the SAME identifier trips RL_STRICT (6/min) on the 7th attempt
  for (let i = 1; i <= 6; i++) {
    const res = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/lost', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://abbayouthpluit.com',
          'CF-Connecting-IP': sharedIp,
        },
        body: JSON.stringify({ identifier: 'target@example.com', turnstile: 'ok' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
  }
  const throttled = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/lost', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://abbayouthpluit.com',
        'CF-Connecting-IP': sharedIp,
      },
      body: JSON.stringify({ identifier: 'TARGET@example.com', turnstile: 'ok' }),
    }),
    env,
    ctx,
  );
  assert.equal(throttled.status, 429);
  await ctx.done();
});

test('GET /admin redirects registration-only staff to /scan and serves 200 to admin; GET /scan uses scan.webmanifest without theme injection', async () => {
  await withMockRewriter(async () => {
    const env = await makeEnv();
    const ctx = makeCtx();

    const redir = await worker.fetch(
      new Request('https://abbayouthpluit.com/admin', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
      env,
      ctx,
    );
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.get('Location'), 'https://abbayouthpluit.com/scan');
    assert.equal(redir.headers.get('Cache-Control'), 'no-store');

    const admRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/admin', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    );
    assert.equal(admRes.status, 200);

    const scanRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/scan', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
      env,
      ctx,
    );
    assert.equal(scanRes.status, 200);
    const html = await scanRes.text();
    assert.ok(html.includes('<link rel="manifest" href="/scan.webmanifest">'), 'uses /scan.webmanifest');
    assert.equal(html.includes('--panel:#0B0012'), false, 'must not inject legacy D1 theme --panel');
  });
});

test('Scanner APIs: /api/scan/me (WIB my_today), /api/scan/guests (sorted & gated), and /api/scan/door (card check-in, duplicate, undo idempotency)', async () => {
  const env = await makeEnv();
  const ctx = makeCtx();

  const wibStart = wibDayStartMs();
  // Verify WIB midnight math: 2026-12-19 00:00:00 WIB == 2026-12-18 17:00:00 UTC
  assert.equal(wibDayStartMs(Date.UTC(2026, 11, 18, 17, 5, 0)), Date.UTC(2026, 11, 18, 17, 0, 0));
  assert.equal(wibDayStartMs(Date.UTC(2026, 11, 18, 16, 59, 59)), Date.UTC(2026, 11, 17, 17, 0, 0));

  // Seed guests: one checked in yesterday WIB (should NOT count in my_today), two unchecked
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, checked_in_at, checked_in_by) VALUES ('g-prev', '10001', 'Zoe Yesterday', 'zoe@x.id', '+628111111111', '{}', 1, 1, ?, 'usher@church.id')",
  )
    .bind(wibStart - 60_000)
    .run();
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES ('g-b', '20002', 'bela Santoso', 'bela@x.id', '+628222222222', '{}', 1, 2)",
  ).run();
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES ('g-a', '30003', 'Aaron Lim', 'aaron@x.id', '+628333333333', '{}', 1, 3)",
  ).run();

  // Shop manager (no door capability) gets 403 on /api/scan/guests
  const forbidden = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/guests', { headers: { 'X-Dev-Email': 'shop@church.id' } }),
    env,
    ctx,
  );
  assert.equal(forbidden.status, 403);

  // /api/scan/me returns my_today = 0 (yesterday's scan excluded by WIB day boundary)
  const meRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/me', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
    env,
    ctx,
  );
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.my_today, 0);
  assert.deepEqual(meBody.tally, { in: 1, total: 3 });

  // /api/scan/guests returns NOCASE sorted minimal fields (no answers/whatsapp/email)
  const guestsRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/guests', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
    env,
    ctx,
  );
  assert.equal(guestsRes.status, 200);
  const guestsBody = await guestsRes.json();
  assert.deepEqual(
    guestsBody.guests.map((g) => g.name),
    ['Aaron Lim', 'bela Santoso', 'Zoe Yesterday'],
  );
  assert.equal('whatsapp' in guestsBody.guests[0], false);
  assert.equal('answers' in guestsBody.guests[0], false);
  assert.equal(guestsBody.my_today, 0);
  assert.equal(typeof guestsBody.server_time, 'number');

  // Card check-in: checks in guest, returns name/code/my_today, logs method: 'card'
  const cardRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://abbayouthpluit.com',
        'X-Dev-Email': 'usher@church.id',
      },
      body: JSON.stringify({ id: 'g-a', method: 'card' }),
    }),
    env,
    ctx,
  );
  assert.equal(cardRes.status, 200);
  const cardBody = await cardRes.json();
  assert.equal(cardBody.valid, true);
  assert.equal(cardBody.id, 'g-a');
  assert.equal(cardBody.name, 'Aaron Lim');
  assert.equal(cardBody.code, '30003');
  assert.equal(cardBody.my_today, 1);
  assert.deepEqual(cardBody.tally, { in: 2, total: 3 });
  assert.equal(cardBody.first_scanned, undefined);

  const scanAudits1 = await env.DB.prepare("SELECT action, detail FROM audit WHERE action = 'checkin.scan' AND target = 'g-a'").all();
  assert.equal(scanAudits1.results.length, 1);
  assert.deepEqual(JSON.parse(scanAudits1.results[0].detail), { method: 'card' });

  // Duplicate check-in returns first_scanned and writes NO duplicate audit row
  const dupRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://abbayouthpluit.com',
        'X-Dev-Email': 'usher@church.id',
      },
      body: JSON.stringify({ id: 'g-a', method: 'card' }),
    }),
    env,
    ctx,
  );
  assert.equal(dupRes.status, 200);
  const dupBody = await dupRes.json();
  assert.equal(dupBody.valid, true);
  assert.match(dupBody.first_scanned, /^\d{2}:\d{2}$/);
  assert.equal(dupBody.my_today, 1);

  const scanAudits2 = await env.DB.prepare("SELECT id FROM audit WHERE action = 'checkin.scan' AND target = 'g-a'").all();
  assert.equal(scanAudits2.results.length, 1, 'duplicate scan must not create second audit row');

  // Undo clears checked_in_at, decrements counts, logs checkin.undo
  const undo1 = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://abbayouthpluit.com',
        'X-Dev-Email': 'usher@church.id',
      },
      body: JSON.stringify({ id: 'g-a', undo: true }),
    }),
    env,
    ctx,
  );
  assert.equal(undo1.status, 200);
  const undo1Body = await undo1.json();
  assert.equal(undo1Body.ok, true);
  assert.equal(undo1Body.undone, true);
  assert.equal(undo1Body.my_today, 0);
  assert.deepEqual(undo1Body.tally, { in: 1, total: 3 });

  // Calling undo a second time is idempotent and writes NO second audit row
  const undo2 = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://abbayouthpluit.com',
        'X-Dev-Email': 'usher@church.id',
      },
      body: JSON.stringify({ id: 'g-a', undo: true }),
    }),
    env,
    ctx,
  );
  assert.equal(undo2.status, 200);
  const undo2Body = await undo2.json();
  assert.equal(undo2Body.ok, true);
  assert.equal(undo2Body.undone, false);
  assert.equal(undo2Body.my_today, 0);

  const undoAudits = await env.DB.prepare("SELECT id FROM audit WHERE action = 'checkin.undo' AND target = 'g-a'").all();
  assert.equal(undoAudits.results.length, 1, 'idempotent second undo must not create second audit row');

  // Manifests & static config checks
  const siteManifest = JSON.parse(readFileSync('public/site.webmanifest', 'utf8'));
  const scanManifest = JSON.parse(readFileSync('public/scan.webmanifest', 'utf8'));
  assert.equal(siteManifest.display, 'standalone');
  assert.equal(scanManifest.display, 'standalone');
  assert.equal(scanManifest.start_url, '/scan');
  assert.equal(scanManifest.scope, '/scan');
  assert.ok(readFileSync('wrangler.jsonc', 'utf8').includes('!/scan.webmanifest'));
  assert.ok(readFileSync('public/_headers', 'utf8').includes('/scan.webmanifest'));
});
