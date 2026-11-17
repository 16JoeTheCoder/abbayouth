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

- Event photos: all original photos are kept unchanged in `media-library/` at the repo root, outside any static-assets folder so they never get deployed. A seed script loads them into R2 and the studio lets admins swap any photo into any slot. The photos used by the screens start as the best matches by description (listed in `media-library/manifest.json`); the two-friends photo (close1.jpg) went missing from the source folder and still needs the owner. The logo is not supplied yet, so the site shows the word DITL in the Bootzy font until it is uploaded.

## During build
