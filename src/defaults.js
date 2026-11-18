// Everything the studio can edit, with its default. Layout code reads only these keys,
// so nothing an admin types can break a page. Defaults live in code; D1 holds overrides.

const C = (group, label, def, max = 120, multiline = false) => ({ group, label, def, max, multiline });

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
  'home.faq1.q': C('faq', 'question 1', 'lost my qr?', 50),
  'home.faq1.a': C('faq', 'answer 1', 'Open your email, or use “lost my qr?” and we’ll send it again.', 200, true),
  'home.faq2.q': C('faq', 'question 2', 'not from our church?', 50),
  'home.faq2.a': C('faq', 'answer 2', 'Everyone’s welcome. Bring a friend too.', 200, true),
  'home.faq3.q': C('faq', 'question 3', 'what do i bring?', 50),
  'home.faq3.a': C('faq', 'answer 3', 'Just your QR pass on your phone.', 200, true),
  'home.faq4.q': C('faq', 'question 4 (leave empty to hide)', '', 50),
  'home.faq4.a': C('faq', 'answer 4', '', 200, true),
  'home.final.title': C('home', 'last slide title', 'you’re invited', 30),
  'home.final.cta': C('home', 'last slide button', 'register free', 24),
  'home.final.line': C('home', 'last slide small line', 'dwell in the light · 19.12.26 · 4pm · 4th floor', 70),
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
  // Shop
  'shop.footer': C('shop', 'footer line', 'abbayouth xyz · funds go to mission trips', 60),
  'shop.live.title': C('shop', 'live row title', 'live now', 20),
  'shop.archive.title': C('shop', 'archive title', 'archive', 20),
  'shop.empty': C('shop', 'nothing live text', 'Nothing live right now. The next drop is on its way.', 120),
  'shop.pickup': C('shop', 'pickup line', 'at church, after payment is approved', 60),
  'shop.payment': C('shop', 'payment line', 'qris or bank transfer', 40),
  'shop.checkout.note': C('shop', 'checkout note', 'We hold your items for 60 minutes while you pay. Pickup at church only, no delivery.', 200, true),
  'shop.pay.howto': C('shop', 'how to pay', 'Pay the exact total with QRIS or bank transfer, then upload a screenshot or PDF of the receipt. We’ll check it and email your ticket.', 300, true),
  'shop.ticket.note': C('shop', 'ticket note', 'Show this QR at the merch table at church. The name must match.', 160, true),
  'shop.find.body': C('shop', 'find my order text', 'Type the name and WhatsApp number you ordered with. We’ll email your ticket to the order’s email.', 200, true),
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
};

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
    ['featured', 'featured drop'],
    ['live', 'live now'],
    ['archive', 'archive strip'],
  ],
};

export const SETTINGS = {
  alert_email: '',
  manager_whatsapp: '',
  bank_details: '',
  qris_media: '', // media id of the QRIS image
  reg_close: Date.UTC(2026, 11, 19, 16, 59, 59), // 19 Dec 2026 23:59:59 WIB
};

export const HEX = /^#[0-9a-fA-F]{6}$/;
