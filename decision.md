# Decisions

Settled before the build (full detail in docs/):

- Everything runs on Cloudflare: one Worker with static assets, D1, R2, Email Sending, Turnstile, Access, Cron. Paid Workers plan ($5/month).
- Domain: abbayouthpluit.com.
- Login: Cloudflare Access with a one-time email PIN. Google can be added later as an Access identity provider, with no code change.
- Roles: creator (josefyang.official@gmail.com), admin, shop_manager, registration.
- Registration form is editable in the studio (form builder with conditions + flow view). Default = team's 7 questions: name, birthday, WhatsApp, email, school/university/work, where, how they heard about XYZ. Instagram and the Abbalove/church questions were dropped. Name, email and WhatsApp are locked core fields.
- Pass QR is HMAC-signed. The 5-digit code is for manual entry only. First scan time is logged silently.
- Shop: D1 is the source of truth for drops. 4 templates and no custom scenes yet. 60-min stock hold, frozen while proof is under review. Shop manager approves payments.
- Abuse limit: blocks on email/WhatsApp only. IP only raises an alert.
- Drops auto-archive 7 days after selling out (editable per drop).
- Attendee data: exported, then purged within 6 months.
- Event photos: all original photos are kept unchanged in `media-library/`, outside any static-assets folder so they never get deployed. A seed script loads them into R2 and the studio lets admins swap any photo into any slot. The logo is not supplied yet, so the site shows the word DITL in the Bootzy font until it is uploaded.

## During build (2026-11-17/18)

- **Brand palette.** Your global note says ink #0D0E10 / paper #F3F2EE / fire #FF5B1F. This project's brief pins a different, explicit palette (black, acid yellow, purples, lime) and says not to redirect it, so the site uses the Dwell in the Light palette. Tell me if the global palette should win.
- **Two-friends photo.** `close1.jpg` is missing, so the "last year" top-middle spot starts with `close 17.jpg` (two singers together). Swap it in studio → photos once you have the right one.
- **Photos are resized on first view.** The first time a size of a photo is shown, the Worker resizes it with Cloudflare Images and stores it in R2; after that it's served from R2/cache. Needs Cloudflare Images enabled (free allowance is plenty).
- **One QR secret for everything.** Pass QRs, order tickets, order links and proof links are all signed with `PASS_SECRET`. Never change it before the event, or sent QRs stop working.
- **Door scan shows no names.** The brief says door responses carry no personal data, so the green "registered" sheet doesn't show the guest's name (the design board did). Admins see names in the studio.
- **Offline door scans** are saved on the phone and checked in when back online. While offline the scanner shows an amber "saved offline" result (it can't verify the signature without the server); staff decide at the door.
- **Phone numbers**: a local number like 0812… is stored as +62812… so lookups (lost QR, find my order, abuse limit) match.
- **Approving without proof**: managers can also approve a pending order (e.g. paid in cash at church), not only ones with uploaded proof.
- **"Notify me" on upcoming drops** downloads a calendar reminder for the opening time (no mailing list to manage).
- **Max 5 drops** is enforced as "published and not yet archived" (live + scheduled + recently sold out), so there can never be more than 5 live.
- **Access policy = Everyone.** Anyone can get a PIN, but only emails with a role in the studio see anything. This means role changes happen only in the studio, never in the Access dashboard.
- **Sample drop** is seeded as a draft and marked "sample" everywhere it shows.
- **Rate limiter fails open.** If Cloudflare's rate limiter has an outage, requests go through rather than blocking real people; Turnstile still applies.
- **Form edits can't break old data.** A published question can't be deleted or change type (retire it and add a new one); old answers export under their last label.
- **Purge** only works within 15 minutes of downloading the full export, and needs typing "DELETE ALL".
- **Helvetica World** is a paid font: confirm the church's web licence before launch.
- **CSV phone numbers** stay as `+62…` in exports. The formula guard still neutralises anything starting with `= + - @` that isn't a plain number.
- **CSV import**: an empty `price_idr` or `max_per_order` cell leaves the current value unchanged; a size listed twice is refused in the preview.
- **Form rollback** to an older version keeps questions added since as *retired*, so their answers stay readable and the rollback always works.
- **Payment proof files** are kept in R2 (not deleted on reject/expiry) as a record; they're private and only reachable through 10-minute signed links.
- **Reserved drop link names**: `bag`, `archive`, `find`, `order` can't be used (the shop uses them).
