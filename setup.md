# setup.md: deploy abbayouthpluit.com end to end

This file is the single source for setting up and deploying the site. Follow it top to bottom. Every command runs in **Windows PowerShell, in the repo folder** (`cd C:\path\to\abbayouth`) unless it says otherwise. "Dashboard" means https://dash.cloudflare.com, logged into the account that owns `abbayouthpluit.com`.

## 0. What gets deployed

One Cloudflare Worker named `abbayouthpluit` that serves:

| Path | What |
|---|---|
| `/`, `/register`, `/p/<token>`, `/lost` | event site (Dwell in the Light, 19.12.26) |
| `/shop`, `/shop/<drop>`, `/shop/bag`, `/shop/order/<token>`, `/o/<token>`, `/shop/find`, `/shop/archive` | shop |
| `/scan` | XYZ Scanner App (behind Access) |
| `/studio` | studio, the team's admin (behind Access) |
| `/api/*` | JSON API |
| `/img/<id>/<w>.webp` | photos, resized once and cached in R2 |

Bindings (all in `wrangler.jsonc`): D1 `DB` → database `ditl`; R2 `MEDIA` → bucket `ditl-media` (photos, private payment proofs, backups); `IMAGES` (Cloudflare Images binding, server-side resizing); `EMAIL` (Email Sending); `RL_PUBLIC`, `RL_STRICT`, `RL_SCAN` (Workers Rate Limiting); `ASSETS` (static files in `public/`). Cron: `*/5 * * * *` (release expired stock holds, abuse alerts, sold-out/archive refresh, final event backup after registration closes) and `0 19 * * *` (= 02:00 WIB nightly backup).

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

`npm test` must show `fail 0`.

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

Two Worker secrets. Never put them in the repo.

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

## 7. Email Sending

Sends from `noreply@abbayouthpluit.com`: pass emails, order emails, tickets, rejections, admin alerts.

```powershell
npx wrangler email sending enable abbayouthpluit.com
npx wrangler email sending dns get abbayouthpluit.com
```

The first command adds the SPF and DKIM records to the zone. The second shows them; check they appear in Dashboard → DNS. Add a DMARC record if there is none: TXT `_dmarc` → `v=DMARC1; p=none; rua=mailto:<an admin inbox>`. Wait 5–15 minutes for DNS. If the CLI subcommand is missing in your wrangler version, do the same in Dashboard → Email → Email Sending → Onboard domain.

The binding is `"send_email": [{ "name": "EMAIL" }]` in `wrangler.jsonc` (already there).

## 8. Cloudflare Access (staff login)

Dashboard → Zero Trust (first time: choose a team name, e.g. `abbayouth`, Free plan). Note the team domain, e.g. `abbayouth.cloudflareaccess.com`.

8a. Login method: Zero Trust → Settings → Authentication → Login methods → **One-time PIN** (add it if not listed).

8b. Application: Zero Trust → Access → Applications → Add → **Self-hosted**:
- Name: `abbayouthpluit staff`
- Session duration: 24 hours
- Public hostnames (add one row per path, domain `abbayouthpluit.com`):
  - path `studio`
  - path `studio/*`
  - path `scan`
  - path `api/studio/*`
  - path `api/scan/*`
- Identity providers: One-time PIN (and "Instant auth" on, so people go straight to the PIN screen).

8c. Policy on that application:
- Name: `team emails`
- Action: Allow
- Include: **Emails ending in** is too wide for Gmail users, so use **Everyone**. The app itself decides access: any email that signs in but has no role in the studio sees a polite "not on the team list yet" page and every API call returns 403. Roles are added in the studio (Roles page) by the creator/admins, so nobody has to touch Access when the team changes.

8d. Copy the application's **Application Audience (AUD) Tag** (Application → Overview) into `wrangler.jsonc` → `vars.ACCESS_AUD`, and the team domain into `vars.ACCESS_TEAM_DOMAIN` (e.g. `abbayouth.cloudflareaccess.com`, no https).

The Worker verifies the `Cf-Access-Jwt-Assertion` header against `https://<team>/cdn-cgi/access/certs` (RS256, audience, issuer, expiry) on every staff request and reads only the verified email. It never trusts an email sent by the browser.

**Adding Google later (no code change):** Zero Trust → Settings → Authentication → Login methods → Add new → Google, follow the on-screen OAuth steps, then tick Google on the `abbayouthpluit staff` application next to One-time PIN. People sign in with Google using the same email that has a role.

## 9. Database: migrations and seed

```powershell
npx wrangler d1 migrations apply ditl --remote
node scripts/build-seed.mjs
npx wrangler d1 execute ditl --remote --file seed/seed.sql
```

The seed is safe to run again (it never overwrites). It creates:
- the creator role for `josefyang.official@gmail.com`
- the default registration form (published version 1)
- 32 media-library rows and the default photo for each home slot (`two-friends` uses `close 17.jpg` as a stand-in, see decision.md)
- one **sample** drop (`/shop/sample-dwell-hoodie`), left as a **draft** so it never goes live by accident

Then upload the library photos to R2 (about 32 files, ~95 MB; takes a few minutes):

```powershell
node scripts/upload-library.mjs
```

Content, theme, sections and settings use the defaults in `src/defaults.js` until someone edits them in the studio.

## 10. Deploy

```powershell
npx wrangler deploy
```

Expect the output to list the bindings from section 0 and the two custom domains. First deploy of the custom domain can take a few minutes for the certificate.

Then sign in at https://abbayouthpluit.com/studio as `josefyang.official@gmail.com` and open **settings**: set the alert email, shop manager WhatsApp, bank details, QRIS image. Check registration close time (default 19 Dec 2026 23:59 WIB).

## 11. Smoke test (after every deploy that matters)

Use a phone and a laptop. Tick each:

Event
- [ ] `https://abbayouthpluit.com` loads; desktop scrolls sideways, phone vertically; photos show.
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
| `/studio` shows "not on the team list yet" | The email has no role. Creator adds it in studio → roles. Check the spelling (lowercase). |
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
