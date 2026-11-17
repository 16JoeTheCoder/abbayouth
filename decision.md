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

## During build
