# DITL shop — context and decisions

Shop feature for the AbbaYouth XYZ site (abbayouthpluit.com). Merch drops raise funds for mission trips. Nothing is built yet: this file is the design and architecture brief.

Design canvas: "Dwell in the Light — Web App Screens", page "shop drops" (https://claude.ai/artifact/QWTFz8acBu77ieWDLXKCik).
The boards are **starter templates** to show the team. Each real drop gets a custom look that matches its merch.

## 1. Brand and look
- The brand sits under AbbaYouth XYZ. It is permanent; each drop can carry its own vibe.
- Black studio feel in the style of a premium global fashion shop. Clean, smooth motion (one easing curve: expo-out, `cubic-bezier(.16,1,.3,1)`).
- **Fonts:** Helvetica World Bold for all text, Archivo Expanded (wdth 125, wght 700 to 900) for hero headings and the stock number. No Bootzy in the shop.
- **Colour:** black ground and #F2F2F2 text; #FFFC00 for the primary button and the stock number; #DFF459 lime for live/ready states; soft colour glows (#FF6300, #D400FF, #FE011F, #7B00FF) behind products that grow as you scroll. No hard offset shadows and no text glow.
- **Rules:** 14px minimum text, 44px minimum tap targets, visible yellow focus ring, `prefers-reduced-motion` respected.
- **Sold out** must be unmistakable: a clear "sold out" stamp, the add button disabled, and the stock count at 0.

## 2. Screens (starter templates, desktop 1440 + mobile 390)
1. **Shop home:** featured drop hero, "next drop" countdown, "live now" row (up to 5 drops, each showing how many are left), archive strip, footer.
2. **Product: scroll zoom** (hoodie): scroll or arrows zoom into product details; captions crossfade; progress rail at the top.
3. **Product: lineup** (tee): models of different heights stand in a line, the crowd blurs, one model steps forward; stock appears at the end.
4. **Limited drop:** blurred hero and a countdown that becomes a large "N left", and "notify me" turns into "add to bag".
5. **Archive:** grid of sold-out drops with stamps.
6. **Merch table (studio, on-site):** "sell" mode (size tap with stock per size, running total, undo, paid cash / paid qris) and "collect" mode (scan the order QR, check the name, mark collected).

The product pages show price, the stock number, a stock bar, sizes and a size guide, add to bag, and pickup/payment details.

Still to design: bag, checkout, payment proof upload, order ticket, find my order, the "complete your payment" banner, the full studio (products, editor, orders, media, content, theme, roles).

## 3. Architecture
**A drop is data plus a template plus an optional scene. It is never a hand-coded page holding stock.**
- **Data (D1):** drops, products, variants, stock, prices, orders. The single source of truth.
- **Templates (repo):** 3 or 4 coded layouts, all reading drop data. Starters: scroll zoom, lineup, limited, poster.
- **Scene (optional, repo only):** a custom animation module with a fixed contract, `mount(el, drop)` / `destroy()`, in `scenes/<slug>/`.
- **Manifest:** `drops/<slug>/drop.json` holds slug, name, template, scene, status, opens_at, the image-slot map and copy.

**Adding a drop without code:** Studio → new drop → pick a template → upload images to the slots (stored in R2, auto-resized, lazy-loaded, high resolution) → add products, variants and stock → schedule. The shop home, nav and archive index it automatically.

**Adding a custom drop with code:** push it to the repo → the Cloudflare Pages build checks the manifest against a schema and checks the scene contract → deploy. A bad manifest fails the build, never the live site. A scene that throws falls back to the plain template.

**Decided: admins cannot upload code** through the studio (XSS risk on a site with buyer data). The studio takes only images, copy and manifest fields.

**Live drops:** at most 5 live at once. Lifecycle: upcoming → live → sold out (stays visible a few days with the stamp) → archived automatically, or manually.

## 4. Orders and payment
- **Bag:** kept in localStorage, persists across visits.
- **Checkout:** name, WhatsApp and email, plus a Turnstile bot check.
- **Hold:** the server creates the order and holds stock for 60 minutes. The hold lives on the server; the browser only shows the timer.
- **Banner:** a calm banner on every page shows the time left to pay (counting down from the order time, max 1 hour) with a link back to the order.
- **Payment:** QRIS or bank transfer only, no gateway. The buyer uploads proof on the site (stored in R2).
- **Alerts:** an email to an address set in the admin panel, plus a "message manager" button that opens wa.me with a prefilled message (order id, name, items, subtotal). The manager's WhatsApp number is also set in admin. No WhatsApp group bot (the Business API is paid and outside Cloudflare).
- **"Problem with checkout?"** link opens the manager's WhatsApp.
- **Approval:** the approval team marks orders paid → the buyer gets a ticket with a QR and their name (no typed code) → collected at church after the QR is scanned and the name checked. Lost ticket: find my order by name plus WhatsApp.
- **Abuse limit:** 3 unpaid orders in a row within 24h, checked per email, WhatsApp number and IP on the server (a browser flag is used only as a UX hint), blocks new orders for 24h and emails the details to admins.
- **Stock shown** = total − (paid + active holds). Expired holds are released by cron.
- **No delivery:** pickup at church only. Stock is also sold on site during events.

## 5. Stock
- No fixed batch size. Shop managers can add inventory, set or override counts, and mark items sold.
- On-site sales from the merch table come off the same live count.
- The stock number is shown large and bold beside the product image.

## 6. Roles (Cloudflare Access email PIN, Google later)
- **Creator:** everything, plus adding and removing admins.
- **Admin:** everything.
- **Shop manager:** products, variants, stock, prices, orders, shop images and text, the merch table. Cannot see registration data.
- **Registration:** the door scanner only.

## 7. Data and tools
- **Sheets:** CSV import and export (no live Google Sheets sync).
- **Stack:** all on Cloudflare: Pages, Workers, D1, R2, Email, Turnstile, cron.
- **Funding meter:** postponed; a slot is left in the layout.

## 8. Build notes
- Recommended skills: impeccable (design), gsap-scrolltrigger and gsap-core (motion), cloudflare:web-perf (speed), cloudflare:turnstile-spin (bots).
- Performance: compressed responsive images, lazy loading, motion only on transform, opacity and filter.
- Helvetica World is a paid font: confirm the church has a web licence before launch.
- The canvas boards' "design preview" toggles must not ship.
- Repo keeps `decision.md` and `log.md`. Build only after an explicit "build".
