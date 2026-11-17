# Dwell in the Light (DITL): design decisions and data, for the build prompt

Purpose: hand this to the main model so it can write one detailed build prompt. Everything below is a decision already made unless marked OPEN. Design source: Claude artifact "Dwell in the Light: Web App Screens" (https://claude.ai/artifact/QWTFz8acBu77ieWDLXKCik), 8 boards. Nothing has been built yet; this is a design-only canvas.

## 1. Event
- Name: Dwell in the Light (DITL), Christmas celebration by AbbaYouth XYZ.
- Date and time: 19.12.26, 4pm. Location: "4th floor". OPEN: venue name and street address (the pass screens show the placeholder "[venue name], 4th floor").
- Entry free. Audience: Indonesian teens and students, mostly church youth. Copy is English only. OPEN: bahasa Indonesia toggle.
- Voice: warm, lowercase, casual ("you're invited, my friend", "A few quick questions, one minute.").

## 2. Brand and look (pinned by the user, do not redirect)
- Reference: "Home C, party split, night".
- Palette: #000 ground, #FFFC00 acid yellow (primary/CTA), #711C92 and #7B00FF purples (borders, hard shadows), #DFF459 lime (success, secondary CTA), #FF6300 orange (glow), #FE011F red (gradients only), #D400FF (gradient). Extra text tones: #C7B3E0 lavender, #A8B84C olive, #9A7BBD placeholder, #E9DDF5, panel #0B0012. Scanner error red darkened to #C70018 for white-text contrast.
- Fonts: Bootzy (display, `fonts/Bootzy.ttf`) and Helvetica World Bold (`fonts/HelveticaWorld-Bold.otf`). Base text-transform is lowercase; data (names, emails, phones, churches, textarea) is forced `text-transform: none`.
- Effects: orange text-glow plus hard offset purple shadow (e.g. `5px 5px 0 #7B00FF`), radial purple/orange halos, duotone photos (SVG filter `#duo-lagoon-c`) with a halftone overlay (`.ph`), grit noise layer, mix-blend screen. All intentional; the detector flags them as glow/halo and these are false positives for this brief.
- Tokens file: `project/ds/dwell-in-the-light/tokens.json`.
- Accessibility floor set after critique: body or helper text 14px minimum (most 15 to 16px), tap targets 44px minimum, visible `:focus-visible` ring (2px #FFFC00), `aria-pressed` on toggle buttons, `prefers-reduced-motion` respected on slides and scanner beam.

## 3. Screens (8 boards)
Desktop boards 1280x720 (home fills viewport); mobile boards 390x844; admin 1280x860.

1. **Home desktop** (`Main.dc.html`): 6 full-viewport sections that snap sideways (translateX). Order: welcome, last year, how it works, the verse, questions, register. Top header: logo, a 6-segment nav (labels above; each segment is a button with aria-label and `aria-current`), and a register link. Segment fill: past and current at 100%, the next segment fills with scroll progress, the current one shrinks when scrolling back. Controls: right/down arrow = next, left/up arrow = previous; wheel scroll accumulates to a threshold (prop, default 260, range 100 to 600) then advances, with a 600ms lock after a move and a 420ms idle reset; the root has `tabindex=0` and is focused on mouse enter; no global keydown handlers; non-current slides get `inert`. No arrows or scroll cue on screen. OPEN: a "scroll" hint on slide 1. Register CTAs link to the register page.
2. **Home mobile** (`HomeMobile.dc.html`): same 6 sections stacked vertically (translateY), same segmented top bar with a "01 / 06" current-section label, touch swipe handlers, bottom "register free" bar on middle slides.
3. **Register desktop** and 4. **Register mobile** (`RegisterDesktop/Mobile.dc.html`, identical logic): one question per screen. Desktop: 7fr/5fr grid, wide crowd photo left, form right. Mobile: question, input and Continue are top-anchored so the on-screen keyboard never covers them (build must use `100dvh` plus `visualViewport`). Progress segments, "n / total", back button, focus moves to the new input on step change, Enter advances, `enterkeyhint`, `inputmode`, `autocomplete` set per field.
5. **Pass desktop** and 6. **Pass mobile** (`PassDesktop/Mobile.dc.html`): "QR receipt". Card with QR (176px on mobile), big 5-digit code (letter-spacing .14em), tear line, name / where / date cells, "admit one". Buttons: save image and resend email only. Instruction: "Show this at the door. This link always reopens your pass."
7. **Admin** (`Admin.dc.html`): see section 6.
8. **Scanner** (`Scanner.dc.html`): see section 7.

## 4. Registration form (exact flow)
Steps in order, one per screen:
1. name (required, 2+ chars) "what's your name?"
2. email (regex validated) "where do we send your pass?" hint: one registration per email
3. whatsapp (required, 8+ digits) hint: include country code
4. instagram (optional, button reads "skip" while empty)
5. abbalove member? yes / no
6. only if member = no: "do you attend a church?" yes / no
7. only if attend = yes: church name (2+ chars)
8. review
Rules: changing member or attend clears dependent answers (member change clears attend and church; attend = no clears church). Member = no and attend = no stores church as "no church". School/university question was removed. Wallet pass removed.
**Edit from review**: tapping "edit" on one row opens only that question with a lime badge "editing one answer, then back to review", button reads "save", back becomes "cancel". After saving it returns straight to review; if the edit opens new required steps (e.g. member changed to no), only the unanswered ones are asked, then review. Review "register" submits.

## 5. Data model (proposed from the designs)
Registration: id, name, email (unique, lowercased), whatsapp, instagram (nullable, store without @), is_abbalove_member (bool), attends_church (bool|null), church_name (nullable; null for abbalove members, "no church" represented by attends_church = false), code (5 digits, random, unique), registered_at, checked_in_at (nullable).
Code: 5 random digits, no prefix, easy to type; unique constraint with retry on collision. QR payload = the code (or a URL ending in the code). The design shows a pseudo-QR placeholder (not scannable): the build needs a real QR generator.
CSV export columns (exact): `name,email,whatsapp,instagram,abbalove_member,church,registered_at,checked_in_at`. abbalove_member = yes/no; church empty for abbalove members and for "no church"; instagram without @; times as `YYYY-MM-DD HH:mm` 24h local; header row; CRLF line endings; RFC 4180 quoting; cells starting with = or @ prefixed with `'` to block spreadsheet formula injection; UTF-8 with BOM; filename `ditl-registrations-2026-12-19.csv`; exports exactly the current filter + search result.

## 6. Admin
- Auth: Google sign-in (footer shows "signed in with google"). OPEN: allowed admin emails list.
- Header: "sample data" tag (remove in build), buttons "open door scanner" (links to scanner) and "export csv".
- Stat tiles: registered, checked in, abbalove members, no church.
- Search: name, email, church, whatsapp, instagram.
- Filter chips with live counts: all, checked in, not yet, abbalove, other church, no church. **Default filter: "not yet"** (door use). Non-abbalove with a church = "other church"; "no church" is its own filter (decision: filterable for follow-up).
- Table columns: name+email, whatsapp, church, status, actions. Instagram and registered time are in CSV only. Sticky header, min-width 900px.
- Row actions: check in / undo check in toggle, edit. A 6-second "undo" toast follows every toggle. OPEN: edit dialog is not designed.
- CSV dialog: preview textarea, "copy csv", "download .csv", Esc closes. (Artifact sandbox blocks some downloads; real build should use a normal download.)

## 7. Scanner (volunteer, phone, loud room)
- Camera view with scan beam, torch button, header tally "n / total checked in" (placeholder "96 / 140"), manual 5-digit code input (`inputmode=numeric`, `maxlength=5`).
- Only two results, by decision: **valid** (lime sheet, "registered", "enjoy your event", member badge) and **not valid** (red sheet, "Send them to the registration team so we can fix it."). No "already used" state. A "scan next guest" button (56px) resets.
- Rationale: data that does not match is a registration-team problem. OPEN (user declined for now): duplicate-scan warning, i.e. a QR screenshotted and shared would show valid twice; cheapest mitigation is to log first scan time silently and show the tally.
- Canvas-only "design preview" switcher (ready/valid/bad) must not ship.

## 8. Tech direction
- Noted earlier: Cloudflare Pages (front end), D1 (database), Resend (email with pass), Cloudflare Workers/Functions for the API. Domain context: josefyang.com on Cloudflare, free tier, subdomain scheme. OPEN: final subdomain.
- Needed pieces: registration API with unique-email check and code generation; pass page by code (permalink, "always reopens your pass"); email send on register and "resend email"; QR image generation and "save image" (canvas/PNG); admin API with Google OAuth gate; check-in endpoint (idempotent); scanner with camera decoding (BarcodeDetector with a JS fallback such as jsQR) and offline-tolerant behaviour at the door (OPEN: offline mode).
- Layout rules for the build: use `100dvh`, `visualViewport` for keyboard-safe forms, persist in-progress registration to sessionStorage (OPEN item from critique), sideways snap on desktop only and vertical on mobile.

## 9. Critique results (for prioritising)
Heuristic score 26/40; screens average about 7.5/10 (register mobile 8.5 best, admin 6.5 lowest). Already fixed: sizes/contrast, venue placeholder, aria-pressed, slide inert, scroll lock, admin default and undo, scanner tally. Still open: bahasa copy, walk-in registration shortcut for volunteers, form-progress persistence, duplicate-scan handling, venue address, a "lost my QR?" path on the pass page, offline scanner.

## 10. Preferences for the build (from the user's standing rules)
- Do not start building until the user says "build". A request for the plan means plan only.
- Lean code: skip anything that costs a lot and adds little.
- Say exactly where to run each command (which terminal).
- Keep `decision.md` (mid-program decisions for the user) and `log.md` (keeps the AI on track) in the repo.
- Short replies.
