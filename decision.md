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

## v2: community home + studio rework (2026-11-21)

- **Branch.** Built on `v2-community-studio` as the brief asked; one PR into `main`, not merged by me.
- **No interview for PRODUCT.md.** The design skill normally asks you questions first; your build prompt and docs already answered them, so I wrote `PRODUCT.md` and `DESIGN.md` from them.
- **Palette.** Your global note (ink / paper / fire) still loses to the pinned boards, as in v1: the home uses the board's black + cream + event yellow, the studio uses the board's light/dark tokens.
- **Fonts.** Archivo for the light studio comes from `@fontsource/archivo` (self-hosted). Same font as Google Fonts, but no CDN: your house rule says so and the site's security policy blocks Google Fonts anyway. Helvetica World Regular is cut down to Latin (21 KB). The web licence question for Helvetica World is still open.
- **Pill on the spine.** The board switches the pill by section; your prompt says "register · Nd until the event, then this sunday". I followed the prompt: it's date-based.
- **What gets drafts.** Words, FAQ and the two home lists (serving teams, lookbook) go through draft → publish → undo. Photos, music, colours and QR codes still change straight away (they were already safe and instant, and an extra step there would slow the team down). Every one of those is logged in Activity.
- **Undo = a new version.** Undo and Restore never delete history; they publish the old values as a new version, so you can undo an undo.
- **FAQ lives on the Dwell in the Light page.** The old faq1–4 text moved into rows (your edits kept, empty ones skipped). The old values stay in the database untouched.
- **Featured.** Three choices in Pages › Home: the event until the evening is over (event start + 8 hours) then a message (default), always the event, or always the message.
- **Serve sign-up** reuses the registration form engine and page at `/serve`, restyled cream/ink. Sign-ups show under Registrations › Serve sign-ups with "Mark contacted". The team picked on the home page is pre-selected.
- **Lookbook frames** show live price and "N left" only when linked to a product in a live (or sold-out) drop; otherwise just the name, so a draft drop never leaks.
- **Door-scanner role and search.** Door-only accounts still can't open the studio at all (same as v1), so search answers 403 for them. Shop managers search orders/drops but never see registrations.
- **One role per person** in People & roles (a dropdown). Old accounts with two roles show both as a locked chip until someone changes them.
- **Purge** moved to Settings › Data and now needs you to type `DELETE` (was `DELETE ALL`). It still deletes **all** registrations and still only works within 15 minutes of downloading the full export. The board said "older than 6 months"; I kept "all", because your 6-month rule is "export, then purge everything", and a partial delete would leave data behind.
- **Phone numbers.** libphonenumber-js "min" metadata (≈180 KB, only loaded by the register/serve pages and the studio). Numbers already stored by v1 still match lookups. Old published forms (no country settings) behave as "Indonesia, any country allowed".
- **QR scans** store time, phone/tablet/desktop and country only. No IP, no browser string.
- **Images** stay WebP from the existing resize pipeline (no AVIF): every browser your visitors use reads WebP, and AVIF would double the resize work.
- **Music** only plays after a tap. If a visitor turned sound on before, it resumes on their first tap or key on the next page (never by itself).
- **Animation library.** GSAP stays the project's one library (shop drops). The home needs none: CSS plus one small rAF loop for the spotlight.

## TGBTG drop 01 + new home (2026-12-15)
- **One drop, one shop.** TGBTG is seeded by `migrations/0004_tgbtg.sql` as drop `tgbtg` (template `lineup`, `copy.hub: true`). A hub drop has no page of its own: `/shop/tgbtg` redirects to `/shop`, and each piece lives at `/shop/tgbtg/<product-slug>`.
- **Product slugs.** New column `products.slug`. Seeded products have fixed slugs; products made later in Studio have none and fall back to a slug of their name. Renaming a seeded product in Studio keeps its URL.
- **Colours are variants.** Studio has no colour field, so a colourway is encoded in the variant label as `colour · size` (`blue · m`). The item page splits on ` · `. Labels without a dot are plain sizes. This keeps stock per colour and size in the existing tables, CSV import and holds.
- **Seeded as draft with 0 stock.** Nothing can be bought until someone sets real counts (`docs/tgbtg-stock.csv` via Studio › Shop › Import, or per variant) and publishes the drop. Sizes are s–xl as a placeholder.
- **Photos are static assets, not the media library.** 39 WebP photos in `TGBTG/` are resized to 640/1200/1800 in `public/assets/tgbtg/`. Which photo belongs to which piece and colour is in `public/js/tg/looks.js` (by what each photo shows, not only its file name). Jorts have no dedicated shots, so their frames are crops of full-body shots. Products added later in Studio still render with a fallback look.
- **No archive.** First merch run: archive page and nav removed, `/shop/archive` redirects to `/shop`. Studio's shop "sections" hooks on the old hub are gone; the hub is now built from the drop data alone.
- **Site nav.** Bag icon (only when the bag has items), merch, register. Home and shop share one bag: localStorage `ditl.bag` plus an `ay-cart` window event. `/shop/cart` redirects to `/shop/bag`.
- **Logo.** New round AbbaYouth badge (cream square removed) at `public/assets/brand/ay-logo-*.webp`, favicon and apple-touch icon. The old SVG stays because the QR code generator reuses its geometry. DITL event pages keep the DITL wordmark.
- **Home port.** Ported from the approved landing design (`design/home`): CSS in `css/ay.css`, script in `js/ay-home.js` (CSP forbids inline scripts), fonts self-hosted, Lenis 1.1.13 vendored. The event countdown reads `event_at` from Studio settings. Serving teams, Sunday time and address are now written in the page (not Studio) because the Studio values still held placeholders; footer blurb, credit and serve button stay Studio-editable.
- **Motion.** GSAP + ScrollTrigger only, every scroll effect scrubbed or reversed, intro tweens never share a property with scroll tweens. Reduced motion gets a static page.

## TGBTG goes public, in person (2026-12-15, overnight build)
- **One tee.** Black and white tees merged into `tee` ("tgbtg tee", Rp 150.000) with three prints: black jesus, black worship, white crossword. Old `black-tee` and `white-tee` rows are switched off (kept for history); their URLs 301 to `/shop/tgbtg/tee`. Six pieces, six own pages (`public/_pages/tg/<slug>.html`, each with its own CSS/JS on a shared kit `js/tg/kit.js`).
- **In-person mode.** `copy.online = false` on a drop: it stays live whatever the stock says, the bag and checkout are hidden, the server rejects checkout for it, and the pages say "order in person or at our booth at Dwell in the Light, Sat 19.12, 4pm". The switch lives in Studio › Drops & stock › the drop's editor ("Online orders"). Migration `0005_tgbtg_open.sql` publishes the drop in this mode.
- **Drop edits keep switches.** `cleanCopy` keeps `online` and `hub` from the old copy unless the edit sends them, so saving the drop in the advanced editor never turns online orders back on.
- **Descriptions** are generic, from the product names and colourways, for the merch team to edit in Studio.
- **Menu.** Shop pages use the home nav (`css/nav.css`, `js/tg/menu.js`): chapter marker, merch, register, bag only when online and filled, and a mini countdown to `event_at` that shows after the first section and hides once the event has started.
- **Home.** Section type and the room frames are sized by height as well as width so nothing is cut off on 1366x768 laptops. Merch links go to `/shop`.
- **Studio shop editor.** Three panes: pieces with show/hide switches, the piece form with a colour × size stock grid, and a live preview of the real item page (desktop or phone). The old drop editor stays under "Advanced".

## PR 7: speed, Merch admin, phone, SEO, words editor (2026-12-16)
- **Speed.** Photos lazy below the fold, hero in phone and desktop sizes, one subset display font (archivo-900w), `_headers` for long-lived fonts/vendor/photos, CSS links carry `?v=<deployed version>`. Scripts are not versioned: a module loaded as `app.js?v=x` and imported as `./app.js` runs twice, so `/js` is revalidated on each visit instead. Public HTML is kept 60 s at the edge; Studio publishes purge it (per data centre, so another region can show the old page for up to a minute). Phones skip GSAP/Lenis on the home page: native scroll, CSS effects, always something on screen.
- **Names.** aboveall is the merch brand; "to god be the glory" is drop 01. "tgbtg" stays as the drop's short name (marquee, shop hero, product names in data, which the merch team can rename in the editor).
- **Stock.** Each colour and size is in stock or out (`variants.in_stock`, migration 0006). Counting stock, online orders and showing Orders/Sales in the menu are Settings › Shop switches, all off. Online orders is now one site switch; the old per-drop switch is ignored. When not counting, an order is recorded with stock_state `released`.
- **Footer.** One abbayouth xyz footer on every public page, from `src/foot.js`. Instagram https://www.instagram.com/abbayouthxyz/ (found by search), YouTube https://www.youtube.com/c/abbalovexyz.
- **SEO.** Titles and descriptions per page, canonical links, JSON-LD (Church with "XYZ Church", "Gereja XYZ Pluit" and other names, the next Event, Product + BreadcrumbList per piece), sitemap with every visible piece. Church facts (HOM 3rd floor, Jl. Pluit Raya 40–43, Sunday 10:00) are written in `src/seo.js`.
- **Words editor (Ctrl+K).** Every word written in the HTML of home, /ditl, register, /shop and the six piece pages is indexed (id = hash of the text). Edits are drafts (entity `text`) and publish to kv `t:<file>#<id>`; pages swap them in while streaming. Words drawn by scripts (prices, countdown) and serve/privacy/terms are not included; Studio-wired fields open their own editor. If a page's original sentence changes in code, its edit stops matching and the new sentence shows.
