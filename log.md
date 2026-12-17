# ABBAYOUTH + ABOVEALL — V3 Multi-Phase Execution Ledger

Baseline: `node v22.24.0`, commit `2eb01c1`, `npm test` 62/62 pass (386ms).
Scripture override active: **ESV** (English Standard Version) for all 6 `/aboveall` verses.

---

## Phase 0 — Boot & Ledger
- [x] Verify `node -v` >= 22.5 (`v22.24.0`)
- [x] Confirm green baseline (`npm test`: 62 pass, 0 fail)
- [x] Create `log.md` with Phases 1–4 and exit gates
- [x] Route & load `moduskill` design skills (`brand-identity`, `gsap-performance`, `gsap-scrolltrigger`, editorial/mobile design skills)

---

## Phase 1 — Brand Icons + `/shop` → `/aboveall` + `/studio` → `/admin`
- [x] Fix AbbaYouth logo & favicons (`public/favicon.svg` 449B <600B, `scripts/build-brand.mjs`, devDeps `@resvg/resvg-js` + `sharp`, generated `favicon.ico` 3.3KB, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `maskable-512.png` with 20% safe-zone, `ay-logo-{128,256,512}.webp`, `aboveall-logo.webp` 584x182 22KB, `aboveall-favicon.svg` 569B, `aboveall-favicon-192.png`, deleted duplicate `public/assets/brand/apple-touch-icon.png`)
- [x] Canonicalize `/aboveall` & 301 redirect `/shop` & `/shop/*` preserving subpath+query (never `/api/shop/*`); updated every non-API `/shop` reference across `src/`, `public/`, `scripts/`, `test/`
- [x] Canonicalize `/admin` & 301 redirect `/studio` & `/studio/*`; aliased `/api/admin/*` alongside `/api/studio/*` with dynamic prefix slicing (`p.startsWith('/api/admin/') ? 11 : 12`) and `edgePurge()`
- [x] **GATE:** `/shop` sweep matches ONLY `/api/shop/` and explicit `301` redirect rule in `src/index.js:105`
- [x] **GATE:** `npm test` — 62 pass, 0 fail (250ms)
- [x] Atomic git commit

---

## Phase 2 — `/aboveall` Standalone Identity, 6-Chapter ESV Scripture Arc & Admin Section Controls
- [x] Brand separation (`brand: 'ay' | 'aboveall'` in `src/render.js`, standalone `aboveall` header/footer across `shop.html`, 6 `tg/*.html`, `bag/find/order/item/ticket/drop-*.html`, Home nav `aboveall` pill & `enter aboveall →` CTA)
- [x] 6-Chapter **ESV** Scripture Storytelling Arc (`v-exalted` Phil 2:9, `v-center` Col 1:17, `v-salt` Col 4:6, `v-deeds` Matt 5:16, `v-ready` Prov 21:31, `v-glory` 1 Cor 10:31) with 35mm film-frame chrome, GPU-only GSAP + `matchMedia` + `SplitText`, first-visit skippable curtain, desktop-only Lenis + scroll progress bar, direct-flash shutter pop; WCAG AA verified via `moduskill` `design-kit__design_contrast_audit` (4.72:1–19.18:1)
- [x] Admin Hide/Show, Reorder & Live Edit wiring (`src/defaults.js` `PAGE_OF`, `SECTIONS.shop`, 24 ESV `CONTENT` keys, `data-section`, `data-c-plain`, SSR `style="order:..."`, pre-GSAP DOM reorder + null guards, `studio-v2.js` `sections` payload + `v-site.js` Sections fieldset)
- [x] **GATE:** Local `wrangler dev` + `npm run budget`: `/` 132 KB, `/aboveall` 335 KB, `/aboveall/tgbtg/tee` 252 KB, `/ditl` 148 KB (all <420 KB)
- [x] **GATE:** Hiding `v-salt` via `PUT /api/admin/sections/shop` cleanly removed `id="v-salt"` (`count: 0`) and restored cleanly (`count: 1`)
- [x] **GATE:** `npm test` — 62 pass, 0 fail
- [x] Atomic git commit

---

## Phase 3 — Instant Phone-First QR Portal (`/b/<token>`) + Shared Cloudflare Access Admin Editing
- [x] Shared Cloudflare Access cookie auth in `src/lib/auth.js` (`Cf-Access-Jwt-Assertion` → `CF_Authorization` cookie fallback with `decodeURIComponent` + RS256 JWKS verification)
- [x] Schema `migrations/0007_bulk_qr_batches.sql`, hyphen-only `b-${randomId(10)}` token safety, updated `bulkAdd()` (returning `batchId`, `portalUrl`, `GET /api/studio/attendees/batches`) & clean single-link `bulkPassEmail()` (zero PNG attachments)
- [x] Phone-first QR portal (`public/_pages/batch.html`, `public/css/batch.css`, `public/js/batch.js`, `src/routes/batch.js`) with sticky search, 1-tap 1080×1440 branded `<canvas>` Save QR Image, strict PII hygiene, Admin Mode bar, pure-JS uncompressed `.zip` export, CRUD + revoke endpoints, Studio UI updates in `v-event.js` (batch label + portal result dialog + QR Portals drawer)
- [x] **GATE:** `test/batch-portal.test.js` passes (TOKEN regex, zero PII leak, 401 unauth / 403 non-bulk, real RS256 `CF_Authorization` cookie admin CRUD & revoke)
- [x] **GATE:** `npm test` — 63 pass, 0 fail (297ms)
- [x] Atomic git commit

---

## Phase 4 — Two-Tier "Blind-Proof" Admin MCP (`/api/mcp`) + Final Audit
- [x] Streamable HTTP MCP transport (`src/routes/mcp.js`, mounted before `sameOrigin` in `src/index.js`, CORS, JSON-RPC 2.0 `2025-03-26` & `2024-11-05`, constant-time Bearer `MCP_API_KEY` + `DEV_MODE=1` fallback, audit `mcp:<actor>` + `bust()` + `edgePurge()`)
- [x] Tier 1 (11 ergonomic tools with `dry_run` + fuzzy hints: `site_overview`, `site_search`, `shop_catalog`, `shop_update_stock`, `shop_update_product`, `shop_update_drop`, `content_update` via `cleanValue`+`publishChanges`, `sections_update`, `page_text_update`, `orders_manage`, `registrations_manage`) + Tier 2 (`studio_endpoints` + `studio_call` strictly blocking `purge`) + `docs/mcp-setup.md`
- [x] Universal GSAP + Lenis smooth scrolling across all frontend UI (`public/js/motion-boot.js`, `ay-home.js`, `tgbtg-hub.js`, `tg/kit.js`, `batch.js`, `shop-common.js`) + visual polish fixes (`.sorted` block-flow pre-pin fix, `.v-quote` descender headroom, seamless `#FFFC00` QR card box)
- [x] `test/mcp.test.js` passing all assertions
- [x] **GATE:** `npm test` — 65 pass, 0 fail (360ms); `npm run budget` — `/` 133 KB, `/aboveall` 337 KB, `/aboveall/tgbtg/tee` 252 KB, `/ditl` 148 KB (all <420 KB)
- [x] **GATE:** Live `wrangler dev` + Playwright visual self-audit at `1440×900` & `390×844` across `/`, `/aboveall`, `/aboveall/tgbtg/tee`, `/b/<token>` (public & admin views), `/admin#/pages/shop` — 0 console errors, 0 broken images, 0px overflow, `gsap=true lenis=true` on all frontend routes, brand favicons verified, MCP live SSR `content_update` & `sections_update` verified
- [x] Finalize `log.md` & atomic git commit

---

## Phase 5 — MCP Admin Console + Bulk Add UI + Delete Sizes/Drops
- [x] D1 migration `migrations/0008_mcp_admin.sql` (`mcp_keys` + `mcp_logs` + `mcp_logs_at` index) applied locally (`wrangler d1 migrations apply DB --local`)
- [x] `src/routes/mcp.js`: `kv` runtime toggles (`set:mcp_enabled` def `true`, `set:mcp_read_only` def `false`, `set:mcp_allow_studio_call` def `true`, returning `503` when disabled), SHA-256 D1 key Bearer auth (`mcp_keys` with async `last_used_at`/`use_count` bump + `env.MCP_API_KEY` fallback), `read` scope & `mcp_read_only` enforcement (blocking writes while allowing `dry_run: true`), `mcp_allow_studio_call` enforcement, and async `mcp_logs` recording on every `tools/call`
- [x] `src/routes/studio.js`: Admin MCP API (`GET /mcp/overview` omitting `key_hash`, `PUT /mcp/settings`, `POST /mcp/keys` minting `ay_mcp_<32chars>` + copy-ready MCP JSON config, `POST /mcp/keys/:id/revoke`, all gated by `can(user,'settings')`)
- [x] `public/js/studio/v-mcp.js` + `public/js/studio/app.js`: Team › `MCP` sidebar tab & `/admin#/mcp` Console with 4-cell 24h/7d KPI strip, 3 live toggle switches, key mint/revoke table with 1-click Copy Config, and filterable recent calls log
- [x] `public/js/studio/v-event.js`: Upgraded Bulk Add modal (`display:flex; flex-direction:column; max-height:85vh; padding:0; outline:none`, sticky header, scrollable body, sticky footer with `Cancel` + `Review & Register N`), 2-column Batch label + Shared delivery email row, WhatsApp numbering/bullet stripping Quick Paste with auto-applied default community, compact 1-line attendee rows + live `N ready / M missing` badge
- [x] `src/routes/studio.js` + `public/js/studio/{shop,v-shop,v-shopedit}.js`: `DELETE /api/studio/variants/:id` (409 `"has existing sales — set stock to 0 instead"` if in `order_items`/`onsite_sales`, else delete + `refreshSoldOut()` + `audit` + `edgePurge()`), `DELETE /api/studio/drops/:id` (409 `"drop has orders — archive it instead"` if any variant has sales, else atomic `DB.batch()` delete variants → products → drop + `audit` + `edgePurge()`), and confirm-gated Delete buttons across Merch UI showing `409` messages cleanly in toast
- [x] **GATE:** `npm test` — 67 pass, 0 fail (320ms), covering D1 key auth/usage, `mcp_logs`, `read` scope, `mcp_read_only`, `allow_studio_call`, revoke `401`, disabled `503`, and variant/drop clean delete + `409` sales/order guards
- [x] **GATE:** Live `wrangler dev` + Playwright visual audit at `1440×900` & `390×844` on `/admin#/mcp`, Bulk Add modal (18 WhatsApp-pasted rows, 2-col metadata, sticky footer visible, `0px` overflow), and Merch delete controls — 0 console/page errors, 0px overflow
- [x] Atomic git commit
