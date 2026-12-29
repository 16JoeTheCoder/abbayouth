// Two-Tier "Blind-Proof" Streamable HTTP Admin MCP (/api/mcp)
// JSON-RPC 2.0 compatible with MCP 2025-03-26 & 2024-11-05.
// Tier 1: 11 ergonomic, low-token tools with dry_run + fuzzy-match hints.
// Tier 2: studio_endpoints + studio_call universal escape hatch (explicitly blocking purge).
import { str, has } from '../lib/http.js';
import { safeEqual } from '../lib/sign.js';
import { config, putKv, audit, bust } from '../lib/store.js';
import { edgePurge } from '../lib/edge.js';
import { loadDrops, refreshSoldOut, slugify } from '../lib/shop.js';
import { CONTENT, SECTIONS, PAGES } from '../defaults.js';
import { TEXT_FILES, pageIndex } from '../lib/text.js';
import { available } from '../../../public/js/shared/stock.js';
import * as studio from './studio.js';
import { cleanValue, publishChanges, pageOf, search as v2Search, searchWords as v2SearchWords } from './studio-v2.js';
import { createSoftRun, listSoftRuns, deleteSoftRun, deleteAllSoftRuns } from '../lib/soft-run.js';

const SUPPORTED_VERSIONS = ['2025-03-26', '2024-11-05'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, X-MCP-Actor',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
  'Cache-Control': 'no-store',
};

function mcpJson(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extraHeaders },
  });
}

const MCP_SETTING_DEFAULTS = {
  mcp_enabled: true,
  mcp_read_only: false,
  mcp_allow_studio_call: true,
};

export async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input || '')));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getMcpSettings(env) {
  const out = { ...MCP_SETTING_DEFAULTS };
  try {
    const { results } = await env.DB.prepare(
      "SELECT key, value FROM kv WHERE key IN ('set:mcp_enabled', 'set:mcp_read_only', 'set:mcp_allow_studio_call')",
    ).all();
    for (const row of results || []) {
      const k = row.key.slice(4);
      if (k in out) {
        try {
          const parsed = JSON.parse(row.value);
          if (typeof parsed === 'boolean') out[k] = parsed;
        } catch {}
      }
    }
  } catch {}
  return out;
}

async function verifyAuth(req, env, ctx) {
  const auth = req.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (m) {
    const token = m[1].trim();
    if (!token) return null;
    try {
      const hash = await sha256Hex(token);
      const row = await env.DB.prepare('SELECT id, name, prefix, scope, revoked_at FROM mcp_keys WHERE key_hash = ? LIMIT 1').bind(hash).first();
      if (row) {
        if (row.revoked_at != null) return null;
        const now = Date.now();
        ctx.waitUntil(
          env.DB.prepare('UPDATE mcp_keys SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?').bind(now, row.id).run().catch(() => {}),
        );
        return { ok: true, keyId: row.id, keyName: row.name, scope: row.scope === 'read' ? 'read' : 'write', source: 'db' };
      }
    } catch {}
    if (env.MCP_API_KEY && safeEqual(token, env.MCP_API_KEY)) {
      return { ok: true, keyId: 'env', keyName: 'MCP_API_KEY', scope: 'write', source: 'env' };
    }
    return null;
  }
  // Local dev fallback only when MCP_API_KEY is unset and DEV_MODE === '1'
  if (!env.MCP_API_KEY && env.DEV_MODE === '1') {
    return { ok: true, keyId: 'dev', keyName: 'dev', scope: 'write', source: 'dev' };
  }
  return null;
}

function mcpPrincipal(req, authInfo) {
  const fallback = authInfo?.source === 'db' && authInfo?.keyName ? authInfo.keyName : 'agent';
  const raw = str(req.headers.get('X-MCP-Actor') || fallback, 60).replace(/[^a-zA-Z0-9._@-]/g, '') || 'agent';
  const email = 'mcp:' + raw;
  // Explicitly excludes 'creator' so destructive 'purge' capability is never granted.
  const roles = ['admin', 'shop_manager'];
  return { email, roles, has: (...want) => want.some((w) => roles.includes(w)) };
}

export function isWriteCall(name, args) {
  const a = args && typeof args === 'object' ? args : {};
  if (name === 'site_overview' || name === 'site_search' || name === 'shop_catalog' || name === 'studio_endpoints') return false;
  if (name === 'content_update') {
    const action = a.action || (Array.isArray(a.updates) && a.updates.length ? 'update' : 'list');
    return action !== 'list';
  }
  if (name === 'sections_update') return !!(a.hide || a.show || a.order);
  if (name === 'page_text_update') {
    const action = a.action || (Array.isArray(a.updates) && a.updates.length ? 'update' : 'list');
    return action !== 'list';
  }
  if (name === 'orders_manage') return a.action !== 'list';
  if (name === 'registrations_manage') return a.action !== 'list' && a.action !== 'batches';
  if (name === 'soft_run_manage') return a.action !== 'list';
  if (name === 'studio_call') return String(a.method || 'GET').toUpperCase() !== 'GET';
  if (name === 'shop_update_stock' || name === 'shop_update_product' || name === 'shop_update_drop' || name === 'shop_delete_product' || name === 'shop_rename_variant') return true;
  return false;
}

function summarizeCall(tname, targs, res, isErr) {
  const a = targs && typeof targs === 'object' ? targs : {};
  const parts = [];
  if (tname === 'studio_call') parts.push(`${String(a.method || 'GET').toUpperCase()} ${a.path || ''}`.trim());
  else if (tname === 'shop_update_stock') parts.push(`${a.variant_id != null ? `#${a.variant_id}` : `${a.product_slug || ''}:${a.size || ''}`} ${a.op || 'set'}${a.value != null ? `=${a.value}` : ''}`);
  else if (tname === 'shop_update_product') parts.push(`${a.product_slug || a.product_id || ''}`);
  else if (tname === 'shop_delete_product') parts.push(`${a.product_slug || a.product_id || ''}`);
  else if (tname === 'shop_rename_variant') parts.push(`${a.variant_id != null ? `#${a.variant_id}` : `${a.product_slug || ''}:${a.size || ''}`} -> ${str(a.label, 30)}`);
  else if (tname === 'shop_update_drop') parts.push(`${a.drop_slug || a.drop_id || ''}${a.state ? ` -> ${a.state}` : ''}`);
  else if (tname === 'content_update') parts.push(a.updates?.length ? `update ${a.updates.length} key(s)` : `list${a.group ? ` group=${a.group}` : ''}`);
  else if (tname === 'sections_update') parts.push(`${a.page || 'shop'}${a.hide?.length ? ` hide=[${a.hide.join(',')}]` : ''}${a.show?.length ? ` show=[${a.show.join(',')}]` : ''}`);
  else if (tname === 'page_text_update') parts.push(a.updates?.length ? `update ${a.updates.length} node(s)` : `list ${a.file || 'all'}`);
  else if (tname === 'orders_manage') parts.push(`${a.action || ''}${a.order_id ? ` ${a.order_id}` : ''}${a.status ? ` status=${a.status}` : ''}`);
  else if (tname === 'registrations_manage') parts.push(`${a.action || ''}${a.attendee_id ? ` ${a.attendee_id}` : ''}${a.attendees?.length ? ` (${a.attendees.length})` : ''}`);
  else if (tname === 'soft_run_manage') parts.push(`${a.action || ''}${a.batch_id ? ` ${a.batch_id}` : ''}${a.all ? ' all' : ''}${a.count != null ? ` (${a.count})` : ''}`);
  else if (tname === 'site_search') parts.push(`q="${str(a.query, 40)}"`);
  else if (tname === 'shop_catalog' && a.drop_slug) parts.push(`drop=${a.drop_slug}`);
  if (a.dry_run) parts.push('dry_run');
  if (isErr && res?.blocked) parts.push('blocked');
  return str(parts.filter(Boolean).join(' · ') || (isErr ? 'error' : 'ok'), 220);
}

function fuzzyHints(needle, haystack, limit = 5) {
  const q = String(needle || '').toLowerCase();
  const toks = q.split(/[^a-z0-9]+/).filter(Boolean);
  return [...haystack]
    .map((cand) => {
      const lc = String(cand).toLowerCase();
      let score = 0;
      if (lc === q) score += 100;
      if (lc.includes(q) || q.includes(lc)) score += 30;
      for (const t of toks) if (lc.includes(t)) score += 10;
      return { cand, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.cand);
}

function resolveSectionPage(raw) {
  const s = String(raw || 'shop').trim().toLowerCase();
  if (s === 'aboveall' || s === 'shop') return 'shop';
  if (s === 'ditl' || s === 'home') return 'home';
  return s;
}

// ===================================================================== Tool Registry
const STUDIO_CATALOG = [
  { method: 'GET', path: 'dashboard', summary: 'Admin dashboard summary + todos' },
  { method: 'GET', path: 'pages', summary: 'List editable pages and draft counts' },
  { method: 'GET', path: 'pages/:pg', summary: 'Get fields, faqs, lists, sections, versions for a page (home|ditl|register|pass|shop)' },
  { method: 'PUT', path: 'draft', body: { entity: 'content|faq|list|text', key: 'string', value: 'any' }, summary: 'Save an unpublished page draft' },
  { method: 'POST', path: 'publish', body: { page: 'home|ditl|register|pass|shop' }, summary: 'Publish all drafts on a page' },
  { method: 'POST', path: 'versions/:batch/undo', summary: 'Undo a published version batch' },
  { method: 'POST', path: 'versions/:batch/restore', summary: 'Restore a published version batch' },
  { method: 'PUT', path: 'sections/:page', body: { order: ['...'], hidden: ['...'] }, summary: 'Set section order and hidden list (shop|home)' },
  { method: 'PUT', path: 'theme', body: { colors: {}, effects: {} }, summary: 'Update theme colors/effects' },
  { method: 'DELETE', path: 'theme', summary: 'Reset theme to defaults' },
  { method: 'GET', path: 'form?form=register|serve', summary: 'Get registration or serve form versions' },
  { method: 'PUT', path: 'form/draft?form=register|serve', body: { definition: {} }, summary: 'Save form draft' },
  { method: 'POST', path: 'form/publish?form=register|serve', body: { note: '' }, summary: 'Publish form draft' },
  { method: 'GET', path: 'media', summary: 'List uploaded media library' },
  { method: 'PUT', path: 'slot', body: { slot: 'string', media: 'id', alt: 'string' }, summary: 'Assign image media to a named slot' },
  { method: 'GET', path: 'qr', summary: 'List /q/* QR short links and scan counts' },
  { method: 'POST', path: 'qr', body: { slug: 'string', label: 'string', target: '/aboveall' }, summary: 'Create /q/<slug> short link' },
  { method: 'PUT', path: 'qr/:id', body: { label: 'string', target: 'string' }, summary: 'Update /q/<slug> target without reprinting' },
  { method: 'GET', path: 'music', summary: 'List background music tracks and page assignments' },
  { method: 'GET', path: 'serve-signups', summary: 'List volunteer serve sign-ups' },
  { method: 'POST', path: 'serve-signups/:id/contacted', body: { on: true }, summary: 'Mark serve sign-up contacted' },
  { method: 'GET', path: 'sales', summary: 'List on-site booth sales' },
  { method: 'POST', path: 'sales', body: { method: 'cash|qris', buyer_name: 'string', lines: [{ variant_id: 1, qty: 1 }] }, summary: 'Record an on-site merch sale' },
  { method: 'GET', path: 'sales-all', summary: 'Combined online + on-site sales summary' },
  { method: 'GET', path: 'settings', summary: 'Read site & shop settings (online_orders, count_stock, event_at, etc.)' },
  { method: 'PUT', path: 'settings', body: { online_orders: false, count_stock: false, show_orders_menu: false }, summary: 'Update site/shop settings' },
  { method: 'GET', path: 'roles', summary: 'List staff emails and roles' },
  { method: 'POST', path: 'roles', body: { email: 'a@b.c', role: 'registration', set: true }, summary: 'Give (set: true) or remove (set: false) a staff role' },
  { method: 'GET', path: 'attendees', summary: 'List event registrations' },
  { method: 'GET', path: 'attendees/batches', summary: 'List bulk QR portal batches (/b/<token>)' },
  { method: 'POST', path: 'attendees/bulk', body: { label: 'string', sharedEmail: 'a@b.c', attendees: [{ name: 'Name', community: 'yes' }] }, summary: 'Bulk register attendees and mint /b/<token> QR portal' },
  { method: 'GET', path: 'audit', summary: 'Read recent audit log' },
];

export const TOOLS = [
  {
    name: 'site_overview',
    description: 'Compact structured snapshot of AbbaYouth XYZ & aboveall: attendee/order counts, drops, section IDs, editable content groups, and canonical routes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'site_search',
    description: 'Search across site copy, editable content keys, loose HTML words, attendees, orders, drops, products, QR short links, and FAQs.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query (2+ characters)' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Max word matches (default 12)' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'shop_catalog',
    description: 'Inspect aboveall drops, products, prices, variants, and stock counts. Optionally filter by drop_slug.',
    inputSchema: {
      type: 'object',
      properties: {
        drop_slug: { type: 'string', description: 'Optional drop slug filter (e.g. "tgbtg")' },
        include_drafts: { type: 'boolean', description: 'Include unpublished draft drops (default true)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_update_stock',
    description: 'Update variant stock or in_stock availability by variant_id OR (product_slug + size). Rejects negative stock and refreshes drop sold-out status.',
    inputSchema: {
      type: 'object',
      properties: {
        variant_id: { type: 'integer', description: 'Exact variant ID from shop_catalog' },
        product_slug: { type: 'string', description: 'Product slug (e.g. "tee", "cap") when variant_id is omitted' },
        size: { type: 'string', description: 'Variant label (e.g. "M", "Black · L") when variant_id is omitted' },
        op: { type: 'string', enum: ['set', 'delta', 'add', 'total', 'in_stock'], description: 'set = set available left to sell; delta = relative change (+/-); add = add stock; total = set total stock; in_stock = toggle boolean' },
        value: { type: 'integer', description: 'Numeric value for set/delta/add/total' },
        in_stock: { type: 'boolean', description: 'Boolean in_stock flag when op is in_stock or alongside stock update' },
        dry_run: { type: 'boolean', description: 'Preview the change without writing to D1' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_update_product',
    description: 'Update an aboveall product: name, subtitle, description, price (IDR), size_guide, max_per_order, active, or sort.',
    inputSchema: {
      type: 'object',
      properties: {
        product_id: { type: 'integer' },
        product_slug: { type: 'string' },
        name: { type: 'string' },
        subtitle: { type: 'string' },
        description: { type: 'string' },
        price: { type: 'integer', minimum: 0 },
        size_guide: { type: 'string' },
        max_per_order: { type: ['integer', 'null'] },
        active: { type: 'boolean' },
        sort: { type: 'integer' },
        dry_run: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_delete_product',
    description: 'Permanently delete an aboveall piece (product) and all its variants. Refuses with 409 when any variant has sales, held stock, order history, or on-site sale records — hide the piece instead. Supports dry_run.',
    inputSchema: {
      type: 'object',
      properties: {
        product_id: { type: 'integer', description: 'Exact product ID from shop_catalog' },
        product_slug: { type: 'string', description: 'Product slug (e.g. "tee", "cap") when product_id is omitted' },
        dry_run: { type: 'boolean', description: 'Preview the delete without writing to D1' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'shop_rename_variant',
    description: 'Rename a variant label (size / colourway) by variant_id OR (product_slug + size). Labels are free-form up to 60 characters. Supports dry_run.',
    inputSchema: {
      type: 'object',
      properties: {
        variant_id: { type: 'integer', description: 'Exact variant ID from shop_catalog' },
        product_slug: { type: 'string', description: 'Product slug when variant_id is omitted' },
        size: { type: 'string', description: 'Current variant label to match when variant_id is omitted' },
        label: { type: 'string', minLength: 1, description: 'New variant label (up to 60 characters)' },
        dry_run: { type: 'boolean', description: 'Preview the rename without writing to D1' },
      },
      required: ['label'],
      additionalProperties: false,
    },
  },
  {
    name: 'shop_update_drop',
    description: 'Update an aboveall drop: name, number, state (draft|published|archived), online switch, opens_at (ISO or ms), or copy fields.',
    inputSchema: {
      type: 'object',
      properties: {
        drop_id: { type: 'integer' },
        drop_slug: { type: 'string' },
        name: { type: 'string' },
        number: { type: 'string' },
        state: { type: 'string', enum: ['draft', 'published', 'archived'] },
        online: { type: 'boolean' },
        opens_at: { type: ['string', 'integer', 'null'] },
        copy: { type: 'object' },
        dry_run: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'content_update',
    description: 'List or batch-update c:* content keys (including all 6 /aboveall ESV Bible verses and Home copy). Writes go through cleanValue + publishChanges for 1-click Undo/Restore in /admin.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'update'] },
        page: { type: 'string', description: 'Filter list by page (home|ditl|register|pass|shop)' },
        group: { type: 'string', description: 'Filter list by group (e.g. aboveall-verses, aboveall, feat, sun)' },
        prefix: { type: 'string', description: 'Filter keys starting with prefix (e.g. "aboveall.")' },
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: { key: { type: 'string' }, value: { type: 'string' } },
            required: ['key', 'value'],
            additionalProperties: false,
          },
        },
        dry_run: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'sections_update',
    description: 'Read or update visible/hidden sections and display order on /aboveall (shop) or /ditl (home). Accepts partial hide/show/order arrays and merges safely against all valid IDs.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'string', description: 'Page key: "shop" / "aboveall" (default) or "home" / "ditl"' },
        hide: { type: 'array', items: { type: 'string' }, description: 'Section IDs to hide (e.g. ["v-salt"])' },
        show: { type: 'array', items: { type: 'string' }, description: 'Section IDs to show' },
        order: { type: 'array', items: { type: 'string' }, description: 'Optional partial or full ordered list of section IDs (omitted IDs stay in relative order after)' },
        dry_run: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'page_text_update',
    description: 'Read or update exact text-swap overrides (t:<file>#<id>) for loose words on any public HTML page.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'update'] },
        file: { type: 'string', description: 'Page file key (ay, home, register, shop, tg/tee, tg/raglan-tee, tg/button-up, tg/longsleeve, tg/jorts, tg/cap)' },
        query: { type: 'string', description: 'Optional substring filter when listing' },
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'Format "<file>#<8-hex-id>" (e.g. "shop#1a2b3c4d")' },
              value: { type: ['string', 'null'], description: 'Replacement text, "" to hide, or null to reset to original' },
            },
            required: ['key', 'value'],
            additionalProperties: false,
          },
        },
        dry_run: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'orders_manage',
    description: 'List/filter merch orders or approve, reject, mark collected, or undo collected on an order.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'approve', 'reject', 'collect', 'undo_collect'] },
        status: { type: 'string', enum: ['all', 'pending', 'proof', 'paid', 'collected', 'rejected', 'expired'] },
        order_id: { type: 'string', description: 'Order ID (e.g. XYZ-AB12C)' },
        reason: { type: 'string', description: 'Rejection reason when action is reject' },
        dry_run: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'registrations_manage',
    description: 'List/search event attendees, edit an attendee, list bulk QR portals, or run bulk_add (returning /b/<token> portalUrl).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'edit', 'bulk_add', 'batches'] },
        query: { type: 'string', description: 'Search substring for list' },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
        attendee_id: { type: 'string' },
        name: { type: 'string' },
        email: { type: 'string' },
        whatsapp: { type: 'string' },
        answers: { type: 'object' },
        label: { type: 'string', description: 'Optional batch label for bulk_add' },
        shared_email: { type: 'string', description: 'Shared delivery email for bulk_add' },
        attendees: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, community: { type: ['string', 'array'] } },
            required: ['name', 'community'],
          },
        },
        dry_run: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'soft_run_manage',
    description: 'Create, list, or delete temporary Soft-Run Test QR Folders (/b/<token>) for door-scanner practice. No real emails sent; auto-purged on TTL; delete refuses non-soft-run batches.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'delete'] },
        count: { type: 'integer', minimum: 1, maximum: 50, description: 'Number of test passes (default 10, 1..50)' },
        label: { type: 'string', description: 'Folder label (default "Soft Run Practice")' },
        ttl_minutes: { type: 'integer', minimum: 15, maximum: 120, description: 'Auto-delete TTL in minutes (default 60, 15..120, max 2 hours)' },
        prefix: { type: 'string', description: 'Guest name prefix (default "Test Guest")' },
        batch_id: { type: 'string', description: 'Soft-run batch_id to delete' },
        all: { type: 'boolean', description: 'Delete all active soft-run batches (for action="delete")' },
        dry_run: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'studio_endpoints',
    description: 'Tier 2 discovery: returns the machine-readable catalog of every /api/studio/* route (forms, media/slots, theme, FAQs, /q/* QR short links, music, serve signups, onsite sales, version rollback, settings, roles) for use with studio_call.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'studio_call',
    description: 'Tier 2 escape hatch: call any /api/studio/* endpoint directly with admin+shop_manager permissions (purge is strictly blocked). Runs audit, bust(), and edgePurge() on mutations.',
    inputSchema: {
      type: 'object',
      properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
        path: { type: 'string', description: 'Path under /api/studio/, e.g. "settings", "qr", "serve-signups", "versions/123/undo"' },
        body: { type: 'object', description: 'Optional JSON body for POST/PUT' },
        dry_run: { type: 'boolean', description: 'If true on a mutation, validates path and returns planned call without executing' },
      },
      required: ['method', 'path'],
      additionalProperties: false,
    },
  },
];

// ===================================================================== Tool Executors
async function callStudioSub(env, ctx, user, origin, method, subPath, bodyObj) {
  const clean = String(subPath || '').replace(/^\/+/, '').replace(/^api\/(studio|admin)\//, '');
  const u = new URL('/api/studio/' + clean, origin);
  const req = new Request(u.toString(), {
    method,
    headers: bodyObj !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: bodyObj !== undefined && method !== 'GET' ? JSON.stringify(bodyObj) : undefined,
  });
  const res = await studio.handle(req, env, ctx, user, u.pathname.slice('/api/studio/'.length));
  const ct = res.headers.get('Content-Type') || '';
  const payload = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data: payload };
}

async function onsiteUsesVariants(env, variantIds) {
  const idSet = new Set(variantIds.map(Number));
  if (!idSet.size) return false;
  const { results } = await env.DB.prepare('SELECT items FROM onsite_sales').all();
  for (const row of results || []) {
    try {
      const items = JSON.parse(row.items || '[]');
      if (Array.isArray(items) && items.some((i) => idSet.has(Number(i?.variant_id)))) return true;
    } catch {}
  }
  return false;
}

export async function execTool(name, args, req, env, ctx, user) {
  const origin = env.SITE_URL || new URL(req.url).origin;
  const a = args && typeof args === 'object' ? args : {};
  const dry = !!a.dry_run;
  const afterWrite = async (action, target, detail) => {
    await audit(env, user.email, action, target, detail);
    bust();
    ctx.waitUntil(edgePurge(env, origin));
  };

  if (name === 'site_overview') {
    const [cfg, drops, regRow, ordRows, qrRow, batchRow] = await Promise.all([
      config(env, true),
      loadDrops(env, { drafts: true }),
      env.DB.prepare('SELECT COUNT(*) AS total, SUM(checked_in_at IS NOT NULL) AS checked_in FROM registrations').first(),
      env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM qr_codes WHERE archived_at IS NULL').first().catch(() => ({ n: 0 })),
      env.DB.prepare('SELECT COUNT(*) AS n FROM bulk_batches WHERE revoked_at IS NULL').first().catch(() => ({ n: 0 })),
    ]);
    const groups = {};
    for (const [k, d] of Object.entries(CONTENT)) {
      const g = d.group || 'other';
      (groups[g] ||= { page: d.page, count: 0 }).count++;
    }
    return {
      routes: { home: '/', aboveall: '/aboveall', ditl: '/ditl', register: '/register', serve: '/serve', admin: '/admin', mcp: '/api/mcp' },
      settings: { online_orders: !!cfg.settings.online_orders, count_stock: !!cfg.settings.count_stock, music_on: !!cfg.settings.music_on },
      counts: {
        registrations: Number(regRow?.total || 0),
        checked_in: Number(regRow?.checked_in || 0),
        orders: Object.fromEntries((ordRows.results || []).map((r) => [r.status, r.n])),
        active_qr_links: Number(qrRow?.n || 0),
        active_qr_portals: Number(batchRow?.n || 0),
      },
      drops: drops.map((d) => ({ id: d.id, slug: d.slug, name: d.name, state: d.state, status: d.status, products: d.products.length })),
      sections: Object.fromEntries(Object.entries(SECTIONS).map(([pg, defs]) => [pg, { ids: defs.map(([id]) => id), order: cfg.sections[pg].order, hidden: cfg.sections[pg].hidden }])),
      content_groups: groups,
      pages: PAGES,
    };
  }

  if (name === 'site_search') {
    const q = str(a.query, 120);
    if (q.length < 2) return { error: 'query must be at least 2 characters' };
    const limit = Math.min(50, Math.max(1, Number(a.limit) || 12));
    const [groups, words] = await Promise.all([
      v2Search(env, user, q, origin),
      v2SearchWords(env, user, q, limit, origin),
    ]);
    return { query: q, groups, words };
  }

  if (name === 'shop_catalog') {
    const drops = await loadDrops(env, { drafts: a.include_drafts !== false });
    if (a.drop_slug) {
      const slug = String(a.drop_slug).trim().toLowerCase();
      const hit = drops.filter((d) => d.slug === slug);
      if (!hit.length) return { error: `drop "${slug}" not found`, suggestions: fuzzyHints(slug, drops.map((d) => d.slug)) };
      return {
        drops: hit.map((d) => ({
          id: d.id, slug: d.slug, name: d.name, number: d.number, state: d.state, status: d.status, online: d.online, counting: d.counting,
          products: d.products.map((p) => ({
            id: p.id, slug: p.slug || slugify(p.name), name: p.name, subtitle: p.subtitle, price: p.price, active: !!p.active, sort: p.sort,
            variants: p.variants.map((v) => ({ id: v.id, label: v.label, in_stock: !!v.in_stock, total: v.total, sold_paid: v.sold_paid, held: v.held, sold_onsite: v.sold_onsite, available: available(v) })),
          })),
        })),
      };
    }
    return {
      drops: drops.map((d) => ({
        id: d.id, slug: d.slug, name: d.name, number: d.number, state: d.state, status: d.status, online: d.online, counting: d.counting,
        products: d.products.map((p) => ({
          id: p.id, slug: p.slug || slugify(p.name), name: p.name, subtitle: p.subtitle, price: p.price, active: !!p.active, sort: p.sort,
          variants: p.variants.map((v) => ({ id: v.id, label: v.label, in_stock: !!v.in_stock, total: v.total, sold_paid: v.sold_paid, held: v.held, sold_onsite: v.sold_onsite, available: available(v) })),
        })),
      })),
    };
  }

  if (name === 'shop_update_stock') {
    const drops = await loadDrops(env, { drafts: true });
    const allProds = drops.flatMap((d) => d.products.map((p) => ({ ...p, _slug: p.slug || slugify(p.name), _drop: d.slug })));
    let variant = null;
    let prod = null;
    if (a.variant_id != null) {
      for (const p of allProds) {
        const hit = p.variants.find((v) => v.id === Number(a.variant_id));
        if (hit) { variant = hit; prod = p; break; }
      }
      if (!variant) return { error: `variant_id ${a.variant_id} not found` };
    } else {
      const pslug = String(a.product_slug || '').trim().toLowerCase();
      const sz = String(a.size || '').trim().toLowerCase();
      if (!pslug || !sz) return { error: 'provide either variant_id OR (product_slug + size)' };
      prod = allProds.find((p) => p._slug === pslug || p.name.toLowerCase() === pslug);
      if (!prod) return { error: `product "${pslug}" not found`, suggestions: fuzzyHints(pslug, allProds.map((p) => p._slug)) };
      variant = prod.variants.find((v) => v.label.toLowerCase() === sz) || prod.variants.find((v) => v.label.toLowerCase().endsWith(sz));
      if (!variant) return { error: `size "${a.size}" not found on "${prod.name}"`, available_sizes: prod.variants.map((v) => ({ variant_id: v.id, label: v.label })) };
    }

    const op = a.op || (typeof a.in_stock === 'boolean' && a.value == null ? 'in_stock' : 'set');
    const committed = variant.sold_paid + variant.held + variant.sold_onsite;
    const curAvail = available(variant);
    let nextTotal = variant.total;
    let nextInStock = typeof a.in_stock === 'boolean' ? (a.in_stock ? 1 : 0) : variant.in_stock;

    if (op === 'set') {
      if (!Number.isInteger(a.value) || a.value < 0) return { error: 'value must be a non-negative integer for op="set"' };
      nextTotal = committed + a.value;
    } else if (op === 'delta') {
      if (!Number.isInteger(a.value)) return { error: 'value must be an integer for op="delta"' };
      const targetAvail = curAvail + a.value;
      if (targetAvail < 0) return { error: `cannot reduce stock below 0 (current available: ${curAvail}, delta: ${a.value})` };
      nextTotal = committed + targetAvail;
    } else if (op === 'add') {
      if (!Number.isInteger(a.value) || a.value < 0) return { error: 'value must be a non-negative integer for op="add"' };
      nextTotal = variant.total + a.value;
    } else if (op === 'total') {
      if (!Number.isInteger(a.value) || a.value < 0) return { error: 'value must be a non-negative integer for op="total"' };
      if (a.value < committed) return { error: `cannot set total (${a.value}) below committed sold/held (${committed})` };
      nextTotal = a.value;
    } else if (op === 'in_stock') {
      if (typeof a.in_stock !== 'boolean') return { error: 'in_stock boolean is required for op="in_stock"' };
      nextInStock = a.in_stock ? 1 : 0;
    } else {
      return { error: `unknown op "${op}"`, valid_ops: ['set', 'delta', 'add', 'total', 'in_stock'] };
    }
    // Stock arithmetic is 32-bit downstream: an absurd number would wrap and read as sold out.
    if (nextTotal > 1_000_000) return { error: 'that stock number is too big (limit 1000000)' };

    const plan = {
      dry_run: dry,
      product: prod.name,
      product_slug: prod._slug,
      variant_id: variant.id,
      label: variant.label,
      before: { total: variant.total, available: curAvail, in_stock: !!variant.in_stock },
      after: { total: nextTotal, available: nextTotal - committed, in_stock: !!nextInStock },
    };
    if (dry) return plan;

    await env.DB.prepare('UPDATE variants SET total = ?, in_stock = ? WHERE id = ?').bind(nextTotal, nextInStock, variant.id).run();
    await refreshSoldOut(env);
    await afterWrite('mcp.stock_update', variant.id, { op, before: plan.before, after: plan.after });
    return { ok: true, ...plan };
  }

  if (name === 'shop_update_product') {
    const drops = await loadDrops(env, { drafts: true });
    const allProds = drops.flatMap((d) => d.products.map((p) => ({ ...p, _slug: p.slug || slugify(p.name) })));
    let p = null;
    if (a.product_id != null) p = allProds.find((x) => x.id === Number(a.product_id));
    else if (a.product_slug) {
      const s = String(a.product_slug).trim().toLowerCase();
      p = allProds.find((x) => x._slug === s || x.name.toLowerCase() === s);
      if (!p) return { error: `product "${s}" not found`, suggestions: fuzzyHints(s, allProds.map((x) => x._slug)) };
    } else return { error: 'provide product_id or product_slug' };
    if (!p) return { error: `product_id ${a.product_id} not found` };

    const next = {
      name: a.name !== undefined ? str(a.name, 60) : p.name,
      subtitle: a.subtitle !== undefined ? (str(a.subtitle, 80) || null) : p.subtitle,
      description: a.description !== undefined ? (str(a.description, 600) || null) : p.description,
      price: a.price !== undefined ? Number(a.price) : p.price,
      size_guide: a.size_guide !== undefined ? (str(a.size_guide, 600) || null) : p.size_guide,
      max_per_order: a.max_per_order !== undefined ? a.max_per_order : p.max_per_order,
      active: a.active !== undefined ? (a.active ? 1 : 0) : p.active,
      sort: a.sort !== undefined ? Number(a.sort) : p.sort,
    };
    if (!next.name) return { error: 'name cannot be empty' };
    if (!Number.isInteger(next.price) || next.price < 0 || next.price > 100_000_000) return { error: 'price must be an integer 0..100000000' };
    if (dry) return { dry_run: true, product_id: p.id, slug: p._slug, before: { name: p.name, price: p.price, active: !!p.active }, after: { ...next, active: !!next.active } };

    await env.DB.prepare('UPDATE products SET name = ?, subtitle = ?, description = ?, price = ?, max_per_order = ?, size_guide = ?, sort = ?, active = ? WHERE id = ?')
      .bind(next.name, next.subtitle, next.description, next.price, next.max_per_order, next.size_guide, next.sort, next.active, p.id).run();
    await refreshSoldOut(env);
    await afterWrite('mcp.product_update', p.id, { slug: p._slug });
    return { ok: true, product_id: p.id, slug: p._slug, product: { ...next, active: !!next.active } };
  }

  if (name === 'shop_delete_product') {
    const drops = await loadDrops(env, { drafts: true });
    const allProds = drops.flatMap((d) => d.products.map((p) => ({ ...p, _slug: p.slug || slugify(p.name), _drop: d })));
    let p = null;
    if (a.product_id != null) p = allProds.find((x) => x.id === Number(a.product_id));
    else if (a.product_slug) {
      const s = String(a.product_slug).trim().toLowerCase();
      p = allProds.find((x) => x._slug === s || x.name.toLowerCase() === s);
      if (!p) return { error: `product "${s}" not found`, suggestions: fuzzyHints(s, allProds.map((x) => x._slug)) };
    } else return { error: 'provide product_id or product_slug' };
    if (!p) return { error: `product_id ${a.product_id} not found` };

    const { results: vRows } = await env.DB.prepare(
      'SELECT id, sold_paid, held, sold_onsite FROM variants WHERE product_id = ?',
    ).bind(p.id).all();
    const vids = (vRows || []).map((r) => r.id);
    let blocked = (vRows || []).some((r) => r.sold_paid + r.held + r.sold_onsite > 0);
    if (!blocked && vids.length) {
      const ordHit = await env.DB.prepare(
        `SELECT 1 FROM order_items WHERE variant_id IN (${vids.map(() => '?').join(',')}) LIMIT 1`,
      ).bind(...vids).first();
      if (ordHit) blocked = true;
    }
    if (!blocked && vids.length) blocked = await onsiteUsesVariants(env, vids);
    if (blocked) return { error: `piece "${p.name}" has existing sales or orders — hide it instead`, refused: true, status: 409, product_id: p.id, slug: p._slug };

    const plan = { dry_run: dry, product_id: p.id, slug: p._slug, name: p.name, drop_slug: p._drop?.slug, variants: vids.length };
    if (dry) return plan;

    await env.DB.batch([
      env.DB.prepare('DELETE FROM variants WHERE product_id = ?').bind(p.id),
      env.DB.prepare('DELETE FROM products WHERE id = ?').bind(p.id),
    ]);
    await refreshSoldOut(env);
    await afterWrite('mcp.product_delete', p.id, { slug: p._slug, name: p.name, variants: vids.length });
    return { ok: true, ...plan };
  }

  if (name === 'shop_rename_variant') {
    const drops = await loadDrops(env, { drafts: true });
    const allProds = drops.flatMap((d) => d.products.map((p) => ({ ...p, _slug: p.slug || slugify(p.name) })));
    const nextLabel = str(a.label, 60);
    if (!nextLabel) return { error: 'label cannot be empty' };
    let variant = null;
    let prod = null;
    if (a.variant_id != null) {
      for (const p of allProds) {
        const hit = p.variants.find((v) => v.id === Number(a.variant_id));
        if (hit) { variant = hit; prod = p; break; }
      }
      if (!variant) return { error: `variant_id ${a.variant_id} not found` };
    } else {
      const pslug = String(a.product_slug || '').trim().toLowerCase();
      const sz = String(a.size || '').trim().toLowerCase();
      if (!pslug || !sz) return { error: 'provide either variant_id OR (product_slug + size)' };
      prod = allProds.find((p) => p._slug === pslug || p.name.toLowerCase() === pslug);
      if (!prod) return { error: `product "${pslug}" not found`, suggestions: fuzzyHints(pslug, allProds.map((p) => p._slug)) };
      variant = prod.variants.find((v) => v.label.toLowerCase() === sz) || prod.variants.find((v) => v.label.toLowerCase().endsWith(sz));
      if (!variant) return { error: `size "${a.size}" not found on "${prod.name}"`, available_sizes: prod.variants.map((v) => ({ variant_id: v.id, label: v.label })) };
    }

    const plan = { dry_run: dry, product: prod.name, product_slug: prod._slug, variant_id: variant.id, before: { label: variant.label }, after: { label: nextLabel } };
    if (dry) return plan;

    await env.DB.prepare('UPDATE variants SET label = ? WHERE id = ?').bind(nextLabel, variant.id).run();
    await refreshSoldOut(env);
    await afterWrite('mcp.variant_rename', variant.id, { before: variant.label, after: nextLabel });
    return { ok: true, ...plan };
  }

  if (name === 'shop_update_drop') {
    const drops = await loadDrops(env, { drafts: true });
    let d = null;
    if (a.drop_id != null) d = drops.find((x) => x.id === Number(a.drop_id));
    else if (a.drop_slug) {
      const s = String(a.drop_slug).trim().toLowerCase();
      d = drops.find((x) => x.slug === s);
      if (!d) return { error: `drop "${s}" not found`, suggestions: fuzzyHints(s, drops.map((x) => x.slug)) };
    } else return { error: 'provide drop_id or drop_slug' };
    if (!d) return { error: `drop_id ${a.drop_id} not found` };

    if (a.state !== undefined && !['draft', 'published', 'archived'].includes(a.state)) return { error: 'state must be draft, published or archived' };
    const nextCopy = { ...(d.copy || {}), ...(a.copy && typeof a.copy === 'object' ? a.copy : {}) };
    if (typeof a.online === 'boolean') nextCopy.online = a.online;
    const nextName = a.name !== undefined ? str(a.name, 60) : d.name;
    const nextNumber = a.number !== undefined ? (str(a.number, 20) || null) : d.number;
    const nextStatus = a.state === 'draft' ? 'draft' : a.state === 'published' ? 'published' : d.status;
    const nextArchived = a.state === 'archived' ? (d.archived_at || Date.now()) : a.state === 'published' || a.state === 'draft' ? null : d.archived_at;
    let nextOpens = d.opens_at;
    if (a.opens_at !== undefined) {
      if (a.opens_at === null || a.opens_at === '') nextOpens = null;
      else {
        const parsed = typeof a.opens_at === 'number' ? a.opens_at : Date.parse(a.opens_at);
        if (!Number.isFinite(parsed)) return { error: 'invalid opens_at timestamp' };
        nextOpens = parsed;
      }
    }
    if (dry) return { dry_run: true, drop_id: d.id, slug: d.slug, after: { name: nextName, number: nextNumber, status: nextStatus, archived: !!nextArchived, opens_at: nextOpens, copy: nextCopy } };

    await env.DB.prepare('UPDATE drops SET name = ?, number = ?, status = ?, archived_at = ?, opens_at = ?, copy = ? WHERE id = ?')
      .bind(nextName, nextNumber, nextStatus, nextArchived, nextOpens, JSON.stringify(nextCopy), d.id).run();
    await refreshSoldOut(env);
    await afterWrite('mcp.drop_update', d.slug, { state: a.state });
    return { ok: true, drop_id: d.id, slug: d.slug, status: nextStatus, archived: !!nextArchived };
  }

  if (name === 'content_update') {
    const action = a.action || (Array.isArray(a.updates) && a.updates.length ? 'update' : 'list');
    if (action === 'list') {
      const cfg = await config(env, true);
      const items = Object.entries(CONTENT)
        .filter(([k, d]) => {
          if (a.page && d.page !== (a.page === 'aboveall' ? 'shop' : a.page)) return false;
          if (a.group && d.group !== a.group) return false;
          if (a.prefix && !k.startsWith(a.prefix)) return false;
          return true;
        })
        .map(([key, d]) => ({ key, page: d.page, group: d.group, label: d.label, live: cfg.content[key], max: d.max, multiline: !!d.multiline }));
      return { count: items.length, items };
    }
    const updates = Array.isArray(a.updates) ? a.updates : [];
    if (!updates.length) return { error: 'provide non-empty updates array [{ key, value }]' };
    const allKeys = Object.keys(CONTENT);
    const byPage = new Map();
    const planned = [];
    for (const u of updates) {
      const k = str(u?.key, 80);
      if (!has(CONTENT, k)) return { error: `unknown content key "${k}"`, suggestions: fuzzyHints(k, allKeys) };
      const cleaned = await cleanValue(env, 'content', k, u.value);
      const pg = pageOf('content', k);
      if (!pg) return { error: `content key "${k}" has no page mapping` };
      (byPage.get(pg) || byPage.set(pg, []).get(pg)).push({ entity: 'content', key: k, value: cleaned });
      planned.push({ key: k, page: pg, value: cleaned });
    }
    if (dry) return { dry_run: true, updates: planned };

    const batches = [];
    for (const [pg, changes] of byPage) {
      const batch = await publishChanges(env, pg, changes, user.email);
      batches.push({ page: pg, batch, count: changes.length });
    }
    await afterWrite('mcp.content_update', [...byPage.keys()].join(','), { keys: planned.map((x) => x.key), batches });
    return { ok: true, batches, updated: planned };
  }

  if (name === 'sections_update') {
    const pageId = resolveSectionPage(a.page);
    if (!has(SECTIONS, pageId)) return { error: `unknown sections page "${a.page}"`, valid_pages: ['shop', 'aboveall', 'home', 'ditl'] };
    const cfg = await config(env, true);
    const defs = SECTIONS[pageId];
    const validIds = defs.map(([id]) => id);
    const cur = cfg.sections[pageId];

    if (!a.hide && !a.show && !a.order) {
      return { page: pageId, order: cur.order, hidden: cur.hidden, sections: defs.map(([id, label]) => ({ id, label, visible: !cur.hidden.includes(id) })) };
    }

    const bad = [...(a.hide || []), ...(a.show || []), ...(a.order || [])].filter((id) => !validIds.includes(id));
    if (bad.length) return { error: `unknown section id(s): ${bad.join(', ')}`, suggestions: fuzzyHints(bad[0], validIds), valid_ids: validIds };

    const hiddenSet = new Set(cur.hidden);
    for (const id of a.hide || []) hiddenSet.add(id);
    for (const id of a.show || []) hiddenSet.delete(id);
    if (hiddenSet.size >= validIds.length) return { error: 'cannot hide every section; keep at least one visible' };

    let nextOrder = [...cur.order];
    if (Array.isArray(a.order) && a.order.length) {
      const dedup = [];
      for (const id of a.order) if (validIds.includes(id) && !dedup.includes(id)) dedup.push(id);
      for (const id of cur.order) if (!dedup.includes(id)) dedup.push(id);
      nextOrder = dedup;
    }
    const nextHidden = [...hiddenSet];
    if (dry) return { dry_run: true, page: pageId, before: cur, after: { order: nextOrder, hidden: nextHidden } };

    await putKv(env, 'sections:' + pageId, { order: nextOrder, hidden: nextHidden }, user.email);
    await afterWrite('mcp.sections_update', pageId, { order: nextOrder, hidden: nextHidden });
    return { ok: true, page: pageId, order: nextOrder, hidden: nextHidden };
  }

  if (name === 'page_text_update') {
    const action = a.action || (Array.isArray(a.updates) && a.updates.length ? 'update' : 'list');
    const cfg = await config(env, true);
    if (action === 'list') {
      const files = a.file ? [a.file] : Object.keys(TEXT_FILES);
      const q = (a.query || '').toLowerCase();
      const out = [];
      for (const f of files) {
        if (!has(TEXT_FILES, f)) return { error: `unknown file "${f}"`, valid_files: Object.keys(TEXT_FILES) };
        const idx = await pageIndex(env, f, origin);
        const overrides = cfg.text?.[f] || {};
        if (idx.length) {
          for (const x of idx) {
            const val = overrides[x.id] ?? x.text;
            if (q && !val.toLowerCase().includes(q) && !x.text.toLowerCase().includes(q)) continue;
            out.push({ key: `${f}#${x.id}`, file: f, near: x.near, text: val, original: x.text, edited: x.id in overrides });
          }
        } else {
          for (const [id, val] of Object.entries(overrides)) {
            if (q && !String(val).toLowerCase().includes(q)) continue;
            out.push({ key: `${f}#${id}`, file: f, text: val, edited: true });
          }
        }
      }
      return { count: out.length, items: out.slice(0, 100) };
    }
    const updates = Array.isArray(a.updates) ? a.updates : [];
    if (!updates.length) return { error: 'provide non-empty updates array [{ key: "<file>#<8hex>", value }]' };
    const byPage = new Map();
    const planned = [];
    for (const u of updates) {
      const k = str(u?.key, 80);
      const m = /^([a-z0-9/_-]+)#([0-9a-f]{8})$/.exec(k);
      if (!m || !has(TEXT_FILES, m[1])) return { error: `invalid text key "${k}" (expected "<file>#<8hex>")`, valid_files: Object.keys(TEXT_FILES) };
      const pg = TEXT_FILES[m[1]];
      const known = await pageIndex(env, m[1], origin);
      if (u.value !== null && known.length && !known.some((x) => x.id === m[2])) return { error: `no text "${k}" on that page; use action "list" to find it` };
      const val = u.value === null ? null : String(u.value).replace(/\s+/g, ' ').trim().slice(0, 400);
      (byPage.get(pg) || byPage.set(pg, []).get(pg)).push({ entity: 'text', key: k, value: val });
      planned.push({ key: k, page: pg, value: val });
    }
    if (dry) return { dry_run: true, updates: planned };
    const batches = [];
    for (const [pg, changes] of byPage) {
      const batch = await publishChanges(env, pg, changes, user.email);
      batches.push({ page: pg, batch, count: changes.length });
    }
    await afterWrite('mcp.page_text_update', [...byPage.keys()].join(','), { keys: planned.map((x) => x.key) });
    return { ok: true, batches, updated: planned };
  }

  if (name === 'orders_manage') {
    if (a.action === 'list') {
      const qs = a.status && a.status !== 'all' ? `?status=${encodeURIComponent(a.status)}` : '';
      const r = await callStudioSub(env, ctx, user, origin, 'GET', 'orders' + qs);
      if (a.order_id && Array.isArray(r.data?.orders)) {
        const wanted = str(a.order_id, 24).toUpperCase();
        const orders = r.data.orders.filter((o) => String(o.id).toUpperCase() === wanted);
        return orders.length ? { ...r.data, orders } : { error: `order "${wanted}" not found` };
      }
      return r.data;
    }
    const oid = str(a.order_id, 24);
    if (!oid) return { error: 'order_id is required' };
    if (dry) return { dry_run: true, action: a.action, order_id: oid, reason: a.reason || null };
    let r;
    if (a.action === 'approve') r = await callStudioSub(env, ctx, user, origin, 'POST', `orders/${oid}/approve`, {});
    else if (a.action === 'reject') r = await callStudioSub(env, ctx, user, origin, 'POST', `orders/${oid}/reject`, { reason: a.reason || '' });
    else if (a.action === 'collect') r = await callStudioSub(env, ctx, user, origin, 'POST', `orders/${oid}/collect`, {});
    else if (a.action === 'undo_collect') r = await callStudioSub(env, ctx, user, origin, 'POST', `orders/${oid}/collect`, { undo: true });
    else return { error: `unknown orders action "${a.action}"` };
    if (r.status >= 400) return { error: r.data?.error || `HTTP ${r.status}`, status: r.status };
    await afterWrite('mcp.orders_' + a.action, oid);
    return r.data;
  }

  if (name === 'registrations_manage') {
    if (a.action === 'batches') {
      const r = await callStudioSub(env, ctx, user, origin, 'GET', 'attendees/batches');
      return r.data;
    }
    if (a.action === 'list') {
      const r = await callStudioSub(env, ctx, user, origin, 'GET', 'attendees');
      const q = (a.query || '').trim().toLowerCase();
      const limit = Math.min(200, Math.max(1, Number(a.limit) || 50));
      let list = r.data.regs || [];
      if (q) list = list.filter((x) => [x.name, x.email, x.whatsapp, x.code].join(' ').toLowerCase().includes(q));
      return { total: (r.data.regs || []).length, matched: list.length, attendees: list.slice(0, limit) };
    }
    if (a.action === 'edit') {
      const aid = str(a.attendee_id, 24);
      if (!aid) return { error: 'attendee_id is required' };
      const cur = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(aid).first();
      if (!cur) return { error: `attendee "${aid}" not found` };
      const bodyObj = {
        name: a.name ?? cur.name,
        email: a.email ?? cur.email,
        whatsapp: a.whatsapp ?? cur.whatsapp ?? '',
        answers: a.answers ?? JSON.parse(cur.answers || '{}'),
      };
      if (dry) return { dry_run: true, attendee_id: aid, after: bodyObj };
      const r = await callStudioSub(env, ctx, user, origin, 'PUT', `attendees/${aid}`, bodyObj);
      if (r.status >= 400) return { error: r.data?.error || `HTTP ${r.status}` };
      await afterWrite('mcp.attendee_edit', aid);
      return r.data;
    }
    if (a.action === 'bulk_add') {
      const bodyObj = { label: a.label, sharedEmail: a.shared_email, attendees: a.attendees };
      if (dry) return { dry_run: true, label: a.label || null, shared_email: a.shared_email, count: Array.isArray(a.attendees) ? a.attendees.length : 0 };
      const r = await callStudioSub(env, ctx, user, origin, 'POST', 'attendees/bulk', bodyObj);
      if (r.status >= 400) return { error: r.data?.error || `HTTP ${r.status}` };
      await afterWrite('mcp.bulk_add', r.data?.batchId || null, { count: r.data?.count });
      return r.data;
    }
    return { error: `unknown registrations action "${a.action}"` };
  }

  if (name === 'soft_run_manage') {
    if (a.action === 'list') {
      return await listSoftRuns(env, origin);
    }
    if (a.action === 'create') {
      const count = a.count == null ? 10 : Math.min(50, Math.max(1, Math.round(Number(a.count) || 10)));
      const ttl_minutes = a.ttl_minutes == null ? 60 : Math.min(120, Math.max(15, Math.round(Number(a.ttl_minutes) || 60)));
      const label = str(a.label || 'Soft Run Practice', 80) || 'Soft Run Practice';
      const prefix = str(a.prefix || 'Test Guest', 40) || 'Test Guest';
      if (dry) return { dry_run: true, action: 'create', count, label, ttl_minutes, prefix };
      const res = await createSoftRun(env, origin, user.email, { count, label, ttl_minutes, prefix });
      await afterWrite('mcp.soft_run_create', res.batch_id, { count: res.count, ttl_minutes });
      return res;
    }
    if (a.action === 'delete') {
      if (a.all) {
        if (dry) {
          const cur = await listSoftRuns(env, origin);
          return { dry_run: true, action: 'delete', all: true, runs: cur.runs };
        }
        const res = await deleteAllSoftRuns(env, user.email);
        await afterWrite('mcp.soft_run_delete_all', 'all', res);
        return res;
      }
      const batchId = str(a.batch_id, 60);
      if (!batchId) return { error: 'batch_id is required (or set all: true)' };
      if (dry) {
        const row = await env.DB.prepare('SELECT key, value FROM kv WHERE key = ?').bind('soft_run:' + batchId).first();
        if (!row) return { error: 'not a soft-run batch (refusing to delete production data)', refused: true, status: 404 };
        let meta = null;
        try { meta = JSON.parse(row.value); } catch {}
        return { dry_run: true, action: 'delete', batch_id: batchId, meta };
      }
      const res = await deleteSoftRun(env, user.email, batchId);
      if (!res.ok) return { error: res.error, refused: !!res.refused, status: 404 };
      await afterWrite('mcp.soft_run_delete', batchId, { deleted_registrations: res.deleted_registrations });
      return res;
    }
    return { error: `unknown soft_run_manage action "${a.action}"` };
  }

  if (name === 'studio_endpoints') {
    return { base: '/api/studio/', note: 'Use studio_call(method, path, body) for any endpoint below. Destructive purge is blocked.', endpoints: STUDIO_CATALOG };
  }

  if (name === 'studio_call') {
    const method = String(a.method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return { error: 'method must be GET, POST, PUT, or DELETE' };
    const clean = String(a.path || '').replace(/^\/+/, '').replace(/^api\/(studio|admin)\//, '');
    if (!clean) return { error: 'path is required' };
    // Judge the path the request will really take: "attendees/../purge" routes to purge.
    const routed = decodeURIComponent(new URL('/api/studio/' + clean, origin).pathname).toLowerCase();
    if (routed.split('/').includes('purge')) {
      return { error: 'purge is strictly blocked via MCP for safety', blocked: true, status: 403 };
    }
    // Without "set", the roles endpoint removes the role: make the caller say which they mean.
    if (method === 'POST' && routed === '/api/studio/roles' && typeof a.body?.set !== 'boolean' && !a.body?.remove_all) {
      return { error: 'say what to do: body.set true to give the role, false to remove it' };
    }
    if (dry && method !== 'GET') return { dry_run: true, method, path: clean, body: a.body || null };
    const r = await callStudioSub(env, ctx, user, origin, method, clean, a.body);
    if (method !== 'GET' && r.status < 400) {
      await afterWrite('mcp.studio_call', `${method} ${clean}`);
    }
    if (r.status >= 400) return { error: r.data?.error || `HTTP ${r.status}`, status: r.status, data: r.data };
    return { status: r.status, data: r.data };
  }

  return { error: `unknown tool "${name}"`, available_tools: TOOLS.map((t) => t.name) };
}

// ===================================================================== JSON-RPC 2.0 Dispatcher
async function handleRpcMessage(msg, req, env, ctx, user, authInfo, mcpSettings) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } };
  }
  const { id, method, params } = msg;
  const isNotif = id === undefined;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;

  if (method === 'initialize') {
    const reqVer = params?.protocolVersion;
    const protocolVersion = SUPPORTED_VERSIONS.includes(reqVer) ? reqVer : SUPPORTED_VERSIONS[0];
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
        serverInfo: { name: 'abbayouth-admin', version: '3.0.0' },
        instructions: 'AbbaYouth XYZ + aboveall Admin MCP. Start with site_overview or shop_catalog. All writes support dry_run: true.',
      },
    };
  }

  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'tools/call') {
    const t0 = Date.now();
    const tname = str(params?.name, 80);
    const targs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    const dryRun = targs.dry_run ? 1 : 0;
    const logCall = (ok, status, summary, error) => {
      const durationMs = Math.max(0, Date.now() - t0);
      ctx.waitUntil(
        env.DB.prepare(
          'INSERT INTO mcp_logs (key_id, actor, tool, dry_run, ok, status, duration_ms, summary, error, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(authInfo?.keyId || null, user.email, tname || 'unknown', dryRun, ok ? 1 : 0, status, durationMs, summary, error, Date.now())
          .run()
          .catch(() => {}),
      );
    };
    try {
      let res;
      if (tname === 'studio_call' && !mcpSettings.mcp_allow_studio_call) {
        res = { error: 'studio_call is disabled in Admin MCP settings', blocked: true, status: 403 };
      } else if ((authInfo?.scope === 'read' || mcpSettings.mcp_read_only) && isWriteCall(tname, targs) && !targs.dry_run) {
        res = {
          error: mcpSettings.mcp_read_only
            ? 'MCP is in read-only mode (pass dry_run: true to preview)'
            : 'Read-only MCP key cannot perform write operations (pass dry_run: true to preview)',
          blocked: true,
          status: 403,
        };
      } else {
        res = await execTool(tname, targs, req, env, ctx, user);
      }
      const isErr = Boolean(res && typeof res === 'object' && res.error && !res.ok);
      const status = isErr ? (res?.status || 400) : (res?.status || 200);
      const errMsg = isErr ? str(res?.error, 240) : null;
      logCall(!isErr, status, summarizeCall(tname, targs, res, isErr), errMsg);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(res) }],
          isError: isErr,
        },
      };
    } catch (err) {
      const status = err?.status || 500;
      const errMsg = str(err?.message || 'tool execution failed', 240);
      logCall(false, status, summarizeCall(tname, targs, null, true), errMsg);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: errMsg, status }) }],
          isError: true,
        },
      };
    }
  }

  if (method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        resources: [
          { uri: 'abbayouth://overview', name: 'Site Overview', mimeType: 'application/json', description: 'Compact snapshot of drops, sections, counts, and routes.' },
          { uri: 'abbayouth://endpoints', name: 'Studio Endpoints Catalog', mimeType: 'application/json', description: 'Machine-readable catalog of all /api/studio/* endpoints.' },
        ],
      },
    };
  }

  if (method === 'resources/read') {
    const uri = params?.uri;
    if (uri === 'abbayouth://overview') {
      const data = await execTool('site_overview', {}, req, env, ctx, user);
      return { jsonrpc: '2.0', id, result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data) }] } };
    }
    if (uri === 'abbayouth://endpoints') {
      return { jsonrpc: '2.0', id, result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(STUDIO_CATALOG) }] } };
    }
    return { jsonrpc: '2.0', id, error: { code: -32002, message: `Unknown resource: ${uri}` } };
  }

  if (isNotif) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

// ===================================================================== HTTP Entrypoint (/api/mcp)
export async function handleMcp(req, env, ctx) {
  const m = req.method;
  if (m === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const mcpSettings = await getMcpSettings(env);
  if (!mcpSettings.mcp_enabled) {
    return mcpJson({ jsonrpc: '2.0', id: null, error: { code: -32003, message: 'MCP endpoint is currently disabled' } }, 503);
  }

  const authInfo = await verifyAuth(req, env, ctx);
  if (!authInfo) {
    return mcpJson({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: valid Bearer MCP key required' } }, 401, { 'WWW-Authenticate': 'Bearer realm="abbayouth-mcp"' });
  }

  if (m === 'DELETE') return new Response(null, { status: 204, headers: CORS });
  if (m === 'GET') {
    return mcpJson({ error: 'Use POST for JSON-RPC 2.0 Streamable HTTP MCP requests' }, 405, { Allow: 'POST, DELETE, OPTIONS' });
  }
  if (m !== 'POST') {
    return mcpJson({ error: 'Method not allowed' }, 405, { Allow: 'POST, DELETE, OPTIONS' });
  }

  let bodyData;
  try {
    bodyData = await req.json();
  } catch {
    return mcpJson({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, 400);
  }

  const user = mcpPrincipal(req, authInfo);
  const sessionId = req.headers.get('Mcp-Session-Id') || crypto.randomUUID();
  const extra = { 'Mcp-Session-Id': sessionId };

  if (Array.isArray(bodyData)) {
    if (!bodyData.length) return mcpJson({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Empty batch' } }, 400);
    const out = [];
    for (const msg of bodyData) {
      const r = await handleRpcMessage(msg, req, env, ctx, user, authInfo, mcpSettings);
      if (r !== null) out.push(r);
    }
    if (!out.length) return new Response(null, { status: 202, headers: { ...CORS, ...extra } });
    return mcpJson(out, 200, extra);
  }

  const res = await handleRpcMessage(bodyData, req, env, ctx, user, authInfo, mcpSettings);
  if (res === null) return new Response(null, { status: 202, headers: { ...CORS, ...extra } });
  return mcpJson(res, 200, extra);
}
