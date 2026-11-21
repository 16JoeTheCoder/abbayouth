# Studio rework and site-wide fixes (decided 20 Nov 2026)

Design canvas: "AbbaYouth Studio — admin rework" (https://claude.ai/artifact/WqBkGBhfwbaD8A1ESw9R4F). Repo copies: `design/v2/studio/Main.dc.html` (desktop: every tab) and `design/v2/studio/Mobile.dc.html` (phone: drawer menu, registrations).

## Site-wide fixes
- **Case preserved.** Text an admin enters renders exactly as typed. Remove `text-transform: lowercase` from all admin-editable content. Fixed UI chrome may stay lowercase.
- **Phone numbers auto-link to WhatsApp.** Any phone number in admin text (+62…, 08…, other countries) renders as a `https://wa.me/<E.164 digits>` link. Use libphonenumber-js `findNumbersInText` with default country ID. Emails and URLs are auto-linked too.

## Studio look
- Light and dark themes, with a switch at the top right that is remembered per device.
- **Light:** Archivo 400–700. Ground #F5F4F1, panel #FFF, sidebar #ECEAE5, ink #1A1916, muted #5E5A52.
- **Dark:** Helvetica World Bold for headings and numbers, Helvetica World Regular (`fonts/HelveticaWorld-Regular.otf`) for body. Ground #0E0E10, panel #17171A, ink #F2F2F0, muted #A6A6AC.
- **Accent:** #FFFC00, used only on the primary button and the selected item. No glow, grain or hard shadows. Motion 150–250 ms.
- **No visible scrollbars** on phone or desktop. A 3px scroll-progress line sits under the top bar (ink in light, #FFFC00 in dark). Focus rings inside the drawer are inset so they don't get clipped.

## Structure
- **Navigation:** Dashboard plus four collapsible groups. Event (Registrations, Form, Door scanner); Website (Pages, Photos & music, QR codes, Look); Shop (Orders, Drops & stock, Sales, Import/export); Team (People & roles, Activity, Settings).
  - Desktop: the sidebar collapses to an icon rail.
  - Phone: an off-canvas left drawer with accordion groups. Tables become cards.
- **Dashboard:** a "needs attention" list plus live event and shop numbers. No shortcut cards.
- **Pages editor:** fields on the left, a live preview on the right with a desktop/phone toggle.
  - Edits autosave as drafts. One publish bar ("N unpublished changes · Discard · Publish"), then "Published · Undo".
  - Version history per page.
- **FAQ:** an unlimited list with add, reorder, hide/show and delete. It replaces the fixed faq1–4 fields.
- **Photos:** a thumbnail grid per slot. Flags missing descriptions and empty slots.
- **Music:** upload a track library (warn over 5 MB), choose a track per page (Home, Register, Pass, Shop), volume, loop, master on/off.
  - The public site starts muted with a visible sound button, because browsers block autoplay.
  - Use only licensed or own recordings.
- **Form phone question:** default country (Indonesia +62) and allowed countries (any / only ID).
  - Public field: country picker, as-you-type formatting, `0…` read as the default country, `+code` switches country automatically.
  - Validates on continue with a specific error message. Stored as E.164.
- **Destructive actions** (such as purge) move to Settings › Data with typed confirmation.

## Updates (21 Nov 2026)
- **All-in-one search** in the studio top bar (Ctrl/Cmd+K) finds tabs and records: people, orders, drops/products, QR codes, FAQ questions. Results are filtered server-side by the caller's roles.
- **Sales** (Shop group) replaces "On-site sales": one page for online and on-site sales, with a channel filter, summary numbers, a by-product table, and every sale with a channel chip.
- **Official logo**: `design/v2/brand/abbayouth-pluit-logo.svg` (text "ABBAYOUTH PLUIT"). Use it exactly; never redraw it. The QR centre uses its circle and heartbeat mark.
- **Home spotlight** (section 2) glides to the cursor at a constant speed (~520 px/s) using requestAnimationFrame, and drifts slowly when idle.
