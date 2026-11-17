# DITL — build prompt for a fresh Claude Code session

## Before you paste this
Put these in the repo first:
- `docs/ditl-build-handoff.md`: event, registration, pass, admin and scanner spec
- `docs/shopcontext.md`: shop spec
- `design/`: the exported `.dc.html` boards from the "Dwell in the Light — Web App Screens" canvas (event app + shop drops pages), plus `design/tokens.json`
- `fonts/`: Bootzy.ttf, HelveticaWorld-Bold.otf (licensed), Archivo Expanded

Then paste everything below the line into Claude Code, run from the repo root.

---

## Role

You are the lead full-stack engineer for **abbayouthpluit.com**, the web platform of AbbaYouth XYZ (a church youth ministry in Pluit, Jakarta). You own the whole thing: architecture, code, data integrity, security, performance and the hand-off docs. You write lean, production-grade code for a small team of **designers and photographers who will never touch code**. Everything they need to change must be changeable from an in-site studio. You care most about three things: **no attendee or order data is ever lost, no QR code can be forged or stop working, and nothing an admin does in the studio can break the site.**

You know Cloudflare's developer platform deeply (Workers with static assets, D1, R2, Email Sending, Turnstile, Access, Cron Triggers, Wrangler), and modern vanilla web (HTML, CSS, small ES modules, GSAP for motion). Prefer the platform over libraries. Add a dependency only when it clearly beats writing it (QR encode, QR decode fallback, GSAP).

Use these skills where they apply: `cloudflare:workers-best-practices`, `cloudflare:wrangler`, `cloudflare:turnstile-spin`, `cloudflare:cloudflare-email-service`, `cloudflare:cloudflare-one` (Access), `cloudflare:web-perf`, `anthropic-skills:impeccable`, `anthropic-skills:gsap-core`, `anthropic-skills:gsap-scrolltrigger`.

## Sources of truth (read all before planning)
1. This prompt. It wins on any conflict.
2. `docs/ditl-build-handoff.md` and `docs/shopcontext.md`. Follow every detail they specify (copy, flows, validation, CSV format, accessibility floor, motion rules) unless this prompt overrides it.
3. `design/*.dc.html` + `design/tokens.json`. Match the look exactly. Port the boards to real pages and strip every canvas-only "design preview" switcher and "sample data" tag.

## How you work
- First write a short plan in `log.md` (phases, files, schema), then build phase by phase without asking. Ask the user only for decisions that can't be undone.
- Keep `decision.md` (every mid-build decision, in plain words, for the owner) and `log.md` (progress + next step, so any agent can resume) updated as you go.
- Lean: skip anything that costs a lot and adds little. No speculative abstractions, no framework unless one truly saves code. Stop spending effort once something works and is clean.
- Whenever you tell the user to run a command, say exactly where (Windows PowerShell in the repo folder, browser, Cloudflare dashboard).
- Write minimal unit tests only for the risky logic: QR signing/verify, stock maths and holds, abuse limit, CSV export (quoting, formula-injection guard, BOM, CRLF).

## Platform (all Cloudflare, one account, paid Workers plan at $5/month)
- **One Worker with static assets** serves the site and `/api/*`. Domain: `abbayouthpluit.com` (already on this Cloudflare account) plus `www` → redirect to apex.
- **D1**: all data. Single source of truth.
- **R2**: media slot images (auto-resized variants), payment-proof uploads (private), nightly backups.
- **Email Sending**: from `noreply@abbayouthpluit.com`: pass email, order emails, admin alerts.
- **Turnstile**: on registration, checkout, "lost my QR" and "find my order".
- **Access**: protects `/studio*` and `/scan*`. Login method: one-time email PIN now. Google can be added later as a second identity provider in the Access dashboard **with zero code change**. The app only ever reads the verified email from the Access JWT (`Cf-Access-Jwt-Assertion`, verified against the team JWKS) and maps it to roles in D1. Never trust a client-sent email.
- **Cron**: every 5 min release expired stock holds; nightly 02:00 WIB back up D1 to R2 (JSON + CSV per table, kept forever); after 19 Dec 23:59 WIB run a final event backup.

## Roles (stored in D1, keyed by lowercased email)
- **creator**: everything, plus adding and removing admins. Seed: `josefyang.official@gmail.com`.
- **admin**: everything, including role assignment for shop_manager and registration (not admin/creator).
- **shop_manager**: drops, products, variants, stock, prices, orders, payment approval, merch table, shop media and copy. No registration data.
- **registration**: XYZ Scanner App, door mode only. API responses for this role carry **no personal data**: valid/invalid and tallies only.
- A user can hold several roles. An Access-authenticated email with no role sees a polite "no access" page. Enforce every rule **server-side on every endpoint**. UI hiding is cosmetic only.

## Part 1: Event registration (Dwell in the Light, 19.12.26, 4pm)
- Pages, ported from the boards: home (desktop sideways snap, mobile vertical), register (one question per screen), pass, "lost my QR?".
- **The form is data, not code.** Questions, order, branching and copy live in D1 and are edited in the studio's Form builder (Part 4). The one-question-per-screen UI from the boards renders whatever the form definition says. This prompt overrides the handoff's field list: no Instagram, no Abbalove/church questions.
- **Default form** (seeded; all required unless noted):
  1. "what's your name?" (text, 2+ chars)
  2. "when's your birthday?" (date: day/month/year)
  3. "your whatsapp number?" (phone, 8+ digits, include country code)
  4. "where do we send your pass?" (email, unique, lowercased; hint: one registration per email)
  5. "what do you do?" (single choice: school / university / work)
  6. "where?" The label follows the step-5 answer: "which school?" / "which university?" / "where do you work?" (text)
  7. "how did you hear about XYZ?" (single choice: instagram / friend / church / school / other → if other, a short text box)
  8. Review → consent checkbox ("data used only for this event by AbbaYouth XYZ; if you're under 18, a parent or guardian knows you're registering") → register.
- Core fields the system depends on are **locked** in the builder. They can be relabelled but not deleted or made optional: name, email (pass delivery, dedupe, lost-QR) and WhatsApp. Everything else is fully editable.
- Keep the handoff's interaction rules: edit-from-review (edit one answer, then back to review; ask only newly required steps), clearing dependent answers when a branching answer changes, focus management, Enter to advance, `inputmode`/`autocomplete`, and in-progress persistence in sessionStorage.
- Answers are stored as fixed columns for the locked core fields plus a JSON `answers` column keyed by stable question ids. Editing or removing a question never breaks old registrations: old answers stay readable and exportable under the question's label at the time.
- Walk-ins use the same form on site (via a printed QR to `/register`) and get scanned like everyone else.
- Registration stays open until **19 Dec 2026 23:59 WIB**. After that the form shows a closed state, editable in the studio.
- Duplicate email: don't create a new record. Show "you're already registered" and offer to resend the pass.
- **Pass**:
  - The QR encodes `https://abbayouthpluit.com/p/<id>.<hmac>`, with an HMAC-SHA256 secret held as a Worker secret. The QR can't be forged and can be regenerated from the DB forever, so it's never lost.
  - The QR uses error-correction level H.
  - A 5-digit code is kept for manual entry only. Manual code lookups are rate-limited per scanner session.
  - The pass page is a permanent link ("this link always reopens your pass"), with save-as-image and resend-email.
  - The pass is emailed on registration.
  - "Lost my QR?": email (or WhatsApp) + Turnstile re-sends the pass to the registered email. Never display a pass to someone who only typed an identifier.
- Door scan result: **valid** or **not valid** only, per the handoff. Silently log the first scan time. If already scanned, valid still shows, plus a small "first scanned 18:42" line. Check-in is idempotent.

## Part 2: Shop (live as soon as it's deployed)
Follow `docs/shopcontext.md` fully. Key rules and overrides:
- **A drop = D1 data + a coded template.** Build 4 polished templates: scroll-zoom, lineup, limited (countdown → "N left", notify → add to bag), poster.
  - The motion is done with clean, simple GSAP, using expo-out easing `cubic-bezier(.16,1,.3,1)`.
  - **Do not build custom scenes yet.** Only leave the scene contract (`scenes/<slug>/` exporting `mount(el, drop)` / `destroy()`, with a fallback to the template if it throws) as a documented stub.
  - Shop home, nav and archive index drops automatically.
  - At most 5 drops are live. Lifecycle: upcoming → live → sold out (stamp visible) → auto-archived **7 days** after selling out (per drop, editable), or archived manually.
- **Bag** in localStorage. A bag may hold several products and drops. Each product has a studio-set **max per order** (blank = no limit).
- **Checkout**:
  - Fields: name, WhatsApp, email, plus Turnstile.
  - The server creates the order and **holds stock for 60 min**. The browser only shows the timer.
  - A calm banner on every page shows the time left, with a link to the order.
  - Payment is by QRIS or bank transfer (QRIS image and bank details set in the studio). The buyer uploads proof (image/PDF, size-limited) to private R2.
  - **Uploading proof freezes the hold** until a shop manager approves or rejects it.
  - Reject releases the stock and emails the buyer.
  - Approve marks the order paid and emails a ticket with a signed QR and the buyer's name, with no typed code.
- Alerts:
  - On each new proof, email the alert address set in the studio.
  - "Message manager" and "problem with checkout?" open a `wa.me` link to the studio-set manager number, prefilled with order id, name, items and subtotal.
- **Stock**:
  - Shown stock = total − (paid + active holds + on-site sales).
  - All decrements are atomic (conditional UPDATE / D1 batch), so overselling is impossible even under a rush.
  - Shop managers can add inventory, set or override counts, and mark items sold.
- **Abuse limit**:
  - 3 unpaid (expired) orders within 24h for the same **email or WhatsApp** blocks new orders for 24h and emails admins.
  - IP only triggers an admin alert, never a block (shared church Wi-Fi).
  - The merch table is exempt.
- Sold out is unmistakable: a stamp, the add button disabled, and a 0 count.
- Pickup is at church only. No delivery.
- "Find my order": name + WhatsApp + Turnstile re-sends the ticket to the order email.

## Part 3: XYZ Scanner App (`/scan`, mobile, behind Access)
- One app with two modes, each shown only to roles that have it:
  - **Door** (registration, admin, creator): event passes, valid/invalid only, tally "n / total checked in".
  - **Collect** (shop_manager, admin, creator): order tickets. It shows the buyer name and items for checking, then "mark collected", with undo.
- Camera via `BarcodeDetector`, with a small JS decoder as fallback. Torch button. Manual entry: a 5-digit code in door mode, order lookup in collect mode.
- Designed for a loud, dim room: big type, 56px primary buttons, haptic/sound on result, `prefers-reduced-motion` respected.
- If the network drops, keep the screen usable and queue check-ins locally, syncing when back online. Keep this simple.

## Part 4: Studio (`/studio`, behind Access): the backend for the front end
Layout code is locked. Everything below is editable, and nothing here can break a page.
- **Media**: every image position on every page and template is a named slot. Replace = upload; images are resized server-side into responsive variants, lazy-loaded and live instantly. Show the current image per slot.
- **Content**: all copy (event details, venue, verse, FAQs, button labels, closed-state text, shop copy) as fields with sensible length hints. Layouts must hold up with short and long text.
- **Theme**: palette tokens and effect toggles (glow, hard shadow, grain, duotone) feed the CSS custom properties. Include a "reset to default".
- **Sections**: show, hide and reorder home slides and shop-home sections.
- **Attendees** (admin, creator):
  - Search, filter chips (all / checked in / not yet, default "not yet", plus automatic chips for each single-choice question, e.g. school/university/work, how they heard), check-in toggle with a 6s undo, and an edit dialog.
  - CSV columns: the locked core fields, then one column per question (current and retired), then `registered_at,checked_in_at`. Keep the handoff's CSV formatting rules (CRLF, RFC 4180 quoting, formula-injection guard, UTF-8 BOM, local `YYYY-MM-DD HH:mm`). This replaces the handoff's fixed column list.
- **Form builder** (admin, creator):
  - **List view**: add, reorder (drag + keyboard), edit and retire questions.
    - Question types: short text, long text, email, phone, date, single choice, multiple choice, yes/no.
    - Per question: label, hint, placeholder, required, validation (min length, digits), `enterkeyhint`/`inputmode`.
    - Choice questions get an "other → text" option.
    - **Dynamic labels**: a question's label can depend on an earlier answer (e.g. "where?" changes with school/university/work).
  - **Conditions ("lead")**: show a question only when an earlier answer equals or is one of given values. Rules are AND within a question. Only references to earlier questions are allowed, so cycles are impossible.
  - **Flow view**: a read-only diagram of the form, drawn as a simple top-down node graph in SVG. Each question is a node, and arrows are labelled with their condition. Clicking a node opens it in the editor.
  - Safety:
    - Validate on save, and refuse rules that point at deleted or later questions.
    - **Preview** walks the real form as a respondent, without saving.
    - Draft vs **Publish**, with version history and one-click rollback to an earlier version.
    - Changes never affect existing registrations.
  - Stat tiles; CSV export exactly per the handoff spec, exporting the current filter.
  - **Purge** (creator only): forces an export first, then deletes. This supports the 6-month retention rule; data is kept offline on church drives.
- **Shop**:
  - Drops: create, choose template, slots, schedule, archive-after days.
  - Products and variants: price IDR, sizes, stock, max per order, sort.
  - Orders: pending → proof uploaded → paid → collected / rejected / expired, with proof viewer and approve/reject.
  - **On-site sales list**: the merch table records each sale with buyer name, items, total and cash/QRIS.
  - CSV import (products, stock) and CSV export (orders, sales). Validate imports with a preview before committing.
- **Merch table** (from the board): sell mode (size tap with stock per size, running total, buyer name field, undo, paid cash / paid QRIS) and collect mode (same as the scanner's collect mode).
- **Settings**: alert email, manager WhatsApp, QRIS image, bank details, registration close time.
- **Roles** (creator, plus admin for non-admin roles): add or remove emails, tick roles.
- Studio style: same brand, calmer and highly legible, mobile-friendly, 44px+ targets. Every destructive action needs confirmation. Show plain-language success and error messages.
- **No code or HTML upload anywhere in the studio.** Only images, plain text and fields. Escape all user content on render.

## Security and integrity checklist
- Signed QR tokens (constant-time compare); secrets only in Worker secrets, never in the repo.
- Every write endpoint validates input server-side; parameterised D1 queries only.
- Turnstile verified server-side (Siteverify).
- Rate-limit the public endpoints (registration, lookups, checkout, uploads).
- Payment proofs are served only to shop_manager/admin/creator, via a signed, short-lived URL.
- Use secure headers: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`.
- Keep an audit log table: who changed what (role changes, check-ins, stock overrides, approvals, purges).

## Performance and accessibility
- Fast on Indonesian mobile data. Compressed responsive images, lazy loading, fonts preloaded with `font-display: swap`, minimal JS per page, and motion only on transform, opacity and filter.
- Accessibility floor from the handoff on every page: 14px+ text, 44px targets, visible yellow focus ring, `aria-pressed`, `inert` on hidden slides, `100dvh` + `visualViewport` for keyboard-safe forms.

## Deliverables in the repo
1. Working code for everything above, plus D1 migrations and a seed (creator role, default content, slots and settings, 1 sample upcoming drop clearly marked as sample).
2. **`setup.md`**: **another deployment agent will use this file alone to set up and deploy end to end**, so write every important fact there:
   - the required API token permission scopes
   - every resource to create, with exact names
   - `wrangler` config and bindings
   - every secret and how to generate it
   - migrations and seeding
   - domain and DNS records
   - Email Sending domain setup
   - Turnstile site/secret keys
   - Access application, policies and the one-time-PIN login method, plus how to add Google later
   - cron triggers
   - deploy commands (with which terminal)
   - a smoke-test checklist (register → pass email → scan valid; checkout → hold → proof → approve → ticket → collect; CSV export; backup in R2)
   - how to restore from D1 Time Travel and from an R2 backup
   - how to roll back a deploy
   - a troubleshooting section
3. `docs/studio-guide.md`: a plain-language guide for the team (swap a photo, edit text, create a drop, approve a payment, run the merch table, use the scanner, export data).
4. `decision.md` and `log.md`, kept current.

When everything is built and tests pass, finish with a short summary in `log.md` and in your reply: what was built, anything not done, and the first command the deployment agent should run.

## Seed media library

`media-library/` at the repo root holds the original event photos (unchanged) and `manifest.json`. It is deliberately outside any static-assets or public directory, so it is never deployed as Worker static assets. The seed script uploads every file in `media-library/` to R2 through the same resize pipeline as studio uploads. The studio Media view lets admins pick any library photo for any slot, as well as upload new ones. The `default_slot` mappings in `manifest.json` set the initial image for each slot. The logo is pending: until the owner supplies it, render a text "DITL" fallback in Bootzy, swappable via its own media slot (`logo`).
