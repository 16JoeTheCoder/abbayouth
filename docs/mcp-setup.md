# AbbaYouth XYZ + aboveall Admin MCP Setup

The Cloudflare Worker exposes a Streamable HTTP Model Context Protocol (MCP) server at **`/api/mcp`** (JSON-RPC 2.0, compatible with `2025-03-26` and `2024-11-05`).

## 1. Set the `MCP_API_KEY` Secret

Generate a strong 32+ byte random key and store it as a Cloudflare Worker secret:

```bash
openssl rand -hex 32
npx wrangler secret put MCP_API_KEY
```

*(Never commit `MCP_API_KEY` to git or `wrangler.jsonc`. For local development only, `DEV_MODE=1` allows unauthenticated calls if `MCP_API_KEY` is unset.)*

## 2. Connect Your MCP Client

Paste this into Claude Desktop, Cursor, Antigravity, or any Streamable HTTP MCP client config:

```json
{
  "mcpServers": {
    "abbayouth-admin": {
      "url": "https://abbayouthpluit.com/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_API_KEY_HERE",
        "X-MCP-Actor": "claude-admin"
      }
    }
  }
}
```

## 3. Available Tools (Two-Tier Surface)

### Tier 1 — Low-Token Ergonomic Tools (`dry_run: true` supported on all writes)
- `site_overview` — Compact snapshot of counts, drops, section IDs, content groups, and routes.
- `site_search` — Search across copy, attendees, orders, drops, products, QR short links, and FAQs.
- `shop_catalog` — Drops, products, prices, variants, and stock counts.
- `shop_update_stock` — Set, delta, add, or toggle variant stock by `variant_id` or `(product_slug, size)`.
- `shop_update_product` — Update product name, subtitle, description, price, size guide, active, or sort.
- `shop_delete_product` — Permanently delete a piece and its variants (refuses with 409 if it has sales or orders).
- `shop_rename_variant` — Rename a variant label (up to 60 characters) by `variant_id` or `(product_slug, size)`.
- `shop_update_drop` — Update drop name, state (`draft | published | archived`), `online`, `opens_at`, or copy.
- `content_update` — List or batch-update `c:*` content keys (including all 6 `/aboveall` ESV Bible verses) with full version history & 1-click Undo/Restore in `/admin`.
- `sections_update` — Hide, show, or reorder sections on `/aboveall` (`shop`) or `/ditl` (`home`).
- `page_text_update` — List or update exact text-swap overrides (`t:<file>#<id>`).
- `orders_manage` — List orders and approve, reject, mark collected, or undo collected.
- `registrations_manage` — List/search attendees, edit an attendee, list QR portals, or run `bulk_add` (returns `/b/<token>`).

### Tier 2 — Universal Escape Hatch
- `studio_endpoints` — Machine-readable catalog of every `/api/studio/*` route.
- `studio_call` — Execute `(method, path, body)` directly against `/api/studio/*` (destructive `purge` is strictly blocked).

Every write logs to the `audit` table under `mcp:<X-MCP-Actor>`, busts the isolate cache, and purges the Cloudflare edge cache automatically.
