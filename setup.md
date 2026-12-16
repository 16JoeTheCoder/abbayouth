# setup.md: deploy abbayouthpluit.com end to end

This file is the single source for setting up and deploying the site. Follow it top to bottom. Every command runs in **Windows PowerShell, in the repo folder** (`cd C:\path\to\abbayouth`) unless it says otherwise. "Dashboard" means https://dash.cloudflare.com, logged into the account that owns `abbayouthpluit.com`.

## 0. What gets deployed

One Cloudflare Worker named `abbayouthpluit` that serves:

| Path | What |
|---|---|
| `/` | community home (AbbaYouth XYZ): featured, who we are, Sundays, serve, wear the light |
| `/ditl`, `/register`, `/p/<token>`, `/lost` | event site (Dwell in the Light, 19.12.26). `/ditl/register` → 301 `/register`; `/event` → 301 `/ditl`. **`/p/…` never moves.** |
| `/serve` | serve sign-up (form engine, community look) |
| `/q/<slug>` | QR short links, 302 to a destination set in the studio |
| `/music/<id>` | site music (R2 `music/`), range requests, long cache |
| `/sitemap.xml`, `/robots.txt` | search engines |
| `/shop`, `/shop/<drop>`, `/shop/bag`, `/shop/order/<token>`, `/o/<token>`, `/shop/find`, `/shop/archive` | shop |
| `/scan` | XYZ Scanner App (behind Access) |
| `/studio`, `/studio/preview/<page>` | studio, the team's admin, and its draft preview (behind Access) |
| `/api/*` | JSON API |
| `/img/<id>/<w>.webp` | photos, resized once and cached in R2 |

Bindings (all in `wrangler.jsonc`): D1 `DB` → database `ditl`; R2 `MEDIA` → bucket `ditl-media` (prefixes `orig/` + `var/` photos, `proofs/` private payment proofs, `backups/`, `music/` site music); `IMAGES` (Cloudflare Images binding, server-side resizing); Resend for email (`RESEND_API_KEY` secret); `RL_PUBLIC`, `RL_STRICT`, `RL_SCAN` (Workers Rate Limiting); `ASSETS` (static files in `public/`). Cron: `*/5 * * * *` (release expired stock holds, abuse alerts, sold-out/archive refresh, final event backup after registration closes) and `0 19 * * *` (= 02:00 WIB nightly backup).

Plan: Workers Paid ($5/month) on the account. Cloudflare Images must be enabled on the account (the free Images allowance of 5,000 unique transformations/month is plenty: each photo is resized at most 4 times, ever, and stored in R2).

## 1. Prerequisites (once per computer)

- Node.js 20 or newer: https://nodejs.org (LTS). Check in PowerShell: `node -v`.
- Git, and this repo cloned.
- In PowerShell, in the repo folder:

```powershell
npm install
node scripts/vendor.mjs
npm test
```

`npm test` must show `fail 0` (48 tests). `vendor.mjs` also builds `public/vendor/phone.mjs` (libphonenumber-js, min metadata), which both the Worker and the browser use.

## 2. API token (for a deployment agent or CI)

A human can skip this and use `npx wrangler login` (opens the browser). An agent or CI needs a token: Dashboard → My Profile → API Tokens → Create Token → Custom token, with:

Account permissions (account that owns abbayouthpluit.com):
- Workers Scripts: Edit
- D1: Edit
- Workers R2 Storage: Edit
- Cloudflare Images: Edit
- Email Sending: Edit (shown as "Email Sending" / "Email Routing Addresses" depending on dashboard version; give Edit on the email sending permission)
- Turnstile Sites: Edit
- Access: Apps and Policies: Edit
- Access: Organizations, Identity Providers, and Groups: Edit
- Account Settings: Read
- Workers Tail: Read (for `wrangler tail` while debugging)

Zone permissions (zone `abbayouthpluit.com`):
- Zone: Read
- DNS: Edit
- Workers Routes: Edit

Then in PowerShell:

```powershell
$env:CLOUDFLARE_API_TOKEN = "<the token>"
$env:CLOUDFLARE_ACCOUNT_ID = "<account id from the dashboard sidebar>"
npx wrangler whoami
```

## 3. Create the resources (exact names)

```powershell
npx wrangler d1 create ditl
```

Copy the printed `database_id` into `wrangler.jsonc` (replace `REPLACE_WITH_D1_DATABASE_ID`).

```powershell
npx wrangler r2 bucket create ditl-media
```

The bucket stays **private** (no public access, no r2.dev URL). The Worker is the only way in.

Cloudflare Images: Dashboard → Images → enable (Free plan is enough). Nothing else to configure; the Worker uses the `images` binding.

## 4. Secrets

Worker secrets. Never put them in the repo.

`PASS_SECRET` signs every QR, pass link, order link and proof link. Generate 48 random bytes in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

(or `openssl rand -base64 48` in Git Bash). Then:

```powershell
npx wrangler secret put PASS_SECRET
```

Paste the value when asked. **Keep a copy in the church password manager.** If it changes, every pass QR and order ticket already sent stops verifying. Never rotate it before the event.

`TURNSTILE_SECRET`: from step 6.

```powershell
npx wrangler secret put TURNSTILE_SECRET
```

## 5. Domain and DNS

`abbayouthpluit.com` is already a zone on this account. `wrangler.jsonc` attaches the Worker as a **custom domain** to both `abbayouthpluit.com` and `www.abbayouthpluit.com`; deploy creates the DNS records and certificates automatically. The Worker redirects `www` → apex (301).

Before the first deploy, remove any existing `A`, `AAAA` or `CNAME` records for `abbayouthpluit.com` and `www` in Dashboard → DNS (custom domains refuse to overwrite them). Leave MX/TXT records alone.

## 6. Turnstile

Dashboard → Turnstile → Add widget:
- Name: `abbayouthpluit`
- Hostnames: `abbayouthpluit.com`
- Mode: Managed

Copy the **site key** into `wrangler.jsonc` → `vars.TURNSTILE_SITEKEY`. Put the **secret key** in the `TURNSTILE_SECRET` secret (step 4). Turnstile protects registration, lost-my-QR, checkout and find-my-order; the Worker verifies every token with Siteverify.

## 7. Email (Resend)

Sends from `noreply@abbayouthpluit.com` through the Resend HTTP API (`src/lib/email.js`). Add `abbayouthpluit.com` as a domain in Resend, add its DKIM/SPF/return-path DNS records in Cloudflare DNS (`resend._domainkey`, `send` MX + TXT, `rsend` CNAME), verify, then create a sending-only API key and store it:

```powershell
npx wrangler secret put RESEND_API_KEY
```

Optionally add a DMARC TXT `_dmarc` -> `v=DMARC1; p=none`. Cloudflare Email Routing (MX on the apex) is unaffected: Resend uses the `send` subdomain.

## 8. Cloudflare Access (staff login: Google + one-time PIN)

Dashboard → Zero Trust (first time: choose a team name, e.g. `abbayouth`, Free plan). Note the team domain, e.g. `abbayouth.cloudflareaccess.com`.

8a. **Google as a login method.**
1. Google Cloud console (https://console.cloud.google.com), any project owned by the church account → APIs & Services → OAuth consent screen: External, app name "AbbaYouth Studio", scopes `openid`, `email`, `profile`, then **Publish app**.
2. Credentials → Create credentials → OAuth client ID → Web application. Authorised JavaScript origin `https://<team>.cloudflareaccess.com`; authorised redirect URI `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`. Copy the client ID and secret.
3. Zero Trust → Settings → Authentication → Login methods → Add new → **Google**: paste both, save, **Test**.
4. Also add **One-time PIN** (fallback for people without Google).

8b. Application: Zero Trust → Access → Applications → Add → **Self-hosted**:
- Name: `abbayouthpluit staff`
- Session duration: 24 hours
- Public hostnames (one row per path, domain `abbayouthpluit.com`): `studio`, `studio/*`, `scan`, `api/studio/*`, `api/scan/*`
- Login methods: **Google** and **One-time PIN**.

8c. Policy on that application: name `signed-in people`, Action **Allow**, Include **Login Methods: Google** and **Login Methods: One-time PIN**. Anyone can sign in, but the app decides access: an email without a role in D1 sees "not on the team list yet" and every API call returns 403. People & roles in the studio writes only to D1, so adding or removing someone never needs the Access dashboard, and removal takes effect on their next request.

8d. **Seats:** Zero Trust → Settings → Account → Seat expiration: 1 month of inactivity (the free plan has 50 seats; stray sign-ins would otherwise use them up). Optional later hardening: sync the role emails into the policy with the Cloudflare API.

8e. Copy the application's **Application Audience (AUD) Tag** into `wrangler.jsonc` → `vars.ACCESS_AUD`, and the team domain into `vars.ACCESS_TEAM_DOMAIN` (no https).

The Worker verifies the `Cf-Access-Jwt-Assertion` header against `https://<team>/cdn-cgi/access/certs` (RS256, audience, issuer, expiry) on every staff request and reads only the verified email. It never trusts an email sent by the browser.

## 9. Database: migrations and seed

```powershell
npx wrangler d1 migrations apply ditl --remote
node scripts/build-seed.mjs
npx wrangler d1 execute ditl --remote --file seed/seed.sql
```

Migrations: `0001_init.sql` (v1 schema) and `0002_v2.sql` (FAQ rows, music, QR codes + scans, drafts + versions, serve sign-ups, staff last-seen; also the sample QR `/q/p01` → `/ditl` and the old FAQ text moved into rows). Both are additive.

The seed is safe to run again (it never overwrites). It creates:
- the creator role for `josefyang.official@gmail.com`
- the default registration form and the default serve sign-up form
- 39 media-library rows (32 v1 photos + `dk1`–`dk7` from the v2 boards) and the default photo for each slot, including the home slots `ay-featured`, `ay-who`, `ay-sunday` (`two-friends` uses `close 17.jpg` as a stand-in, see decision.md)
- one **sample** drop (`/shop/sample-dwell-hoodie`), left as a **draft** so it never goes live by accident

Then upload the library photos to R2 (39 files, ~95 MB; takes a few minutes; `--only dk` uploads just the v2 photos):

```powershell
node scripts/upload-library.mjs
```

Content, theme, sections and settings use the defaults in `src/defaults.js` until someone edits them in the studio.

## 10. Deploy

```powershell
npx wrangler deploy
```

Expect the output to list the bindings from section 0 and the two custom domains. First deploy of the custom domain can take a few minutes for the certificate.

Then sign in at https://abbayouthpluit.com/studio as `josefyang.official@gmail.com` (Google) and open **Team › Settings**: set the alert email, shop manager WhatsApp, bank details, QRIS image. Check the event start (default 19 Dec 2026 16:00 WIB) and registration close (23:59 WIB). Then **Website › Pages › Home**: replace every `[bracketed]` placeholder (service time, venue, street, commitments, model shots) and Publish.

## 11. Smoke test (after every deploy that matters)

Use a phone and a laptop. Tick each:

Home (v2)
- [ ] `https://abbayouthpluit.com/` shows the community home: countdown, spine on desktop (ticks fill as you scroll, turns cream on cream sections), bottom bar on a phone; the spotlight follows the mouse; the lookbook drifts and pauses on hover; extra scroll at the very bottom lifts the wordmark and it springs back.
- [ ] `/#register` lands on `/ditl#register`; `/ditl/register` → 301 → `/register`.
- [ ] `/q/p01` → `/ditl` and Studio › QR codes shows one more scan. Change the target → the same printed code goes to the new place.
- [ ] Studio › Pages: edit a field → preview updates; Publish → live; Undo → back. A FAQ answer with `+62 811-1388-770` becomes a wa.me link, capitals kept.
- [ ] Studio search (Ctrl K): an order number opens that order. A door-scanner-only account can't open the studio and `/api/studio/search` returns 403.
- [ ] A Google sign-in without a role → "not on the team list yet"; add the role → refresh → in; remove it → next click → out.

Event
- [ ] `https://abbayouthpluit.com/ditl` loads; desktop scrolls sideways, phone vertically; photos show.
- [ ] Phone field: `0812…` is stored as `+62…`; `+65 9123 4567` switches the picker to SG; a short number shows a specific error and the server refuses it.
- [ ] Register with a real inbox you control → lands on the pass page with a QR and 5-digit code.
- [ ] Pass email arrives (check spam) with the QR image and "open your pass" link; the link reopens the pass.
- [ ] Register again with the same email → "you're already registered" + resend works.
- [ ] `/lost` with the email → pass email arrives again.
- [ ] Studio → roles: add a test email as "door scanner only". On a phone, sign in to `/scan` with it → door mode only.
- [ ] Scan the pass QR → **valid**; scan again → valid + "first scanned hh:mm"; type a wrong code → **not valid**. Tally goes up once.

Shop
- [ ] Studio → drops: publish a drop with one product, two sizes, small stock (or publish the sample, then unpublish it after).
- [ ] Add to bag → checkout → order page with a 60-minute timer; order email arrives; the banner shows on other pages.
- [ ] Upload a screenshot as proof → status "proof received"; alert email arrives at the alert address; banner disappears.
- [ ] Studio → orders → proof to check → view proof → approve → ticket email arrives with QR and buyer name.
- [ ] `/scan` collect mode → scan the ticket QR → name + items → mark collected → undo works.
- [ ] Merch table: sell one item, paid cash → stock drops by one; on-site sales → void → stock comes back.
- [ ] Place an order and do nothing: within 65 minutes it shows "expired" and stock is back.

Data
- [ ] Studio → attendees → export csv opens in Excel with correct names (BOM), times as `YYYY-MM-DD HH:mm`.
- [ ] Next morning: Dashboard → R2 → `ditl-media` → `backups/<date>/` has a `.json` and `.csv` per table plus `manifest.json`.
- [ ] Delete your test registrations/orders, or purge before the event (creator only).

## 12. Backups and restore

Automatic: nightly at 02:00 WIB the Worker writes every table to `ditl-media/backups/YYYY-MM-DD/` (JSON + CSV, kept forever). After registration closes, it writes `backups/final-event/` once.

**Restore from D1 Time Travel (any minute in the last 30 days, fastest):**

```powershell
npx wrangler d1 time-travel info ditl --timestamp "2026-12-19T15:00:00+07:00"
npx wrangler d1 time-travel restore ditl --timestamp "2026-12-19T15:00:00+07:00"
```

The first shows the bookmark; the second restores the whole database to that moment (everything after it is lost, so export first if unsure).

**Restore from an R2 backup (older than 30 days, or a fresh database):**
1. Dashboard → R2 → `ditl-media` → `backups/<date>/` → download every `<table>.json` into a folder `backup\` in the repo.
2. Create an empty database and point `wrangler.jsonc` at it (or use the existing one only if it is empty):
   ```powershell
   npx wrangler d1 create ditl-restore
   ```
   Put its id in `wrangler.jsonc`, then:
   ```powershell
   npx wrangler d1 migrations apply ditl --remote
   node scripts/restore-from-backup.mjs backup > restore.sql
   npx wrangler d1 execute ditl --remote --file restore.sql
   npx wrangler deploy
   ```
3. Pass QRs keep working as long as `PASS_SECRET` is unchanged.

## 13. Roll back a deploy

```powershell
npx wrangler deployments list
npx wrangler rollback
```

`rollback` returns to the previous version (add a version id to pick one). Database changes are not rolled back; migrations are additive.

## 14. Day-to-day

- Watch live logs: `npx wrangler tail`
- Run a cron by hand: Dashboard → Workers → abbayouthpluit → Settings → Triggers (or wait 5 minutes).
- Local development: create `.dev.vars` (never committed):
  ```
  PASS_SECRET=dev-only-secret-0123456789abcdef0123456789abcdef
  TURNSTILE_SECRET=dev-skip
  DEV_MODE=1
  DEV_AUTH_EMAIL=josefyang.official@gmail.com
  ```
  then `npx wrangler d1 migrations apply ditl --local`, `npx wrangler d1 execute ditl --local --file seed/seed.sql`, `node scripts/upload-library.mjs --local`, `npx wrangler dev`, and open http://localhost:8787. `DEV_MODE` skips Turnstile and Access locally only; `.dev.vars` is never deployed.

## 15. Troubleshooting

| Symptom | Fix |
|---|---|
| Deploy says the custom domain conflicts with an existing record | Delete the old A/AAAA/CNAME for that hostname in DNS (step 5), deploy again. |
| `/studio` shows "not on the team list yet" | The email has no role. Creator adds it in Team › People & roles. Check the spelling (lowercase) and that they signed in with that same Google account. |
| Google sign-in says "access blocked" / "app not verified" | The OAuth consent screen is still in Testing: publish it (8a), or add the person as a test user. |
| `/q/<slug>` always goes to the home page | The code is archived or the slug is wrong (Studio › QR codes). |
| Music doesn't play | It's off (Photos & music › Music on the site), the page has no track, or the visitor hasn't tapped the sound button (browsers never autoplay with sound). |
| Studio preview pane is blank | The preview iframe needs `/studio/preview/*` to stay behind the same Access app (covered by `studio/*`). |
| `/studio` shows "please sign in again" or API returns 401 | `ACCESS_AUD` or `ACCESS_TEAM_DOMAIN` in `wrangler.jsonc` is wrong, or the API paths are missing from the Access app (step 8b). Redeploy after fixing vars. |
| Staff page loads without asking for a PIN | The path is missing from the Access application. Add it. The app still refuses data without a valid Access token. |
| "the check didn't pass" on every form | Turnstile site key/secret mismatch, or the widget hostname isn't `abbayouthpluit.com`. |
| No emails | `npx wrangler email sending list` must show the domain as enabled; SPF/DKIM records present; check `npx wrangler tail` for `email failed`. Check spam. |
| Photos are slow the first time, fast after | Normal: the first view of each size is resized and stored in R2. |
| Photos 404 | The library upload (step 9) didn't run, or Images isn't enabled (then originals are served as a fallback). |
| Orders never expire | Cron triggers missing: check `triggers.crons` in `wrangler.jsonc` and Dashboard → Worker → Triggers. |
| "at most 5 drops can be live or scheduled" | Archive or unpublish a drop first. |
| Someone can't order: "orders are paused" | They had 3 unpaid orders in 24h. It lifts by itself after 24h; the shop manager can sell on site meanwhile. |
| QR codes stopped working | `PASS_SECRET` changed. Put the original back (`wrangler secret put PASS_SECRET`) and redeploy. |


## 16. Firebase (not used)

House rule: every setup guide covers agentic deployment for both Cloudflare and Firebase. **This project uses no Firebase.** Login is Cloudflare Access (Google + one-time PIN), data is D1, files are R2, and there is nothing to deploy to Firebase. Do not create a Firebase project for it.

What a switch to Firebase Auth would need, if it is ever wanted:
1. A Firebase project with Google sign-in enabled; the Firebase web SDK on `/studio` and `/scan` to sign in and get an ID token.
2. The Worker verifying that ID token on every staff request instead of the Access JWT: RS256 against Google's public keys (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`), audience = project id, issuer = `https://securetoken.google.com/<project-id>`, using `jose` (`createRemoteJWKSet` + `jwtVerify`). Replace `verifyAccessJwt` in `src/lib/auth.js`; the D1 role check stays as it is.
3. Removing the Access application (or keeping it as an outer layer).
4. An allowlist enforced at sign-in time (blocking functions) needs the paid **Blaze** plan; without it, keep the D1 role check as the only gate (which is how it works today with Access).
5. Agentic deployment would then add `firebase deploy --only hosting` only if pages moved to Firebase Hosting; the Worker deploy (`npx wrangler deploy`) is unchanged.

## 17. TGBTG drop 01 release (Dec 2026)

Run in Windows PowerShell (or any terminal) in the repo folder, after pulling the branch.

1. `npm ci` then `npm test` (Lenis is a new dependency; `npm run vendor` is only needed if you upgrade gsap or lenis).
2. Apply the new migration to production: `npx wrangler d1 migrations apply ditl --remote`. It adds `products.slug` and seeds drop `tgbtg` as a **draft with 0 stock**. It is safe to run twice.
3. `npx wrangler deploy`.
4. In Studio › Shop: import `docs/tgbtg-stock.csv` after editing `total_stock` (and sizes if not s–xl), or set each variant's stock by hand. Then publish the drop. Until then `/shop` shows its empty message and nothing can be bought.
5. Smoke test: `/`, `/shop`, `/shop/tgbtg/raglan-tee` and the other six slugs (button-up, longsleeve, black-tee, white-tee, jorts, cap), add to bag, `/shop/bag`, one test order, cancel it in Studio.

Agentic deployment: a deployment agent with a Cloudflare API token (scopes in §2) can run steps 1–3 and 5 unattended. Step 4 needs a person's numbers. Firebase is not used by this site (§16); if an agent is pointed at Firebase, it should state which Firebase account and project it assumes and stop, because nothing here deploys there.


## 18. TGBTG open in person (Dec 2026)

Run in Windows PowerShell (or any terminal) in the repo folder, after pulling the branch. This replaces step 4 of §17.

1. `npm ci` then `npm test`.
2. `npx wrangler d1 migrations apply ditl --remote`. This applies 0004 (if not yet applied) and **0005, which publishes the TGBTG drop** with online orders off, merges the two tees into one, and sets descriptions. Safe to run twice.
3. `npx wrangler deploy`.
4. Smoke test: `/`, `/shop`, `/shop/tgbtg/tee`, `raglan-tee`, `button-up`, `longsleeve`, `jorts`, `cap`, and `/shop/tgbtg/black-tee` (should redirect to `tee`).
5. Optional: Studio › Settings › manager WhatsApp number (shows a "message the merch team" button on /shop). Stock counts in Studio › Drops & stock › the drop are for the booth count only while online orders are off.

## 19. PR 7: speed, Merch admin, SEO (Dec 2026)

Run in Windows PowerShell in the repo folder, after merging.

1. `git pull`, `npm ci`, `npm test`, `npm run budget`.
2. `npx wrangler d1 migrations apply ditl --remote`. This applies **0006** (`variants.in_stock`, every colour and size starts in stock). Safe to run twice.
3. `npx wrangler deploy`.
4. Smoke test: `/`, `/shop`, `/shop/tgbtg/tee`, `/ditl`, `/sitemap.xml`, and Studio: Merch opens on drop cards; Ctrl+K "order in person" lists words to edit.
5. Settings › Shop holds the three switches (Count stock, Online orders, Show orders and sales in the menu). Leave them off for in-person sales.
6. Search: add the site to Google Search Console and submit `/sitemap.xml`; claim the Google Business Profile for the church with the same name and address; import into Bing Webmaster Tools.
