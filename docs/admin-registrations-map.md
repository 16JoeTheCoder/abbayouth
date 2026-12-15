# Admin registrations map

- `src/lib/auth.js` — roles/capabilities. `CAN.attendees` opens the admin registrations view; `CAN.bulk` gates admin-only Bulk Add (creator/admin only; lower roles denied).
- `src/routes/studio.js` — `/api/studio/attendees*`. `GET /attendees` returns rows + form versions; `POST /attendees/bulk` (`bulkAdd`) validates shared email + per-row name + community answer, inserts one record per attendee (`source='admin_bulk'`, `created_by=admin email`, unique id/code, shared email, null WhatsApp, optional answers omitted), audits, and sends one bundled pass email. Admin edit allows blank WhatsApp.
- `src/routes/event.js` — public `/api/register`, pass/resend/lost; public form validation still uses full `checkAll`.
- `public/js/shared/form.js` — pure form engine. `communityQuestion(def)` finds Question #8; `check`, `optionsOf`, `optionLabel`, `answerText` reused by bulk.
- `public/js/shared/export.js` — CSV export includes core fields, current/retired question columns; missing/null bulk answers export blank.
- `src/lib/email.js` — `passEmail` (single) and `bulkPassEmail` (one shared-email email with all pass QRs, names, codes).
- `public/js/studio/v-event.js` — admin Registrations view. `regView` renders "Bulk Add" only when `S.boot.caps.bulk`; `bulkDialog` has step 1 (shared email, paste names, + Add Row, apply-to-all Q8) and step 2 confirmation.
- `migrations/0003_admin_bulk_registrations.sql` — rebuilds `registrations`: removes UNIQUE(email), makes WhatsApp nullable, adds `source`/`created_by`, indexes email/source.
