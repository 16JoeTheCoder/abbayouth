# newsetup.md: v2 changes since the first deploy (updated 21 Nov 2026, branch `v2-community-studio`)

**For the deployment agent.** The site is already live on abbayouthpluit.com. Apply only the deltas below; do not redo the first-time setup. `setup.md` is the full start-to-finish guide and already includes everything here. Specs: `docs/build-prompt-v2.md`, `docs/studio-rework.md`, `design/v2/`.

Every command runs in **Windows PowerShell, in the repo folder**, unless it says otherwise. "Dashboard" = https://dash.cloudflare.com, "Zero Trust" = https://one.dash.cloudflare.com.

## 0. Summary of the code changes

| Area | What changed | Files |
|---|---|---|
| Routes | `/` = new community home; `/ditl` = event page; `/register` = form (`/ditl/register` → 301); `/event`, `/home` → 301 `/ditl`; `/serve` = serve sign-up; `/q/<slug>` = QR short links (302); `/music/<id>` = audio; `/sitemap.xml`, `/robots.txt`; `/studio/preview/<page>` = draft preview. **`/p/<id>.<hmac>` unchanged.** Old `/#register`-style anchors are redirected to `/ditl#…` by the home page script. | `src/index.js`, `src/routes/site.js`, `public/js/ay.js` |
| Home | Board `AYHome2`: featured (studio-set), who we are (spotlight), Sundays, serve, wear the light (lookbook with live stock), footer, elastic wordmark; desktop spine, phone bottom bar, muted music button. | `public/_pages/ay.html`, `public/css/home.css`, `public/js/ay.js`, `public/js/music.js` |
| Studio | Rebuilt to `design/v2/studio/*`: light/dark, collapsible groups, phone drawer, Ctrl/Cmd+K search (server-filtered by role), dashboard, Pages editor with drafts → publish → undo + version history + live preview, Photos & music, QR codes, Orders, Drops & stock, combined Sales, People & roles, Activity, Settings. | `public/_pages/studio.html`, `public/css/studio.css`, `public/js/studio/*`, `src/routes/studio-v2.js` |
| Phone numbers | libphonenumber-js (min metadata, vendored to `public/vendor/phone.mjs`). Register field: country picker (default ID), as-you-type, `0…` = default country, `+code` switches; stored E.164; checked on the server. Admin text auto-links phones (wa.me), emails, URLs. | `public/js/shared/phone.js`, `public/js/shared/autolink.js`, `public/js/form-ui.js`, `src/render.js` |
| Case | Admin-entered text keeps its capitals (`[data-c]`, FAQ, form labels, product names). UI chrome stays lowercase. | `public/css/event.css`, `public/css/shop.css` |
| Fonts | Archivo 400–700 self-hosted from `@fontsource/archivo` (no Google Fonts CDN; the CSP blocks it anyway). Helvetica World Regular subset to woff2. | `public/fonts/` |
| Brand | Official logo and sample QR copied unchanged to `public/assets/brand/`. OG images in `public/assets/og/`. | |

## 1. Before you start

```powershell
git fetch origin
git checkout main
git pull
npm install
npm test
```

`npm test` must show `# fail 0` (48 tests). If the PR is not merged yet, check out `v2-community-studio` instead of `main`.

Back up first (Time Travel covers 30 days, but take a named bookmark anyway):

```powershell
npx wrangler d1 time-travel info ditl
```

Write down the bookmark it prints: that is the rollback point.

## 2. Login: Google via Cloudflare Access (no Firebase)

No code change: the Worker already verifies the Access JWT and maps the email to roles in D1.

1. **Google Cloud console** (https://console.cloud.google.com) → APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
   - Authorised JavaScript origin: `https://<team-name>.cloudflareaccess.com`
   - Authorised redirect URI: `https://<team-name>.cloudflareaccess.com/cdn-cgi/access/callback`
   - OAuth consent screen: External, app name "AbbaYouth Studio", scopes `openid`, `email`, `profile`. Publish the app (testing mode limits sign-ins to listed test users).
2. **Zero Trust → Settings → Authentication → Login methods → Add new → Google.** Paste the client ID and secret. Test it. Keep **One-time PIN** as a fallback.
3. **Zero Trust → Access → Applications → `abbayouthpluit staff` → Policies.** The policy is Allow with Include = **Login Methods: Google** and **Login Methods: One-time PIN** (replacing "Everyone"). Under the application's Login methods, tick Google and One-time PIN. Set the application's **Session duration to 1 month** and Settings → Authentication → **Global session timeout to 1 month**, so the team isn't asked to sign in again every day. Keep these paths on the application: `studio`, `studio/*`, `scan`, `api/studio/*`, `api/scan/*`. (`studio/preview/*` is covered by `studio/*`.)
4. **Seats:** Zero Trust → Settings → Account → **Seat expiration**: inactive after 1 month (free plan: 50 seats; team is under 20).
   No emails are listed in Access. Anyone can pass the Google screen, but only emails with a role in D1 get past "not on the team list yet"; the creator adds people in Studio › Team › People & roles and nothing has to be pushed to Cloudflare.
5. Only emails with a role in D1 get past the "no access" page. People & roles writes only to D1, so removing someone takes effect on their next request.

API token scopes the agent needs for this (if done by API): Account → **Access: Apps and Policies: Edit**, **Access: Organizations, Identity Providers, and Groups: Edit**.

## 3. D1 migration (one new file)

`migrations/0002_v2.sql` (additive; no table loses a row or column):
- `faqs` + the old `c:home.faq1..4` keys copied into rows (studio edits kept, the empty 4th skipped). The old kv rows stay as they were (harmless).
- `music_tracks`, `page_music` (+ setting `set:music_on`, default off).
- `qr_codes` (+ sample `/q/p01` → `/ditl`), `qr_scans` (time, device class, country only; **no IP, no personal data**).
- `drafts`, `versions` (publish bar, Undo, version history).
- `form_versions.form` column (`register` default; `serve` for the serve sign-up form), `serve_signups`.
- `staff_seen` (People & roles "last signed in").

```powershell
npx wrangler d1 migrations apply ditl --remote
```

Then seed the new rows (safe to re-run; never overwrites):

```powershell
node scripts/build-seed.mjs
npx wrangler d1 execute ditl --remote --file seed/seed.sql
```

This adds the 7 v2 photos (`lib-dk1` … `lib-dk7`) to the media table, the home photo slots (`ay-featured`, `ay-who`, `ay-sunday`) and the default serve sign-up form.

## 4. R2

Upload only the new photos (they are in `media-library/` now):

```powershell
node scripts/upload-library.mjs --only dk
```

New prefix `music/` in the same bucket (`ditl-media`), written by the studio. The server accepts only `audio/mpeg` and `audio/mp4` (checked by magic bytes), up to 8 MB; the UI warns over 5 MB. `/music/<id>` serves with `Cache-Control: public, max-age=31536000, immutable` and HTTP range requests (206). Nothing to create: the prefix appears on the first upload.

Prefixes in `ditl-media` after v2: `orig/`, `var/`, `proofs/`, `backups/`, **`music/`**.

## 5. QR codes

- `GET /q/:slug` → **302** to the target (never 301, so the destination can change after printing). The scan is logged with `ctx.waitUntil`, so the redirect is not slowed. Unknown or archived slug → `/`. A target that isn't a same-site path or https link → `/`.
- SVG at error-correction **H**, the official circle + heartbeat in the centre (≤ 20% of the code area; tested), the short link printed underneath. PNG is drawn from the SVG in the browser at 1600 px.
- Studio › Website › QR codes. One slug per printed placement.

## 6. Settings and vars

No new secrets. No new wrangler vars. `wrangler.jsonc` change: `/assets/*` is served as static files (`run_worker_first` exclusion).

New studio settings (Team › Settings): `event_at` (home countdown, default 19 Dec 2026 16:00 WIB). Music on/off lives in Website › Photos & music.

## 7. Deploy

```powershell
npx wrangler deploy
```

## 8. Smoke tests (after deploy)

Browser, signed out:
- [ ] `https://abbayouthpluit.com/` shows the new home (featured countdown, spine on desktop, bottom bar on a phone).
- [ ] `/ditl` shows the event page; its FAQ still has the old questions.
- [ ] An old pass link `/p/…` (from your inbox) still opens and its QR still scans valid at `/scan`.
- [ ] `/ditl/register` → 301 → `/register`. `/#register` ends on `/ditl#register`.
- [ ] `/q/p01` → `/ditl`; in the studio the scan count went up by one. Change its target to `/shop`, open `/q/p01` again → `/shop`. Change it back.
- [ ] Register with `0812…` → the review shows `+62…`; type `+65 9123 4567` → the picker switches to SG; a short number shows "that number looks too short"; the server rejects it too (try `curl` with `"whatsapp":"0812"` → 400).
- [ ] Studio › Pages › Dwell in the Light: add a FAQ answer "Call +62 811-1388-770", Publish. On `/ditl` it's a working wa.me link and the capitals are kept. Then Undo.

Studio:
- [ ] A Google sign-in with no role → "not on the team list yet". Add the role in People & roles → refresh → in. Remove it → next click → out.
- [ ] Search an order number (XYZ-…) → Enter opens that order.
- [ ] Sign in as a door-scanner-only account: `/studio` refuses; `GET /api/studio/search?q=a` returns 403 (no people, no orders).
- [ ] Both themes (switch top right) and a phone (drawer, cards).

## 9. Rollback

Code (instant):

```powershell
npx wrangler deployments list
npx wrangler rollback
```

v1 code ignores the new tables, so the database can stay. Only if the database itself must go back:

```powershell
npx wrangler d1 time-travel restore ditl --bookmark <bookmark from step 1>
```

(Restoring loses registrations/orders made after the bookmark: export first from the studio.) Revert Access to the old policy (Include: Everyone) only if Google sign-in breaks; One-time PIN keeps working either way.

## 10. Firebase

Not used. Login is Cloudflare Access (Google + one-time PIN); data is D1/R2. See `setup.md` §16 for what a switch to Firebase Auth would need.
