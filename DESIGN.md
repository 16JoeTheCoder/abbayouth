# DESIGN.md

Sources of truth: `design/v2/home/AYHome2.dc.html` (home), `design/v2/studio/Main.dc.html` + `Mobile.dc.html` (studio), `design/*.dc.html` + `design/tokens.json` (v1 event, shop, scanner). Brand mark: `design/v2/brand/abbayouth-pluit-logo.svg` (never redrawn).

## Community home (`public/css/home.css`)
- **Type:** Helvetica World Bold only, tracking -.03em (headings -.06/-.07em, line-height .8–.86). Display max 150px (featured), section heads 84–96px desktop, 46–64px phone.
- **Colour:** night `#000`, cream `#F4EDE1`, ink `#16120E`, line `#DDD2C0`, mute `#6E6255`, body `#3B332B`, gold `#FFD27A`, event yellow `#FFFC00` (buttons, shop, pill), lime `#DFF459` (hover), LED teal `#19E0C8` + red `#FE011F` (featured title split only), lavender `#C7B3E0`, deep `#290080` (spine lines), wordmark `#2B241D`.
- **Layout:** 72px spine (desktop) + full-height sections with 64px gutters; phone: stacked sections, 16px gutters, 64px bottom bar. No scroll-jacking.
- **Motion:** spotlight mask glide 520 px/s (idle Lissajous 120 px/s); lookbook 48s drift; menu `cubic-bezier(.16,1,.3,1)` .55s; wordmark spring `cubic-bezier(.34,1.56,.64,1)` .7s after 380ms idle. Transform, opacity and mask only. Reduced motion: none of it.

## Studio (`public/css/studio.css`)
- **Light:** Archivo 400–700; ground `#F5F4F1`, panel `#FFF`, sidebar `#ECEAE5`, line `#DCD8D0`, ink `#1A1916`, mute `#5E5A52`.
- **Dark:** Helvetica World Bold (headings, numbers) + Regular (body); ground `#0E0E10`, panel `#17171A`, ink `#F2F2F0`, mute `#A6A6AC`.
- **Accent:** `#FFFC00` only on the primary button, the selected nav dot, the avatar and the dark-mode switch. Status chips: warn / ok / bad / neutral tokens per theme.
- **Shape:** 12px panels, 8px controls, 36px controls desktop / 44px phone. Shadows only on floating layers (search results, toasts, publish bar, dialogs).
- **Chrome:** no visible scrollbars; 3px scroll-progress line under the top bar (ink light / yellow dark); inset focus rings in the drawer; motion 150–250ms.
- **Patterns:** tables become cards under 900px; detail panels slide in from the right (full screen on phone); one publish bar for drafts.
- TGBTG shop (Dec 2026): `public/css/tgbtg.css` uses the same tokens; Archivo variable (wdth 62–125) is self-hosted as `fonts/archivo-var.woff2`. One cream section per page (how it works).
