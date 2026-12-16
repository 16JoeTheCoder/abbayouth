# Log

- 2026-11-17: Repo set up with specs (docs/), build prompt, and empty design/ and fonts/ folders.
- 2026-11-17: Added `media-library/` (32 original JPEGs plus `manifest.json` with default_slot mappings) and self-hosted Archivo Expanded woff2 in `fonts/`.

## Build plan (2026-11-17)

Stack: one Worker (`src/index.js`, plain ES modules, bundled by wrangler) + static assets (`public/`). D1 `ditl`, R2 `ditl-media` (media, proofs, backups), Email Sending binding, Turnstile, Access, Rate Limiting binding, Images binding (server-side resize), cron.

Phases
1. Scaffold: wrangler.jsonc, migrations/0001_init.sql, src/lib (http, auth/Access JWT, sign/HMAC, csv, qr png, email, turnstile), shared pure engines in `public/js/shared/` (form engine, csv, stock maths) imported by both Worker and browser. Unit tests in `test/` (node --test).
2. Event: home (desktop sideways / mobile vertical), register (form engine renderer), pass `/p/<id>.<sig>`, lost-my-QR; APIs.
3. Shop: hub, archive, 4 templates (scroll-zoom, lineup, limited, poster), bag, checkout, order page `/shop/order/<id>.<sig>`, ticket `/o/<id>.<sig>`, find my order, hold banner; APIs; cron.
4. Scanner `/scan`: door + collect, BarcodeDetector + jsQR fallback, offline queue.
5. Studio `/studio`: media, content, theme, sections, attendees, form builder (list + flow + preview + versions), shop (drops, products, orders, on-site sales, CSV import/export), merch table, settings, roles, audit.
6. Seed (scripts/build-seed.mjs → seed/seed.sql, scripts/upload-library.mjs), setup.md, docs/studio-guide.md, QA with Playwright at 390/1440.

Schema (D1): kv (settings/content/theme/sections/slots), media, roles, audit, form_versions, registrations, drops, products, variants (CHECK paid+held+onsite<=total), orders, order_items, onsite_sales.

Content injection: Worker runs HTMLRewriter over static HTML: `[data-c]` text, `[data-m]` images, theme CSS vars, hidden sections removed. Page data for JS goes in `<script type="application/json">` blocks (CSP-safe).

## Progress

- 2026-11-17/18 · Phase 1 done: wrangler.jsonc, migrations/0001_init.sql, src/lib (http, auth, sign, qr, email, store, shop), shared engines (form, csv, export, stock), 24 unit tests passing (`npm test`).
- Phase 2 done: home (sideways desktop / vertical mobile), register (form engine, edit-from-review, sessionStorage, visualViewport), pass (QR level H of signed URL, save image, resend), lost-my-QR, 404, no-access. Screenshots checked at 390 + 1440.
- Phase 3 done: shop hub, archive, 4 templates (scroll-zoom, lineup, limited, poster) with GSAP expo-out, scene contract stub (public/scenes/README.md), bag + checkout, order page (server-timed hold, proof upload), ticket, find my order, hold banner. Verified locally: 6 parallel checkouts on 4 stock → 4 held / 2 refused; cron expiry released holds; approve moved held→paid once.
- Phase 4 done: scanner (/scan) door + collect, BarcodeDetector + jsQR fallback, torch, manual entry (rate-limited), offline queue. Role checks verified (registration role: no names, no studio, no collect).
- Phase 5 done: studio (overview, attendees, form builder with list/flow/versions/preview, photos, text, theme, sections, drops editor, orders, merch table, on-site sales, import/export, settings, roles, activity log). All 16 views load at 390 + 1440 without script errors.
- Phase 6: seed + library upload scripts, restore script, setup.md, docs/studio-guide.md, decision.md. Nightly backup verified locally (JSON + CSV per table in R2).
- Impeccable detector: remaining findings are the brief-pinned effects (glow, halos, hard offset shadows, Helvetica World) and `<img>` tags whose src the Worker fills from slots; intentionally kept.
- QA (two Sonnet agents, API/security + browser E2E at 390/1440): no role, token or stock-integrity holes found (12 parallel checkouts on 4 stock → exactly 4; parallel approve/reject → one winner). Fixed all confirmed findings: abuse limit counted per identifier (not the union), form rollback keeps newer questions as retired, 60-question cap errors instead of truncating, CSV import bounds + duplicate rows + blank max_per_order, GET can't save theme, prototype-key lookups, type coercion, reserved drop slugs, "other" stays selected on error, label-dependent answer re-asked after edit, bag respects max per order, register mobile overflow, discard-draft button, scanner manual-code message, a11y target sizes, hold banner no longer covers the hero button.

## Status (end of build)

Built: everything in docs/build-prompt.md. Tests: `npm test` 24/24. Not done / needs the owner: real logo (DITL text fallback in place), real two-friends photo, venue name in studio → text, Helvetica World web licence, production resources + secrets (setup.md). Known limits: custom drop scenes are a documented contract only (by design); door scans made offline can't be verified until back online.

Next step for the deployment agent: open setup.md and run, in Windows PowerShell in the repo folder: `npm install`.

## v2 (2026-11-21): community home + studio rework, branch `v2-community-studio`

Done
- Migration `0002_v2.sql` (faqs + faq1–4 moved, music, qr + scans, drafts + versions, form column + serve_signups, staff_seen). Seed: dk1–dk7 photos, home slots, serve form.
- Routes: `/` home, `/ditl`, `/register` (+301 from `/ditl/register`), `/serve`, `/q/:slug` (302 + waitUntil log), `/music/:id` (range), sitemap/robots, `/studio/preview/:page`.
- Home (`ay.html`, `home.css`, `ay.js`, `music.js`): board-exact desktop with spine + menu panel; designed phone layout with bottom bar; spotlight rAF (520 / 120 px/s); lookbook drift with live stock; elastic wordmark; reduced motion everywhere.
- Studio rebuilt (`app.js`, `v-*.js`, `studio.css`): both themes, search, dashboard, pages editor (drafts/publish/undo/versions/live preview), photos & music, QR, orders, drops & stock, sales, people, activity, settings. v1 drop editor, merch table, import and form builder kept and restyled.
- Phone field + server validation (E.164), autolink (phone/email/URL), case kept.
- Tests: 48 passing (`npm test`), incl. QR redirects/counting, role-filtered search, phone, drafts/undo, migration, sales/stock.
- Docs: `docs/newsetup.md` (delta), `setup.md` (full, incl. Firebase §16), `docs/studio-guide.md`, `decision.md`, `PRODUCT.md`, `DESIGN.md`.

Known limits / for the owner
- Replace `[bracketed]` placeholders in Studio › Pages › Home (service time, venue, street, commitments, third merch piece) and add real model shots for the lookbook.
- Logo slot for the DITL wordmark is still empty (v1 text fallback).
- Helvetica World web licence to confirm.

Next step (deployment agent): follow `docs/newsetup.md` from §1, in Windows PowerShell in the repo folder.
- 2026-12-15: TGBTG drop 01. Migration 0004 (products.slug, drop + 7 products, colour/size variants, IDR prices, draft, 0 stock). New image-led shop hub and 7 unique item pages, archive removed, new round logo site-wide, nav = bag/merch/register, approved home design ported, bag shows thumbnails, home and shop share the bag. Checked locally (wrangler dev + local D1) at 1440x900, 390x844, 360x740: add to bag, checkout hold, order page, Studio orders and price edits.
- 2026-12-15 (overnight): TGBTG open in person. Migration 0005 (publish, online off, tees merged into one 3-print tee, descriptions). Six unique item pages (GSAP + ScrollTrigger + SplitText/Flip/Draggable/MotionPath/CustomEase + Lenis, all reversible, reduced motion static). /shop price list and "how to get it" (in person / DITL booth). Shared home menu + mini DITL countdown. Home de-crowded for laptops. Studio three-pane shop editor with live preview, stock grid, published and online switches. Tests: 54 passing. Checked locally at 1366x768, 1440x900, 390x844, 360x740: no errors, no sideways scroll.
- 2026-12-16: PR 7. Speed (home on a throttled phone 2.6 s → 0.67 s load, 0.6 s first paint), Merch admin (drop cards, piece editor, in-stock toggles, Settings › Shop switches, migration 0006), phone home with native scroll and merch/register in the top bar, same footer everywhere, oval footer logo, AY favicon, aboveall naming, SEO (JSON-LD, sitemap, titles), Ctrl+K words editor with live preview. Fixed scripts loading twice under `?v=`. Tests: 62 passing. Checked locally at 1440x900 and 390x844: no errors, no broken images, no sideways scroll; page weight budget `npm run budget` passes.
