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
