// Event-day upgrade tests: /qr, /lost 301, /quick-register, shared Wi-Fi /api/lost RL,
// /admin role redirect, /scan manifest & theme opt-out, /api/scan/me, /api/scan/guests,
// and /api/scan/door check-in / duplicate / undo idempotency.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDB, makeCtx } from './d1.js';
import worker from '../apps/sektor/src/host/abbayouth/src/index.js';
import { wibDayStartMs } from '../apps/sektor/src/host/abbayouth/src/routes/scan.js';
import { purgeExpiredSoftRuns } from '../apps/sektor/src/host/abbayouth/src/lib/soft-run.js';
import { scheduled } from '../apps/sektor/src/host/abbayouth/src/cron.js';
import { DEFAULT_FORM } from '../apps/sektor/src/host/public/js/shared/form.js';
import { bust } from '../apps/sektor/src/host/abbayouth/src/lib/store.js';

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
        const data = readFileSync(join(process.cwd(), 'apps/sektor/src/host/public', rel), 'utf8');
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
    assert.ok(html.includes('<meta name="apple-mobile-web-app-capable" content="yes">'), 'includes iOS PWA capable meta');
    assert.ok(html.includes('<meta name="apple-mobile-web-app-title" content="AY Scanner">'), 'includes AY Scanner PWA title');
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
  const siteManifest = JSON.parse(readFileSync('apps/sektor/src/host/public/site.webmanifest', 'utf8'));
  const scanManifest = JSON.parse(readFileSync('apps/sektor/src/host/public/scan.webmanifest', 'utf8'));
  assert.equal(siteManifest.display, 'standalone');
  assert.equal(scanManifest.id, '/scan');
  assert.equal(scanManifest.display, 'standalone');
  assert.equal(scanManifest.start_url, '/scan');
  assert.equal(scanManifest.scope, '/scan');
  assert.ok(readFileSync('apps/sektor/wrangler.jsonc', 'utf8').includes('!/scan.webmanifest'));
  assert.ok(readFileSync('apps/sektor/wrangler.jsonc', 'utf8').includes('!/scan-sw.js'));
  assert.ok(readFileSync('apps/sektor/src/host/public/_headers', 'utf8').includes('/scan.webmanifest'));
  assert.ok(readFileSync('apps/sektor/src/host/public/_headers', 'utf8').includes('/scan-sw.js'));
  assert.ok(readFileSync('apps/sektor/src/host/public/_headers', 'utf8').includes('Service-Worker-Allowed: /scan'));
  assert.ok(readFileSync('apps/sektor/src/host/public/scan-sw.js', 'utf8').includes('skipWaiting'));
});

test('Soft-Run MCP tool, /b/<token> folder, scanning, cron auto-delete, and production batch protection', async () => {
  await withMockRewriter(async () => {
    const env = await makeEnv();
    env.MCP_API_KEY = 'test-mcp-secret-key';
    const ctx = makeCtx();

    // Seed a real production batch + guest to verify soft-run cleanup NEVER touches production data
    await env.DB.prepare(
      "INSERT INTO bulk_batches (id, label, shared_email, created_by, created_at) VALUES ('prod-batch-1', 'Real Group', 'leader@church.id', 'admin@church.id', 100)",
    ).run();
    await env.DB.prepare(
      "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, batch_id) VALUES ('prod-guest-1', '55555', 'Real Guest', 'real@church.id', '+628111112222', '{}', 1, 100, 'prod-batch-1')",
    ).run();

    async function callMcp(args) {
      const res = await worker.fetch(
        new Request('https://abbayouthpluit.com/api/mcp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer test-mcp-secret-key',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'soft_run_manage', arguments: args },
          }),
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      return {
        isError: !!body.result?.isError,
        data: JSON.parse(body.result.content[0].text),
      };
    }

    // 1. Create soft-run folder with 3 test passes (TTL 60 min)
    const created = await callMcp({ action: 'create', count: 3, ttl_minutes: 60, label: 'Rehearsal Night' });
    assert.equal(created.isError, false);
    assert.equal(created.data.ok, true);
    assert.equal(created.data.count, 3);
    assert.equal(created.data.passes.length, 3);
    assert.match(created.data.folder_url, /^https:\/\/abbayouthpluit\.com\/b\/sr-[A-Za-z0-9-]+\.[A-Za-z0-9_-]{22}$/);

    // 2. GET /b/<token> returns 200 with all 3 QR cards
    const folderRes = await worker.fetch(new Request(created.data.folder_url), env, ctx);
    assert.equal(folderRes.status, 200);
    const folderHtml = await folderRes.text();
    const pdMatch = folderHtml.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(pdMatch, 'batch portal page-data present');
    const pd = JSON.parse(pdMatch[1]);
    assert.equal(pd.members.length, 3);

    // 3. Scanning one soft-run pass via POST /api/scan/door succeeds
    const scanRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/door', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://abbayouthpluit.com',
          'X-Dev-Email': 'usher@church.id',
        },
        body: JSON.stringify({ text: created.data.passes[0].pass_url }),
      }),
      env,
      ctx,
    );
    assert.equal(scanRes.status, 200);
    const scanBody = await scanRes.json();
    assert.equal(scanBody.valid, true);
    assert.equal(scanBody.id, created.data.passes[0].id);

    // 4. List soft runs via MCP and Admin HTTP API shows live checked_in count = 1
    const listed = await callMcp({ action: 'list' });
    assert.equal(listed.data.runs.length, 1);
    assert.equal(listed.data.runs[0].total, 3);
    assert.equal(listed.data.runs[0].checked_in, 1);

    const apiListRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/admin/soft-run', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    );
    assert.equal(apiListRes.status, 200);
    const apiList = await apiListRes.json();
    assert.equal(apiList.runs.length, 1);

    // 5. Attempting to delete a normal production batch_id MUST be refused
    const refusedMcp = await callMcp({ action: 'delete', batch_id: 'prod-batch-1' });
    assert.equal(refusedMcp.isError, true);
    assert.match(refusedMcp.data.error, /refusing to delete production/i);

    const refusedApi = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/admin/soft-run/prod-batch-1', {
        method: 'DELETE',
        headers: { Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'admin@church.id' },
      }),
      env,
      ctx,
    );
    assert.equal(refusedApi.status, 404);

    // Production guest still exists untouched
    const prodStill = await env.DB.prepare("SELECT id FROM registrations WHERE id = 'prod-guest-1'").first();
    assert.ok(prodStill, 'production guest must remain intact');

    // 6. purgeExpiredSoftRuns with future timestamp removes all 3 test guests, folder & kv marker, leaving prod intact
    const futureMs = created.data.expires_at + 10_000;
    const purged = await purgeExpiredSoftRuns(env, futureMs);
    assert.equal(purged.purged_batches, 1);
    assert.equal(purged.deleted_registrations, 3);

    const remainingSoft = await env.DB.prepare('SELECT COUNT(*) AS n FROM registrations WHERE batch_id = ?')
      .bind(created.data.batch_id)
      .first();
    assert.equal(remainingSoft.n, 0);
    const batchGone = await env.DB.prepare('SELECT id FROM bulk_batches WHERE id = ?').bind(created.data.batch_id).first();
    assert.equal(batchGone, null);
    const kvGone = await env.DB.prepare('SELECT key FROM kv WHERE key = ?').bind('soft_run:' + created.data.batch_id).first();
    assert.equal(kvGone, null);

    const prodAfterPurge = await env.DB.prepare("SELECT id FROM registrations WHERE id = 'prod-guest-1'").first();
    assert.ok(prodAfterPurge, 'production guest must survive soft-run cron purge');

    // 7. Create another soft-run via HTTP API and verify cron scheduled() purges it when expired
    const apiCreateRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/api/admin/soft-run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://abbayouthpluit.com',
          'X-Dev-Email': 'admin@church.id',
        },
        body: JSON.stringify({ count: 2, ttl_minutes: 15, label: 'Cron Test' }),
      }),
      env,
      ctx,
    );
    assert.equal(apiCreateRes.status, 200);
    const apiCreated = await apiCreateRes.json();
    assert.equal(apiCreated.count, 2);

    // Force its expiry into the past and run cron scheduled()
    const kvKey = 'soft_run:' + apiCreated.batch_id;
    await env.DB.prepare('UPDATE kv SET value = ? WHERE key = ?')
      .bind(JSON.stringify({ batch_id: apiCreated.batch_id, label: 'Cron Test', expires_at: Date.now() - 1000, created_at: Date.now() - 60000, created_by: 'admin@church.id', count: 2 }), kvKey)
      .run();
    await scheduled({ cron: '*/5 * * * *' }, env);

    const cronPurged = await env.DB.prepare('SELECT COUNT(*) AS n FROM registrations WHERE batch_id = ?')
      .bind(apiCreated.batch_id)
      .first();
    assert.equal(cronPurged.n, 0);
    await ctx.done();
  });
});

test('GET /desk serves 200 for door/shop staff (injectTheme: false) and redirects unauthenticated users 302', async () => {
  await withMockRewriter(async () => {
    const env = await makeEnv();
    const ctx = makeCtx();

    // Unauthenticated (DEV_MODE off, no Access JWT) -> 302 redirect to staff login with return path /desk
    const unauthEnv = { ...env, DEV_MODE: '', DEV_AUTH_EMAIL: '' };
    const unauthRes = await worker.fetch(new Request('https://abbayouthpluit.com/desk'), unauthEnv, ctx);
    assert.equal(unauthRes.status, 302);
    assert.ok(unauthRes.headers.get('Location').includes('next=%2Fdesk'));
    assert.equal(unauthRes.headers.get('Cache-Control'), 'no-store');

    // Door staff -> 200 with can_door: true, can_shop: false
    const doorRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/desk', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
      env,
      ctx,
    );
    assert.equal(doorRes.status, 200);
    const doorHtml = await doorRes.text();
    assert.equal(doorHtml.includes('--panel:#0B0012'), false, 'must not inject legacy D1 theme');
    const doorData = JSON.parse(doorHtml.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.equal(doorData.email, 'usher@church.id');
    assert.equal(doorData.can_door, true);
    assert.equal(doorData.can_shop, false);

    // Shop staff -> 200 with can_shop: true, can_door: false
    const shopRes = await worker.fetch(
      new Request('https://abbayouthpluit.com/desk', { headers: { 'X-Dev-Email': 'shop@church.id' } }),
      env,
      ctx,
    );
    assert.equal(shopRes.status, 200);
    const shopHtml = await shopRes.text();
    const shopData = JSON.parse(shopHtml.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.equal(shopData.can_shop, true);
    assert.equal(shopData.can_door, false);

    await ctx.done();
  });
});

test('GET /api/scan/activity returns joined walk-in, check-in, undo, and merch events filtered by role + accurate live counters', async () => {
  const env = await makeEnv();
  const ctx = makeCtx();
  const now = Date.now();

  // Seed drop/product/variant for merch event
  const dropId = (
    await env.DB.prepare(
      "INSERT INTO drops (slug, number, name, template, status, opens_at, created_at) VALUES ('act-drop', 'drop 01', 'act drop', 'lineup', 'published', ?, ?)",
    )
      .bind(now - 1000, now)
      .run()
  ).meta.last_row_id;
  const prodId = (
    await env.DB.prepare(
      "INSERT INTO products (drop_id, slug, name, subtitle, price, active, sort) VALUES (?, 'act-tee', 'act tee', '', 150000, 1, 1)",
    )
      .bind(dropId)
      .run()
  ).meta.last_row_id;
  const varId = (
    await env.DB.prepare(
      "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'L', 5, 0, 0, 0, 1, 1)",
    )
      .bind(prodId)
      .run()
  ).meta.last_row_id;

  // Skip non-core fields for fast walkin test
  const nonCoreIds = DEFAULT_FORM.questions.filter((q) => !q.core && !q.retired).map((q) => q.id);
  await worker.fetch(
    new Request('https://abbayouthpluit.com/api/admin/walkin/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'admin@church.id' },
      body: JSON.stringify({ skip_ids: nonCoreIds }),
    }),
    env,
    ctx,
  );

  // 1. Walk-in register (auto checked in)
  const wRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/admin/walkin/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: JSON.stringify({ answers: { name: 'Walkin One', whatsapp: '081234560001', email: 'w1@example.com' }, check_in_now: true }),
    }),
    env,
    ctx,
  );
  assert.equal(wRes.status, 200);
  const wJson = await wRes.json();

  // 2. Undo check-in, then re-check-in via /api/scan/door
  await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: JSON.stringify({ id: wJson.id, undo: true }),
    }),
    env,
    ctx,
  );
  await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: JSON.stringify({ id: wJson.id, method: 'card' }),
    }),
    env,
    ctx,
  );

  // 3. On-site POS merch sale
  const mRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/admin/preorder/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'shop@church.id' },
      body: JSON.stringify({
        buyer: { name: 'POS Buyer', quick_pos: true },
        items: [{ variant_id: varId, qty: 1 }],
        mode: 'onsite',
        method: 'cash',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(mRes.status, 200);
  const mJson = await mRes.json();

  // Admin sees all 4 actions with joined names/codes/order info + counters
  const adminAct = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    )
  ).json();
  const actions = adminAct.events.map((e) => e.action);
  assert.ok(actions.includes('walkin.register'));
  assert.ok(actions.includes('checkin.undo'));
  assert.ok(actions.includes('checkin.scan'));
  assert.ok(actions.includes('preorder.create'));
  const walkEv = adminAct.events.find((e) => e.action === 'walkin.register');
  assert.equal(walkEv.reg_name, 'Walkin One');
  assert.equal(walkEv.reg_code, wJson.code);
  const merchEv = adminAct.events.find((e) => e.action === 'preorder.create');
  assert.equal(merchEv.order_name, 'POS Buyer');
  assert.equal(merchEv.target, mJson.id);
  assert.equal(merchEv.order_subtotal, 150000);
  assert.equal(adminAct.today_walkins, 1);
  assert.deepEqual(adminAct.today_merch, { count: 1, revenue: 150000 });
  assert.deepEqual(adminAct.tally, { in: 1, total: 1 });

  // Door-only staff sees only door actions (no merch) + accurate my_today
  const doorAct = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.equal(doorAct.my_today, 1);
  assert.ok(doorAct.events.every((e) => ['walkin.register', 'checkin.scan', 'checkin.undo'].includes(e.action)));

  // Shop-only staff sees only merch actions (no door)
  const shopAct = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'shop@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.ok(shopAct.events.every((e) => ['preorder.create', 'order.collect', 'order.collect_undo'].includes(e.action)));

  // Unauthorized caller (no roles) gets 403
  const noRoleRes = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'nobody@church.id' } }),
    env,
    ctx,
  );
  assert.equal(noRoleRes.status, 403);

  // /api/scan/guests is enriched with registered_at and today_walkins
  const gRes = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/guests', { headers: { 'X-Dev-Email': 'usher@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.equal(gRes.today_walkins, 1);
  assert.equal(typeof gRes.guests[0].registered_at, 'number');

  await ctx.done();
});

test('POST /api/scan/activity/clear enforces admin-only access (403 for door-only) and hides older events via kv watermark without deleting audit rows', async () => {
  const env = await makeEnv();
  const ctx = makeCtx();
  const now = Date.now();

  // Seed one guest and check them in so there is an audit event
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES ('cl-g1', '44444', 'Clear Test Guest', 'clear@example.com', '+628111119999', '{}', 1, ?)",
  )
    .bind(now - 5000)
    .run();

  await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: JSON.stringify({ id: 'cl-g1', method: 'card' }),
    }),
    env,
    ctx,
  );

  // Backdate the audit row slightly so cleared_at > a.at deterministically
  await env.DB.prepare("UPDATE audit SET at = ? WHERE target = 'cl-g1'").bind(now - 2000).run();

  // Verify event is visible before clear
  const beforeRes = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.equal(beforeRes.events.length, 1);

  // Registration-only door staff MUST receive 403
  const doorClear = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/activity/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: '{}',
    }),
    env,
    ctx,
  );
  assert.equal(doorClear.status, 403);

  // Admin succeeds and sets kv['set:activity_cleared_at'] watermark
  const adminClear = await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/activity/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'admin@church.id' },
      body: '{}',
    }),
    env,
    ctx,
  );
  assert.equal(adminClear.status, 200);
  const clearJson = await adminClear.json();
  assert.equal(clearJson.ok, true);
  assert.ok(typeof clearJson.cleared_at === 'number' && clearJson.cleared_at > 0);

  // Watermark persisted in kv, and raw audit rows were NOT deleted
  const kvRow = await env.DB.prepare("SELECT value FROM kv WHERE key = 'set:activity_cleared_at'").first();
  assert.ok(kvRow);
  const rawAudit = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE target = 'cl-g1'").first();
  assert.equal(rawAudit.n, 1, 'clear log must be non-destructive to D1 audit rows');

  // Activity endpoint now returns 0 events (older event filtered out)
  const afterRes = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.equal(afterRes.events.length, 0);
  assert.equal(afterRes.activity_cleared_at, clearJson.cleared_at);

  // New event AFTER clear appears cleanly
  await worker.fetch(
    new Request('https://abbayouthpluit.com/api/scan/door', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://abbayouthpluit.com', 'X-Dev-Email': 'usher@church.id' },
      body: JSON.stringify({ id: 'cl-g1', undo: true }),
    }),
    env,
    ctx,
  );
  const afterNew = await (
    await worker.fetch(
      new Request('https://abbayouthpluit.com/api/scan/activity', { headers: { 'X-Dev-Email': 'admin@church.id' } }),
      env,
      ctx,
    )
  ).json();
  assert.equal(afterNew.events.length, 1);
  assert.equal(afterNew.events[0].action, 'checkin.undo');

  // /api/scan/me exposes can_clear_log accurately per role
  const meUsher = await (
    await worker.fetch(new Request('https://abbayouthpluit.com/api/scan/me', { headers: { 'X-Dev-Email': 'usher@church.id' } }), env, ctx)
  ).json();
  const meAdmin = await (
    await worker.fetch(new Request('https://abbayouthpluit.com/api/scan/me', { headers: { 'X-Dev-Email': 'admin@church.id' } }), env, ctx)
  ).json();
  assert.equal(meUsher.can_clear_log, false);
  assert.equal(meAdmin.can_clear_log, true);

  await ctx.done();
});
