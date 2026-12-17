// Everything the studio can edit, with its default. Layout code reads only these keys,
// so nothing an admin types can break a page. Defaults live in code; D1 holds overrides.

// group → which studio Pages-editor page the field lives on.
const PAGE_OF = { event: 'ditl', home: 'ditl', register: 'register', pass: 'pass', shop: 'shop', aboveall: 'shop', 'aboveall-verses': 'shop', ay: 'home', sun: 'home', serve: 'home', merch: 'home', foot: 'home', who: 'home', feat: 'home' };
const C = (group, label, def, max = 120, multiline = false, extra = {}) => ({ group, page: PAGE_OF[group], label, def, max, multiline, ...extra });

export const CONTENT = {
  // Event details
  'event.name': C('event', 'event name', 'dwell in the light', 40),
  'event.kicker': C('event', 'small line above the title', 'abbayouth xyz · christmas celebration', 60),
  'event.date': C('event', 'date chip', '19.12.26', 14),
  'event.time': C('event', 'time chip', '4pm', 10),
  'event.floor': C('event', 'place chip', '4th floor', 20),
  'event.venue': C('event', 'venue on the pass', '[venue name], 4th floor', 50),
  'event.when': C('event', 'date + time on the pass', '19.12.26 · 4pm', 30),
  // Home slides
  'home.nav.welcome': C('home', 'nav label: welcome', 'welcome', 16),
  'home.nav.lastyear': C('home', 'nav label: last year', 'last year', 16),
  'home.nav.steps': C('home', 'nav label: how it works', 'how it works', 16),
  'home.nav.verse': C('home', 'nav label: the verse', 'the verse', 16),
  'home.nav.faq': C('home', 'nav label: questions', 'questions', 16),
  'home.nav.register': C('home', 'nav label: register', 'register', 16),
  'home.header.cta': C('home', 'header button', 'register', 16),
  'home.hero.cta': C('home', 'first slide button', 'get your pass', 24),
  'home.invited.title': C('home', 'slide 2 title', 'you’re invited, my friend', 40),
  'home.invited.body': C('home', 'slide 2 text', 'The continuation of AbbaYouth XYZ’s Christmas, one floor of light, music and friends.', 140, true),
  'home.steps.title': C('home', 'slide 3 title', 'three steps to the door', 40),
  'home.step1.title': C('home', 'step 1 title', 'register', 20),
  'home.step1.body': C('home', 'step 1 text', 'A few quick questions, one minute.', 60),
  'home.step2.title': C('home', 'step 2 title', 'get your qr', 20),
  'home.step2.body': C('home', 'step 2 text', 'Yours for good, also in your email.', 60),
  'home.step3.title': C('home', 'step 3 title', 'scan in', 20),
  'home.step3.body': C('home', 'step 3 text', 'Show it at the door on the 19th.', 60),
  'home.verse.text': C('home', 'verse', '“If we walk in the light, as he is in the light, we have fellowship with one another.”', 200, true),
  'home.verse.ref': C('home', 'verse reference', '1 john 1:7', 30),
  'home.faq.title': C('home', 'questions title', 'questions', 20),
  'home.final.title': C('home', 'last slide title', 'you’re invited', 30),
  'home.final.cta': C('home', 'last slide button', 'register free', 24),
  'home.final.line': C('home', 'last slide small line', 'dwell in the light · 19.12.26 · 4pm · 4th floor', 70),
  // Community home (/). Bracketed text is a placeholder for the team to replace in the studio.
  'ay.featured.mode': C('feat', 'What the first screen shows', 'auto', 10, false, { choices: [['auto', 'The event until it’s over, then the message below'], ['event', 'The event (Dwell in the Light)'], ['message', 'The message below']] }),
  'ay.featured.kicker': C('feat', 'Small line above the title', 'abbayouth xyz presents', 60),
  'ay.featured.title': C('feat', 'Title', 'dwell in\nthe light', 60, true),
  'ay.featured.meta': C('feat', 'Details next to the countdown', '19.12 · 4pm\n4th floor · free', 60, true),
  'ay.featured.cta': C('feat', 'Button text', 'get your pass', 24),
  'ay.featured.href': C('feat', 'Button link', '/ditl', 200, false, { link: true }),
  'ay.featured.msg.title': C('feat', 'Message: title', 'see you\nthis sunday', 60, true),
  'ay.featured.msg.line': C('feat', 'Message: line under the title', 'Teens and students in Pluit. Every week, all year.', 140, true),
  'ay.featured.msg.cta': C('feat', 'Message: button text', 'plan your visit', 24),
  'ay.featured.msg.href': C('feat', 'Message: button link', '#sundays', 200, false, { link: true }),
  'ay.who.title': C('who', 'Who we are: title', 'a crowd,\nnot an audience.', 60, true),
  'ay.who.body': C('who', 'Who we are: text', 'We’re AbbaYouth XYZ, teens and students in Pluit. [Two sentences on what a normal week looks like and who’s welcome.]', 320, true),
  'ay.who.hint': C('who', 'Who we are: hint on the photo', 'move to light it up', 40),
  'ay.sun.title': C('sun', 'Sundays: title', 'church,\nevery sunday.', 60, true),
  'ay.sun.time': C('sun', 'Service time', '[time]', 20),
  'ay.sun.body': C('sun', 'Sundays: text', 'Every week, all year. No sign-up, no dress code, just come. [venue name], 4th floor, [street], Pluit.', 320, true),
  'ay.sun.address': C('sun', 'Address (footer)', '[venue name], 4th floor\n[street], Pluit', 120, true),
  'ay.sun.maps': C('sun', 'Google Maps link', '', 300, false, { link: true }),
  'ay.sun.wa': C('sun', 'WhatsApp number for first-timers', '+62 811-1388-770', 24),
  'ay.sun.card': C('sun', 'Photo caption', 'a normal sunday', 40),
  'ay.sun.flow1': C('sun', 'Sunday part 1', 'worship', 24),
  'ay.sun.flow2': C('sun', 'Sunday part 2', 'a message', 24),
  'ay.sun.flow3': C('sun', 'Sunday part 3', '[after]', 24),
  'ay.serve.title': C('serve', 'Serve: title', 'serve\nwith us', 40, true),
  'ay.serve.body': C('serve', 'Serve: text', 'Every Sunday is run by youth volunteers. Pick a team, sign up, and a team lead will message you.', 240, true),
  'ay.serve.cta': C('serve', 'Serve: button', 'sign up to serve', 24),
  'ay.merch.title': C('merch', 'Merch: title', 'wear the light', 40),
  'ay.merch.body': C('merch', 'Merch: text', 'The first AbbaYouth drop. Every piece funds our mission trips.', 200, true),
  'ay.merch.cta': C('merch', 'Merch: button', 'shop the drop', 24),
  'ay.foot.blurb': C('foot', 'Footer: about line', 'Teens and students in Pluit, figuring out faith together.', 140, true),
  'ay.foot.ig': C('foot', 'Instagram link', 'https://www.instagram.com/abbayouthxyz/', 200, false, { link: true }),
  'ay.foot.yt': C('foot', 'YouTube link', '', 200, false, { link: true }),
  'ay.foot.give': C('foot', 'Give link', '', 200, false, { link: true }),
  'ay.foot.credit': C('foot', 'Footer: credit', 'built by josef', 40),
  // Register
  'register.intro': C('register', 'intro line', 'A few quick questions, one minute.', 80),
  'register.review.title': C('register', 'review title', 'all good?', 24),
  'register.submit': C('register', 'register button', 'register', 20),
  'register.next': C('register', 'continue button', 'continue', 20),
  'register.closed.title': C('register', 'closed: title', 'registration is closed', 40),
  'register.closed.body': C('register', 'closed: text', 'Thanks for the love. Registration for Dwell in the Light has closed.', 200, true),
  'register.already.title': C('register', 'already registered: title', 'you’re already registered', 40),
  'register.already.body': C('register', 'already registered: text', 'That email already has a pass. We can send it to that inbox again.', 200, true),
  // Pass
  'pass.title': C('pass', 'pass title (name follows)', 'you’re in,', 24),
  'pass.admit': C('pass', 'corner label', 'admit one', 16),
  'pass.save': C('pass', 'save button', 'save image', 20),
  'pass.resend': C('pass', 'resend button', 'resend email', 20),
  'pass.note': C('pass', 'note under the pass', 'Show this at the door. This link always reopens your pass.', 120, true),
  'lost.title': C('pass', 'lost-my-qr title', 'lost my qr?', 24),
  'lost.body': C('pass', 'lost-my-qr text', 'Type the email or WhatsApp number you registered with. We’ll send your pass to your email.', 200, true),
  // Shop / aboveall
  'shop.footer': C('aboveall', 'footer line', 'To God Be The Glory · Est. Pluit', 80),
  'shop.live.title': C('shop', 'live row title', 'live now', 20),
  'shop.archive.title': C('shop', 'archive title', 'archive', 20),
  'shop.empty': C('shop', 'nothing live text', 'Nothing live right now. The next drop is on its way.', 120),
  'shop.pickup': C('shop', 'pickup line', 'at church, after payment is approved', 60),
  'shop.payment': C('shop', 'payment line', 'qris or bank transfer', 40),
  'shop.checkout.note': C('shop', 'checkout note', 'We hold your items for 60 minutes while you pay. Pickup at church only, no delivery.', 200, true),
  'shop.pay.howto': C('shop', 'how to pay', 'Pay the exact total with QRIS or bank transfer, then upload a screenshot or PDF of the receipt. We’ll check it and email your ticket.', 300, true),
  'shop.ticket.note': C('shop', 'ticket note', 'Show this QR at the merch table at church. The name must match.', 160, true),
  'shop.find.body': C('shop', 'find my order text', 'Type the name and WhatsApp number you ordered with. We’ll email your ticket to the order’s email.', 200, true),
  // aboveall 6-Chapter ESV Scripture Storytelling Arc
  'aboveall.v-exalted.kicker': C('aboveall-verses', '01A · Kicker', '01A · THE NAME', 60),
  'aboveall.v-exalted.ref': C('aboveall-verses', '01A · Reference', 'PHIL 2:9 · ESV', 40),
  'aboveall.v-exalted.text': C('aboveall-verses', '01A · Verse (Phil 2:9 ESV)', 'Therefore God has highly exalted him and bestowed on him the name that is above every name,', 320, true),
  'aboveall.v-exalted.sub': C('aboveall-verses', '01A · Manifesto caption', 'Before a single stitch hits cotton, this is why the label is called aboveall.', 240, true),
  'aboveall.v-center.kicker': C('aboveall-verses', '02A · Kicker', '02A · THE CENTER', 60),
  'aboveall.v-center.ref': C('aboveall-verses', '02A · Reference', 'COL 1:17 · ESV', 40),
  'aboveall.v-center.text': C('aboveall-verses', '02A · Verse (Col 1:17 ESV)', 'And he is before all things, and in him all things hold together.', 320, true),
  'aboveall.v-center.sub': C('aboveall-verses', '02A · Manifesto caption', 'Printed across the back of the Black Tee — jesus at the center, worship in the bones, nothing else on the throne.', 240, true),
  'aboveall.v-salt.kicker': C('aboveall-verses', '03A · Kicker', '03A · SEASON THE WORLD', 60),
  'aboveall.v-salt.ref': C('aboveall-verses', '03A · Reference', 'COL 4:6 · ESV', 40),
  'aboveall.v-salt.text': C('aboveall-verses', '03A · Verse (Col 4:6 ESV)', 'Let your speech always be gracious, seasoned with salt, so that you may know how you ought to answer each person.', 320, true),
  'aboveall.v-salt.sub': C('aboveall-verses', '03A · Manifesto caption', 'The pinstripe Button Up (blue & maroon) carries the fish and the charge: step into the room and change its taste.', 240, true),
  'aboveall.v-deeds.kicker': C('aboveall-verses', '04A · Kicker', '04A · GOOD DEEDS', 60),
  'aboveall.v-deeds.ref': C('aboveall-verses', '04A · Reference', 'MATT 5:16 · ESV', 40),
  'aboveall.v-deeds.text': C('aboveall-verses', '04A · Verse (Matt 5:16 ESV)', 'In the same way, let your light shine before others, so that they may see your good works and give glory to your Father who is in heaven.', 320, true),
  'aboveall.v-deeds.sub': C('aboveall-verses', '04A · Manifesto caption', 'From the White Tee gooddeeds crossword to Dwell in the Light — faith that only talks never leaves the room.', 240, true),
  'aboveall.v-ready.kicker': C('aboveall-verses', '05A · Kicker', '05A · THE CHARGE', 60),
  'aboveall.v-ready.ref': C('aboveall-verses', '05A · Reference', 'PROV 21:31 · ESV', 40),
  'aboveall.v-ready.text': C('aboveall-verses', '05A · Verse (Prov 21:31 ESV)', 'The horse is made ready for the day of battle, but the victory belongs to the LORD.', 320, true),
  'aboveall.v-ready.sub': C('aboveall-verses', '05A · Manifesto caption', 'Built into the Horse Raglan, Horse Jorts, and 9017 / 2808 layered longsleeves — gear up for the mission, leave the outcome to Him.', 240, true),
  'aboveall.v-glory.kicker': C('aboveall-verses', '06A · Kicker', '06A · TGBTG', 60),
  'aboveall.v-glory.ref': C('aboveall-verses', '06A · Reference', '1 COR 10:31 · ESV', 40),
  'aboveall.v-glory.text': C('aboveall-verses', '06A · Verse (1 Cor 10:31 ESV)', 'So, whether you eat or drink, or whatever you do, do all to the glory of God.', 320, true),
  'aboveall.v-glory.sub': C('aboveall-verses', '06A · Manifesto caption', 'Stitched on the Navy Cap and stamped on Drop 01 — every piece funds the mission, every rep points back up.', 240, true),
};

// Every image position on every page is a named slot.
export const SLOTS = {
  logo: { page: 'everywhere', label: 'logo (DITL wordmark)', w: 600 },
  'hero-smoke-singer': { page: 'home', label: 'welcome photo', w: 1600 },
  'band-colourful-lights': { page: 'home', label: 'last year: big photo', w: 1600 },
  'two-friends': { page: 'home', label: 'last year: top middle', w: 960 },
  'singer-saints-jersey': { page: 'home', label: 'last year: tall right', w: 960 },
  'green-lit-crowd': { page: 'home', label: 'last year: bottom middle (also scanner background)', w: 960 },
  'wide-stage-crowd': { page: 'home', label: 'verse background (also register photo)', w: 2400 },
  // community home (/)
  'ay-featured': { page: 'ay', label: 'Home · first screen', w: 2400 },
  'ay-who': { page: 'ay', label: 'Home · who we are (spotlight)', w: 2400 },
  'ay-sunday': { page: 'ay', label: 'Home · Sundays', w: 1600 },
};
// The v1 event page slots carry page 'home' (their old name); the editor calls that page 'ditl'.
export const SLOT_PAGE = (s) => (SLOTS[s]?.page === 'ay' ? 'home' : SLOTS[s]?.page === 'home' ? 'ditl' : 'everywhere');

// Editable lists (draft → publish like text). Each item is plain data; media ids point at the library.
export const LISTS = {
  teams: {
    page: 'home', label: 'Serving teams', min: 1, max: 6,
    fields: { t: ['Team name', 30], need: ['Short line', 40], d: ['What you’d do', 160], c: ['Commitment', 60], media: ['Photo', 40], alt: ['Photo description', 140], pos: ['Photo focus', 12] },
    def: [
      { t: 'prophetic', need: 'worship · sound', d: 'sing, play an instrument, or run digital sound for worship.', c: '[rehearsal + sunday]', media: 'lib-dk6', alt: 'Two worship leaders in jerseys singing on stage', pos: '40% 40%' },
      { t: 'GEM', need: 'guest experience', d: 'usher and welcome, the first faces people meet at the door.', c: '[commitment]', media: 'lib-dk7', alt: 'Friends lifting each other up in the crowd', pos: '50% 40%' },
      { t: 'production', need: 'camera · recording', d: 'film and record services and events (Dokum).', c: '[commitment]', media: 'lib-dk3', alt: 'Volunteer running a laptop and mixer on stage', pos: '50% 30%' },
      { t: 'creative & design', need: 'social · merch · posters', d: 'make the social posts, merch and posters.', c: '[commitment]', media: 'lib-dk5', alt: 'Volunteers filming the band beside the Christmas tree', pos: '30% 40%' },
    ],
  },
  lookbook: {
    page: 'home', label: 'Wear the light: model photos', min: 0, max: 12,
    fields: { label: ['Name if no product is linked', 40], product: ['Product', 10], media: ['Photo', 40], alt: ['Photo description', 140], pos: ['Photo focus', 12] },
    def: [
      { label: 'light hoodie', product: '', media: 'lib-dk3', alt: '[model shot] A model wearing the light hoodie', pos: '50% 30%' },
      { label: 'dwell tee', product: '', media: 'lib-dk6', alt: '[model shot] A model wearing the dwell tee', pos: '45% 40%' },
      { label: 'light hoodie', product: '', media: 'lib-dk5', alt: '[model shot] A second light hoodie look', pos: '55% 40%' },
      { label: '[third piece]', product: '', media: 'lib-dk7', alt: '[model shot] The third merch piece', pos: '50% 35%' },
    ],
  },
};

// Pages in the studio Pages editor, and which public path previews each one.
export const PAGES = {
  home: { label: 'Home', path: '/' },
  ditl: { label: 'Dwell in the Light', path: '/ditl' },
  register: { label: 'Register', path: '/register' },
  pass: { label: 'Pass', path: '/ditl' },
  shop: { label: 'aboveall', path: '/aboveall' },
};
export const MUSIC_PAGES = ['home', 'ditl', 'register', 'pass', 'shop'];

// Image slots each drop template offers (per drop: "drop:<slug>:<name>").
export const TEMPLATES = {
  'scroll-zoom': { label: 'scroll zoom: scroll zooms into the details', slots: { product: 'product on studio background', card: 'shop card (optional)' }, captions: 4 },
  lineup: { label: 'lineup: crowd blurs, one model steps forward', slots: { 'model-1': 'model 1', 'model-2': 'model 2', 'model-3': 'model 3', 'model-4': 'model 4 (steps forward)', 'model-5': 'model 5', 'model-6': 'model 6', 'model-7': 'model 7', card: 'shop card (optional)' }, captions: 3 },
  limited: { label: 'limited: countdown turns into stock left', slots: { hero: 'hero photo', card: 'shop card (optional)' }, captions: 0 },
  poster: { label: 'poster: one big image and type', slots: { poster: 'poster image', detail: 'detail photo', card: 'shop card (optional)' }, captions: 0 },
};

export const IMAGE_WIDTHS = [480, 960, 1600, 2400];

export const THEME = {
  colors: {
    ground: ['page ground', '#000000'],
    lemon: ['headlines + main buttons', '#FFFC00'],
    lime: ['support text + success', '#DFF459'],
    grape: ['panels + borders', '#711C92'],
    violet: ['hard shadow', '#7B00FF'],
    tangerine: ['glow', '#FF6300'],
    red: ['gradient red', '#FE011F'],
    ultraviolet: ['gradient purple', '#D400FF'],
    lavender: ['helper text', '#C7B3E0'],
    olive: ['muted labels', '#A8B84C'],
    panel: ['pass card', '#0B0012'],
    shopText: ['shop text', '#F2F2F2'],
  },
  effects: {
    glow: ['orange text glow', true],
    shadow: ['hard purple shadow', true],
    grain: ['grain overlay', true],
    duotone: ['duotone + halftone photos', true],
  },
};

export const SECTIONS = {
  home: [
    ['welcome', 'welcome'],
    ['lastyear', 'last year'],
    ['steps', 'how it works'],
    ['verse', 'the verse'],
    ['faq', 'questions'],
    ['register', 'register'],
  ],
  shop: [
    ['hero', 'Hero (TGBTG)'],
    ['v-exalted', '01A · Phil 2:9 (The Name)'],
    ['drop', 'The Drop (6 Pieces)'],
    ['v-center', '02A · Col 1:17 (The Center)'],
    ['marquee', 'Ticker Marquee'],
    ['pricelist', 'Price List'],
    ['v-salt', '03A · Col 4:6 (Season the World)'],
    ['lookbook', 'Every Look (Lookbook)'],
    ['v-deeds', '04A · Matt 5:16 (Good Deeds)'],
    ['how', 'How to Get It'],
    ['v-ready', '05A · Prov 21:31 (The Charge)'],
    ['v-glory', '06A · 1 Cor 10:31 (TGBTG Closing)'],
  ],
};

export const SETTINGS = {
  alert_email: '',
  manager_whatsapp: '',
  bank_details: '',
  qris_media: '', // media id of the QRIS image
  reg_close: Date.UTC(2026, 11, 19, 16, 59, 59), // 19 Dec 2026 23:59:59 WIB
  event_at: Date.UTC(2026, 11, 19, 9, 0, 0), // 19 Dec 2026 16:00 WIB: home countdown + "register · Nd" pill
  music_on: false,
  // Shop switches (Studio › Settings › Shop). Off: merch is in stock / out of stock per variant, people order in person,
  // and the menu shows only Merch. The cart, checkout and counting code stay and come back when switched on.
  count_stock: false,
  online_orders: false,
  show_orders_menu: false,
};

export const HEX = /^#[0-9a-fA-F]{6}$/;
