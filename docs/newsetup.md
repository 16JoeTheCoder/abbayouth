# newsetup.md: changes since the first deploy (as of 21 Nov 2026)

**For the deployment agent.** The site is already live on abbayouthpluit.com. Apply only the deltas below; do not redo the first-time setup. `setup.md` stays the full start-to-finish guide, so when you finish, fold every change here into it, so a fresh setup from zero still works. Specs: `docs/studio-rework.md`, `docs/build-prompt-v2.md` and the boards in `design/v2/`.

## 1. Domain and route rework (DITL moves off the home page)
| Route | Now |
|---|---|
| `/` | New AbbaYouth community home (`design/v2/home/AYHome2.dc.html`). Sections: featured (studio-set, DITL for now), who we are, Sundays, serve, wear the light (merch), then the footer and an elastic wordmark. |
| `/ditl` | The DITL event page (the old home content). |
| `/register` | Unchanged. Add `/ditl/register` as a 301 redirect to `/register`. |
| `/p/<id>.<hmac>` | **Unchanged. Never move it: these QR passes are already issued.** |
| `/q/<slug>` | New short links for QR codes (section 5). |
| `/shop`, `/studio`, `/scan` | Unchanged paths. |

- Any old link to the event anchors on `/` (`/#register` and similar) redirects to `/ditl`.
- Update the sitemap, the canonical tags, and the OG image for both `/` and `/ditl`.

## 2. Login: Google via Cloudflare Access (no Firebase)
Decision: keep Cloudflare Access as the login layer and add Google as an identity provider. No code changes: the app already reads the verified email from the Access JWT and maps it to roles in D1.
1. **Google Cloud console:** create an OAuth client (web). Set the redirect URI to `https://<team-name>.cloudflareaccess.com/cdn-cgi/access/callback`.
2. **Cloudflare dashboard › Zero Trust › Settings › Authentication:** add Google using that client ID and secret. Keep one-time PIN as a fallback.
3. **Access application for `/studio*` and `/scan*`:** use an Allow policy with Include = Login method Google (and OTP). Anyone with Google can sign in, but **only people with a role in D1 get past the "no access" page.** People & roles writes only to D1, so removing someone takes effect on their next request.
4. **Seats:** the Zero Trust free plan allows 50 users. Turn on seat expiry for inactive users so stray sign-ins don't use up seats.
   - Optional hardening later: sync role emails into the Access policy through the Cloudflare API.

## 3. D1 migrations (new tables)
- `faqs` (id, page, position, question, answer, visible, updated_at). Migrate the old faq1–4 content keys into rows.
- `music_tracks` (id, r2_key, name, bytes, duration_s, created_by, created_at), `page_music` (page, track_id, volume, loop), and the setting `music_on`.
- `qr_codes` (id, slug UNIQUE, label, target, created_by, created_at, archived_at) and `qr_scans` (id, qr_id, at, device_class, country). **Store no IP addresses and no personal data.**
- `drafts` (entity, key, value_json, author, updated_at) and `versions` (entity, key, value_json, author, published_at), for the publish bar and Undo in the studio.
- The form definition's phone question gains `default_country` (ID) and `allowed_countries` (any / list).

## 4. R2
- Media bucket, new prefix `music/`.
- Accept only `audio/mpeg` and `audio/mp4`, up to 8 MB. The server enforces this; the UI warns above 5 MB.
- Serve with long cache headers and range requests.

## 5. QR codes
- `GET /q/:slug` returns a **302** to `target` (not 301, so the destination can change after printing). Log the scan with `ctx.waitUntil` so the redirect isn't slowed down. An unknown or archived slug redirects to `/`.
- Generate codes as SVG at error-correction level **H**, with the official mark (the circle and heartbeat from `design/v2/brand/abbayouth-pluit-logo.svg`; its text is too small at this size) in the centre, covering 20% or less of the area. Print the short link under the code. Sample: `design/v2/brand/qr-p01.svg`.
- Each printed placement gets its own slug, so scans count per poster.
- Studio › Website › QR codes: list (label, short link, destination, scans, last scan), create and edit, download SVG or PNG.
- **Official logo:** `design/v2/brand/abbayouth-pluit-logo.svg`. Copy it to `public/assets/brand/`. Use it exactly; never redraw or reword it.

## 6. Site-wide behaviour
- **Case preserved:** remove `text-transform: lowercase` from all admin-editable content.
- **Auto-link phone numbers in admin text to WhatsApp** (`https://wa.me/<digits>`), plus emails and URLs. Use `libphonenumber-js` (min metadata) `findNumbersInText` with default country ID.
- **Phone input on the registration form:**
  - Country picker, defaulting to ID.
  - As-you-type formatting.
  - A number starting with `0` is read as the default country; `+code` switches country automatically.
  - Validate when the visitor presses continue, with a specific error message. Store as E.164. Validate on the server too.
- **Music on the public site:** muted by default, with a visible sound button on the spine. Remember the visitor's choice in localStorage. Never autoplay with sound.

## 7. Studio rework
Build to `docs/studio-rework.md` and the `design/v2/studio/` boards:
- light and dark themes;
- five navigation groups and every tab;
- the all-in-one search, role-filtered through `GET /api/studio/search`;
- the Shopify-style Orders and Drops & stock screens, and the combined Sales page;
- the publish bar with Undo;
- no visible scrollbars, plus a scroll-progress line.

## 8. Smoke tests to add
- `/` loads the new home; `/ditl` shows the event; an old `/p/...` pass still verifies; `/ditl/register` redirects.
- A Google sign-in with no role shows "no access". Adding a role grants access on refresh; removing it revokes access on the next request.
- `/q/p01` redirects and the scan count goes up. Changing the target changes the redirect without a reprint.
- The phone field turns `0812…` into +62 and switches on `+65…`; a short number shows an error and the server rejects it.
- A FAQ answer containing a number renders a working wa.me link, with capitals kept.
- Studio search for an order number opens that order. A door-scanner-only role sees no orders or people in search results.

## 9. setup.md requirements
- Keep it start-to-finish. Include sections 1–8 above, the API token scopes for Access (Zero Trust: Access apps and policies edit), and the Google OAuth steps.
- The house rule is that every SETUP.md covers agentic deployment for **both Cloudflare and Firebase**. This repo uses no Firebase, so add a short Firebase section that says so, and outline what a switch to Firebase Auth would need: token verification in the Worker with `jose`; an allowlist at sign-in would need the paid Blaze plan.
- The coding agent must finish with a plain-text summary of the context and a ready-to-paste prompt for the deployment agent.
