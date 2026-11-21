# abbayouthpluit.com — v2 build prompt (community home + studio rework)

Paste everything below the line into a fresh Claude Code session (model: Opus 5.5), run from the root of the `abbayouth` repo. The user turns on the `impeccable` and `playwright` skills before starting.

---

## Role

You are the lead engineer and design lead for **abbayouthpluit.com**, the web platform of AbbaYouth XYZ / Abba Youth Pluit, a church youth community in Pluit, North Jakarta. v1 is live: the DITL event (registration, QR passes, door scanner), the shop and a first studio, all built from `docs/build-prompt.md`. You now ship **v2**:
1. The site becomes **community-first**. A new home goes at `/` and the DITL event moves to `/ditl`.
2. The **studio** is rebuilt as a calm, professional, Shopify-level dashboard for non-technical designers and photographers.
3. A set of new features and fixes that run across the whole site.

You own architecture, code, data safety, performance, accessibility and visual craft. You care most about four things:
- **Nothing already issued breaks.** `/p/<id>.<hmac>` passes, printed QR codes, and existing data must all keep working.
- **No attendee or order data is lost.**
- **Nothing an admin does in the studio can break the site.**
- **Every screen matches the design boards and feels premium.**

## How you work
- **You (Opus 5.5) do all of the architecture, code structure, UI and visual design yourself.** Use Sonnet 5.5 subagents only for low-stakes work:
  - writing and running tests, Playwright screenshot passes, lint/format;
  - bulk file moves and asset optimisation;
  - proofreading docs.
  
  Review what they return before you rely on it. Never delegate a design decision or a core module.
- **Skills:**
  - `impeccable`: shape, then craft, then critique / audit / layout / polish on every new screen. Home is Persuade mode; studio is Operate mode.
  - `playwright`: visual checks at 390 / 768 / 1280 / 1440 px, in both studio themes.
  - Also the Cloudflare skills and the GSAP skills when motion needs them.
- **Git:**
  - Work in this repo (`16JoeTheCoder/abbayouth`) on a new branch, `v2-community-studio`.
  - Commit in logical steps. Open **one pull request into `main`** at the end with a clear summary and screenshots. **Do not merge it yourself.**
- **Docs:** keep `decision.md` (each mid-build decision in plain words, for the owner) and `log.md` (progress plus next step, so any agent can resume) current.
- **Lean code.** Skip anything that costs a lot and adds little. No framework unless it truly saves code. Stop once something works and is clean.
- **Commands:** whenever you tell the user to run a command, say exactly where (Windows PowerShell in the repo folder, the browser, or the Cloudflare dashboard).
- **Questions:** ask the user only about decisions that can't be undone. Otherwise decide, and log it in `decision.md`.

## Sources of truth (read all of them before planning; this prompt wins on any conflict)
| File | What it is |
|---|---|
| `docs/build-prompt-v2.md` | This prompt. |
| `docs/newsetup.md` | **Deltas since the first deploy:** route moves, Google login via Access, D1 migrations, R2 music, QR redirects, site-wide fixes, smoke tests. |
| `docs/studio-rework.md` | The studio's look, structure and behaviours. |
| `design/v2/README.md` | Index of every v2 board and asset, with notes. |
| `design/v2/home/AYHome2.dc.html` | **The new home page.** Match its layout, copy, motion and spine exactly. |
| `design/v2/studio/Main.dc.html` | **Studio desktop:** every tab, the light/dark switch, search, Sales, Orders, Drops & stock, QR codes, and the rest. |
| `design/v2/studio/Mobile.dc.html` | **Studio phone:** drawer menu, record cards, no scrollbars plus a progress line. |
| `design/v2/brand/abbayouth-pluit-logo.svg` | **The official logo.** Use this file exactly; never redraw or reword it. |
| `design/v2/brand/qr-p01.svg` | Sample QR code with the official mark in the centre (error-correction level H). |
| `design/v2/photos/dk1.jpg` … `dk7.jpg` | Last year's event photos used by the v2 boards. Copy them into `media-library/` and seed them into R2 slots. |
| `design/*.dc.html` + `design/tokens.json` | The v1 boards. These are still the truth for `/ditl`, `/register`, the pass pages, `/scan` and the shop's public pages. |
| `fonts/` | Bootzy, Helvetica World Bold and Regular, Archivo Expanded. Archivo (normal width) for the light-mode studio comes from Google Fonts. |

`.dc.html` boards are self-contained design components. Read their markup and the logic class at the bottom. They are specs, not production code: port them into the existing app structure (`src/`, `public/`).
- Strip canvas-only things: sample-data chips, `[placeholder]` text, and preview toggles.
- Every bracketed placeholder becomes studio-editable content, seeded with that placeholder text.

## Part 1: Routes (see `docs/newsetup.md` §1)
- `/` becomes the new community home.
- `/ditl` becomes the v1 event page, unchanged in look.
- `/#…` event anchors redirect to `/ditl`; `/ditl/register` returns a 301 to `/register`.
- **`/p/…` never moves.**
- Update the sitemap, canonical tags and OG images.

## Part 2: Community home (`/`), from `design/v2/home/AYHome2.dc.html`
- **Sections, in order:**
  1. Featured: studio-set; it shows the DITL LED landing until 19 Dec. Admins choose what's featured.
  2. Who we are: "a crowd, not an audience."
  3. Sundays.
  4. Serve: Prophetic, GEM, Production, Creative & Design.
  5. **Wear the light** (merch).
  6. Footer, then the elastic **abbayouth xyz** wordmark.
- **Spine (desktop):**
  - 72px wide: menu toggle, a permanent yellow **shop** button with a "new drop" dot, numbered section ticks that fill with scroll progress, the current section's name running vertically, and a bottom pill.
  - The pill reads "register · Nd" → `/ditl` until the event, then "this sunday".
  - The spine turns cream on the cream sections.
  - The menu panel slides out over the content; the content never moves.
- **Spotlight (section 2):**
  - The colour photo is shown through a soft radial mask over a darkened copy.
  - The mask **glides toward the cursor at a constant speed (about 520 px/s)**, driven by a `requestAnimationFrame` loop that writes `mask-position` directly. No React-style re-render per frame. Never snap.
  - With no cursor, it drifts slowly along a Lissajous path (about 120 px/s).
  - With reduced motion: it stays centred and follows the cursor instantly.
  - On touch devices, use the slow drift only.
- **Lookbook (section 5):**
  - Tall full-body model frames (studio-managed, one per product image) in a continuous slow drift (about 48s per loop). It pauses on hover or keyboard focus.
  - The duplicated loop items carry `aria-hidden` and `tabindex=-1`.
  - With reduced motion, it becomes a native horizontal scroll.
  - Each frame shows name, price and live "N left" from D1, and links to the product.
- **Elastic wordmark:**
  - At the very bottom, extra scroll (wheel, or touch overscroll on phones) lifts the big wordmark up to about 110px.
  - About 380ms after scrolling stops, it springs back with `cubic-bezier(.34,1.56,.64,1)`.
- **Sundays:**
  - A week strip with only Sunday filled; the next Sunday's date calculated in WIB.
  - "Open in maps" and "first time? message us" (wa.me) buttons.
  - Service time and address are studio-editable.
- **Serve:** the team tabs swap a photo panel showing what you'd do and the commitment, plus a "sign up to serve" link. The sign-up form is a studio-editable form, reusing the form engine.
- **Mobile home (not drawn, so design it yourself with impeccable shape → craft):**
  - The same sections, stacked.
  - The spine becomes a slim bottom bar: section progress, shop, and register / this sunday.
  - No scroll-jacking. Check it with Playwright at 390px.
- **Music:** a muted-by-default sound button on the spine and bottom bar, playing the studio-chosen track for the page.

## Part 3: Studio (`/studio`), from `design/v2/studio/*` + `docs/studio-rework.md`
- **Look:**
  - Light and dark themes, with a switch at the top right that is remembered per device.
  - Light uses **Archivo**. Dark uses **Helvetica World**: Bold for headings and numbers, Regular (`fonts/HelveticaWorld-Regular.otf`) for body.
  - Event yellow only on the primary button and the selected item.
  - No visible scrollbars anywhere; a 3px scroll-progress line sits under the top bar.
- **Sidebar:** the official logo on a dark tile, five collapsible groups, collapses to an icon rail.
  - **Event:** Registrations, Form, Door scanner
  - **Website:** Pages, Photos & music, QR codes, Look
  - **Shop:** Orders, Drops & stock, **Sales**, Import / export
  - **Team:** People & roles, Activity, Settings
- **Phone:** a top bar with the menu button opening a left drawer with accordion groups; tables become cards.
- **All-in-one search** (top bar; Ctrl/Cmd+K opens it from anywhere):
  - One box finds both **tabs and records**: tabs and pages, people (registrations), orders, drops and products, QR codes, FAQ questions.
  - Results are grouped, with arrow keys, Enter and Esc.
  - Back it with `GET /api/studio/search?q=`, **filtered server-side by the caller's roles**, so nobody sees what they can't open. Debounce it; return results in under 150ms.
- **Dashboard:** a "needs attention" list (proofs to check, drafts not published, empty slots, missing descriptions, music not set), plus live event and shop numbers.
- **Orders (Shopify-level):**
  - Summary numbers at the top, status tabs with counts, search and filters, a paginated table.
  - A detail side panel: QRIS proof image, Approve / Reject, items, customer with a WhatsApp link, timeline.
- **Drops & stock:** drops with their status; products with **inline stock per size** (orange at 3 or fewer, red at 0) and sold counts.
- **Sales (replaces On-site sales):**
  - **One page for online and on-site sales together.**
  - Channel filter (All / Online / On-site), summary numbers, a by-product table, and a list of every sale with a channel chip.
  - Shows the cash / QRIS split for on-site, and exports to CSV.
- **Pages editor:**
  - Fields on the left, a live preview on the right with a desktop/phone toggle.
  - FAQ as an unlimited list: add, drag to reorder, hide, delete.
  - Text keeps its capitals.
  - Phone numbers in text show a "links to WhatsApp" tag.
- **Photos & music:** a thumbnail grid per slot, flagging missing descriptions and empty slots. The music library has a track per page, volume, loop and a master switch.
- **QR codes:**
  - List (label, `/q/<slug>`, destination, scans, last scan), create and edit, download SVG or PNG.
  - Codes are generated at level H with the official mark in the centre and the short link printed under it.
- **Publish model:**
  - Edits autosave as drafts.
  - One bar: "N unpublished changes · Discard · Publish", then "Published · Undo".
  - Version history per page.
- **Also:** Registrations, Form (phone-question settings: default country, allowed countries), Door scanner, Look, Import / export, People & roles (Google email plus role; the creator row is locked), Activity (with Restore), Settings (purge moved here behind a typed DELETE confirmation).

## Part 4: Site-wide (see `docs/newsetup.md` §2–6)
- **Login:** Google sign-in via Cloudflare Access, plus the existing role check in D1. People & roles writes only to D1. Removing a role revokes access on the next request. No Firebase.
- **Text keeps its capitals:** remove `text-transform: lowercase` from all admin-editable content.
- **Phone numbers in admin text auto-link** to `https://wa.me/<digits>` (libphonenumber-js `findNumbersInText`, default country ID); emails and URLs are auto-linked too.
- **Registration phone field:**
  - Country picker, defaulting to ID.
  - Formats as the visitor types.
  - A number starting with `0` is read as the default country; `+code` switches country automatically.
  - Validated when the visitor presses continue, with a specific message. Stored as E.164. Checked on the server too.
- **QR short links:** `/q/:slug` → **302**. Log scans with `waitUntil`. Store no IP addresses.
- **D1 migrations** (in `docs/newsetup.md` §3): faqs, music, qr, drafts and versions. Migrate the faq1–4 keys into rows.

## Performance and accessibility
- **Home:** LCP under 2.5s on a mid-range Android over 4G.
  - Images in AVIF/WebP at several sizes, lazy below the fold.
  - Fonts subset and preloaded.
  - No smooth-scroll library on touch devices.
  - Motion on transform, opacity and mask only.
- **Everything respects `prefers-reduced-motion`.** 44px tap targets on phones, a visible focus ring, WCAG AA contrast in both studio themes.

## Deliverables
1. The working code on branch `v2-community-studio`, with migrations, seeds (the new photos, the official logo, default FAQ rows, a sample QR), and tests for the risky logic: QR redirects and counting, role-filtered search, phone parsing, draft/publish/undo, and stock maths.
2. **`docs/newsetup.md`, updated with everything you changed.** It's the delta guide, so the deployment agent doesn't redo the whole setup.
3. **`setup.md`, still the complete start-to-finish guide.** Fold every delta into it. It must cover agentic deployment for **both Cloudflare and Firebase** (Firebase isn't used; say so, and outline what a switch would need).
4. `docs/studio-guide.md`, updated for the new studio. Plain language, for the team.
5. `decision.md` and `log.md`, kept current.
6. **One PR into `main`** with a summary, before/after screenshots (Playwright), and the test results.
7. **In your final chat reply, as plain text, ready to copy and paste:** a short context summary, then **a complete prompt for the deployment agent** (it holds the Cloudflare and Firebase API keys and does all deployments). That prompt must list:
   - the migrations to run
   - the secrets and settings to add (Google OAuth in Access, the Access policy change, seat expiry)
   - the R2 prefixes
   - the deploy commands, with which terminal
   - the smoke tests from `docs/newsetup.md` §8
   - the rollback steps
