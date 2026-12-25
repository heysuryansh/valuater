/* Valuater — app logic */
'use strict';

/* ---------- site configuration (set once by the site owner) ----------
   GOOGLE_CLIENT_ID: bake your OAuth Client ID here so every visitor gets the
   real Google Sign-In button with no setup screen. Client IDs are public by
   design, safe to ship in frontend code.
   GEMINI_API_KEY: leave empty. If set, ALL visitors share this key and it is
   visible to anyone reading the page source. Recommended: each signed-in user
   pastes their own free key in Settings. */
const CONFIG = {
  GOOGLE_CLIENT_ID: '1095184874215-s0opn131es9ugg30c0701s7dqs0jtfce.apps.googleusercontent.com',
  GEMINI_API_KEY: '',
  // Interim fallback key, base64-encoded to keep it out of plain view-source.
  // NOTE: this is obfuscation, not security. The real protection is USE_PROXY:
  // when the /.netlify/functions/gemini proxy is deployed (CLI deploy with the
  // GEMINI_API_KEY env var), the client never touches a key and this constant
  // should be cleared.
  GEMINI_API_KEY_OBF: '',
  USE_PROXY: true,
  // Optional: full URL of a deployed proxy (see netlify/functions/gemini.js) for
  // hosts without one of their own, such as GitHub Pages. Leave empty to use each
  // visitor's own key there.
  PROXY_URL: 'https://valuater.vercel.app/api/gemini',
};
const PROXY_PATH = '/.netlify/functions/gemini';
/* Hosts that run the serverless proxy and are registered for Google Sign-In.
   Anywhere else (GitHub Pages, a local file server) the app stands alone:
   no sign-in, and scans use the visitor's own Gemini key, kept in this browser. */
const HOSTED = /(^|\.)netlify\.app$|(^|\.)valuater\.app$/.test(location.hostname);
/* Addresses where a visitor first chooses Google Sign-In or Skip, and AI scan and chat need the sign-in.
   Each must be listed as an authorised JavaScript origin of the OAuth client. Previews and local copies open as a guest. */
const GATED = HOSTED || /^(valuater\.vercel\.app|heysuryansh\.github\.io)$/.test(location.hostname);

/* ---------- constants ---------- */
// Heavy scripts load when first needed, not with the page. They carry the page's own build stamp.
const ASSET_V = ((document.currentScript && document.currentScript.src.match(/\?v=[^&]*/)) || [''])[0];
const lazyScripts = {};
function loadScript(name) {
  return lazyScripts[name] || (lazyScripts[name] = new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = name + ASSET_V;
    el.onload = resolve;
    el.onerror = () => { delete lazyScripts[name]; el.remove(); reject(new Error('load ' + name)); };
    document.head.appendChild(el);
  }));
}

const LS = {
  settings: 'pl_settings',
  user: 'pl_user',
  history: 'pl_history',
  fx: 'pl_fx',
  chat: 'pl_chat',
};
const GLA = 'https://generativelanguage.googleapis.com';
// Newest first. 'gemini-flash-latest' is Google's rolling alias, so the app
// keeps working when individual model versions are retired.
const MODEL_CHAIN = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-3.6-flash'];
const INTERACTIONS_PATHS = ['/v1beta/interactions', '/v1beta2/interactions'];
const FX_SOURCES = [ // tried in order until one answers
  { url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR', pick: j => j && j.rates && j.rates.INR },
  { url: 'https://open.er-api.com/v6/latest/USD', pick: j => j && j.rates && j.rates.INR },
];
const BARCODE_SOURCES = [ // keyless, CORS-enabled product databases
  code => `https://world.openfoodfacts.org/api/v2/product/${code}.json`,
  code => `https://world.openproductsfacts.org/api/v2/product/${code}.json`,
];
const FX_FALLBACK = 88.4;           // used only if the live rate cannot be fetched
const FX_TTL = 12 * 60 * 60 * 1000; // 12h cache
const LS_EXTRA = { portfolios: 'pl_portfolios', series: 'pl_series', cam: 'pl_cam_ok' };

/* ---------- state ---------- */
let settings = { currency: 'INR', theme: 'light', apiKey: '', clientId: '', lang: 'en' }; // light unless the user picks Dark or Auto
let user = null;
let historyItems = [];
let fx = { rate: FX_FALLBACK, ts: 0, live: false };
let stream = null;
let facing = 'environment';
let hasMultipleCams = false;
let capturedFull = null;   // dataURL for analysis (1024px)
let capturedMid = null;    // dataURL stored on the record for re-analysis (640px)
let capturedThumb = null;  // dataURL for history lists (256px)
let capturedFrom = null;   // 'camera' | 'file': where Retake should return to
let scanRun = 0;           // bumps on every scan and every cancel; a stale answer is dropped
let currentRecord = null;  // record shown in result view
// Under way for a scan. Kept beside the record, not in it, so that it is never saved.
const enriching = new WeakSet();  // its price trend and similar items are on their way
const redoing = new WeakMap();    // it is being read again: {}, or what was picked, { form } or { alt }
let trendChart = null;
let gsiReady = false;
let analyzing = false;
let chatMsgs = [];
let chatAttachFull = null;   // 1024px dataURL for the API
let chatAttachMid = null;    // 640px dataURL stored on the record
let chatAttachThumb = null;  // 256px dataURL for display
let chatBusy = false;
let portfolios = [{ id: 'default', name: '' }]; // '' renders as the localized default name
let curPortfolio = 'default';
let selMode = false;
let selIds = new Set();
let pfRange = 0;      // portfolio chart range in days, 0 = all
let pfChart = null;
let histFilter = { cat: '', sort: 'new' };
let pendingBulk = null; // 'move' | 'copy' while the picker is open

const effClientId = () => settings.clientId || CONFIG.GOOGLE_CLIENT_ID;
const effApiKey = () => {
  if (settings.apiKey) return settings.apiKey;
  if (CONFIG.GEMINI_API_KEY) return CONFIG.GEMINI_API_KEY;
  if (CONFIG.GEMINI_API_KEY_OBF) { try { return atob(CONFIG.GEMINI_API_KEY_OBF); } catch { return ''; } }
  return '';
};
const PROXY_URL = HOSTED ? PROXY_PATH : CONFIG.PROXY_URL;
let proxyDead = !PROXY_URL; // true where no serverless proxy exists, or once it is known to be absent
const isGuest = () => !!(user && user.guest);
const isSetupMode = () => location.search.includes('setup');

/* ---------- i18n ---------- */
const I18N = {
  en: {
    need_key: 'Add a free Gemini key to scan your own items',
    no_estimate: 'No value estimate for this item',
    static_sub: 'Open the sample result, or add a free Gemini key to scan your own items.',
    
    static_account: 'No account. Your history and settings stay in this browser.',
    sample_card: 'See a sample result', sample_card_sub: 'A full result, before you scan',
    sample_note: 'Sample result: a real scan from {date}{note}. Values are estimates, not appraisals.', sample_told: ', after telling the AI “{n}”', sample_print: 'Art print', sample_watch: 'Watch', sample_coin: 'Coin', sample_tcard: 'Trading card',
    shared_note: 'Shared with you: someone’s scan from {date}. The photo is not included. Values are estimates, not appraisals.', share: 'Share',
    ins_title: 'For insurance', ins_paid: 'What you paid', ins_when: 'Bought on', ins_receipt: 'Receipt', ins_add: 'Add receipt photo', ins_replace: 'Replace receipt', ins_unread: 'Could not read that image', ins_make: 'Make insurance record',
    tab_home: 'Home', tab_history: 'History', tab_assets: 'Assets', tab_settings: 'Settings',
    overview: 'Your assets', portfolio_value: 'Total value', saved_assets: 'Saved', total_scans: 'Scans',
    scan_card: 'Scan', scan_card_sub: 'Identify with your camera', chat_card: 'Ask about an item', chat_card_sub: 'Describe it or attach a photo',
    scan_title: 'Scan', chat_title: 'Ask Valuater',
    
    welcome_sub: 'Point your camera at anything you collect. See its name, its value and how the price has moved.',
    guest_sub: 'Browse freely. Sign in with Google to unlock AI scan and chat.', guest_locked: 'Not signed in. AI scan and chat need sign-in.',
    vp_idle: 'Point your camera at an item.<br>You get its name and value in seconds.',
    turn_on_camera: 'Turn on camera', upload_instead: 'Upload a photo instead', try_again: 'Try again',
    retake: 'Retake', 
    scan_tip: 'Works best with one item, centred and well lit.',
    err_offline_sample: 'Could not load the sample. Check your connection.',
    scan_privacy: 'Your photo is sent to Google Gemini to identify it. <a href="privacy.html">What leaves your browser</a>',
    privacy_row: 'Privacy', privacy_row_sub: 'What stays in this browser and what leaves it',
    alt_hint: 'Tap one to value the scan as that item instead.', alt_changed: 'Valued as',
    identifying: 'Scanning…', bc_verifying: 'Barcode found, checking…', reading: 'Reading the details\u2026',
    search_ph: 'Search scans\u2026',
    history_empty: 'Items you scan will appear here.', no_results: 'No results for',
    total_portfolio: 'Total value',
    assets_empty: 'Scan an item and tap <strong>Save to Assets</strong>.',
    item_one: 'item', item_many: 'items', assets_note: 'AI estimates and your own valuations',
    
    chat_welcome: 'Hi! Describe an item, paste details or attach a photo. I will name it and estimate its value. You can also ask about prices and trends.',
    chat_ph: 'e.g. Vintage HMT Janata watch, steel dial\u2026',
    preferences: 'Preferences', currency: 'Currency', appearance: 'Appearance', appearance_sub: 'Theme for the app',
    theme_light: 'Light', theme_dark: 'Dark', theme_auto: 'Auto', language: 'Language', language_sub: 'App and AI responses',
    data_section: 'Your data', export_history: 'Export history', clear_history: 'Clear history',
    sign_out: 'Sign out', sign_in_google: 'Sign in with Google',
    about_note: 'Valuater v3.0 · Values are estimates, not financial advice. Your history, collections and settings stay in this browser, signed in or not. A photo you scan is sent to Google Gemini to identify it.',
    save_to_assets: 'Save to Assets', in_assets: 'In Assets',
    market_value: 'Current market value (est.)', your_valuation: 'Your valuation', value_label: 'Value',
    form_label: 'This work is', form_original: 'Original', form_edition: 'Edition', form_copy: 'Reproduction',
    by_condition: 'By condition', as_shown: 'As shown', cond_mint: 'Mint', cond_good: 'Good', cond_fair: 'Fair',
    typical_range: 'Likely range', ai_estimate: 'AI estimate',
    about_product: 'About this item', could_also_be: 'Could also be', details: 'Details',
    model_number: 'Model number', barcode: 'Barcode', condition_photo: 'Condition (from photo)',
    photos_corrections: 'Photos & corrections',
    photos_hint: 'Add up to 4 more angles of the same item. More photos give a sharper result.',
    feedback_label: 'Something wrong or missing? Say what',
    feedback_ph: "e.g. It's the 256 GB variant from 2022, boxed",
    reanalyse: 'Scan again', reanalysing: 'Scanning again…', last_reanalysed: 'Scanned again on',
    notes_fields: 'Your notes & fields', notes: 'Notes', notes_ph: 'Condition, where you saw it, asking price\u2026',
    add_field: 'Add a field',
    own_value_hint: 'Amount in {cur}. Shown in My Assets and in lists. Clear it to go back to the estimate.',
    ev_title: 'Market evidence', ev_checking: 'Checking sources…', ev_pricing: 'Checking sold prices…', ev_own: 'Your records', ev_lots: 'Sold lots',
    ev_lead: '<strong>{n} {what}</strong> sold at auction, {when}.', ev_most: '{k} of {n} went for', ev_from_to: 'They went for', ev_stop: '.',
    ev_kinds: {
      painting: ['painting by {maker}', 'paintings by {maker}'], paper: ['work on paper by {maker}', 'works on paper by {maker}'],
      print: ['print by {maker}', 'prints by {maker}'], photo: ['photograph by {maker}', 'photographs by {maker}'],
      sculpture: ['sculpture or object by {maker}', 'sculptures and objects by {maker}'], after: ['work after {maker}', 'works after {maker}'],
      work: ['work by {maker}', 'works by {maker}'], lot: ['{maker} lot like this', '{maker} lots like this'],
    },
    ev_estimate: 'Estimate', ev_same: 'Same title', ev_more: 'Show {n} more',
    ev_mix: 'The estimate is three parts these prices, one part the AI’s reading of your photo.', ev_mix_same: 'The estimate is three parts what this title sold for, one part the AI’s reading of your photo.', ev_mix_half: 'The estimate is half these prices, half the AI’s reading of your photo.',
    ev_mix_major: 'The AI puts this work far above the artist’s usual prices, as it does with famous and major works. So the estimate is three parts the AI’s reading, one part these prices, and the range is wider. Look up sales of this very work before you rely on it.',
    ev_mix_none: 'The estimate comes from these prices.', ev_ai_said: 'On its own the AI said',
    ev_after: 'Valued as a reproduction, so only works sold as “after” the artist are shown. They have not moved the estimate.',
    ev_unsure: 'The photo does not settle whether this is an original, a limited edition or a reproduction, so these prices have not moved the estimate. Say which it is under the value to use them.',
    ev_other: 'None of them is the same kind of work, so they have not moved the estimate.', ev_few: 'One sale is too few to move the estimate.', ev_credit: 'Prices include the buyer’s premium. Sold lots:',
    ev_basis: ['Based on 1 sold price', 'Based on {n} sold prices'], ev_basis_same: ['Based on 1 sale of this title', 'Based on {n} sales of this title'], ev_basis_card: 'Market price of this exact card, from {s}', ev_basis_ai: 'AI guess, not checked against sales', ev_basis_major: 'Mostly the AI’s view: a major work',
    ev_apply: 'Update the estimate with these prices', ev_updated: 'Estimate updated',
    ev_reported: 'Reported sales', ev_reported_note: 'The press mostly reports the highest sales. These show how far the artist’s prices reach, not what this work is worth.',
    ev_asking: 'median asking price', ev_listings: 'listings',
    ev_none: 'No sold price matched this item, so the range is the AI’s guess alone. Treat it as a rough guide.',
    ev_repro: 'Valued as a reproduction, so prices for the artist’s original works do not apply. If it is an original or an edition, say so under the value.',
    ev_ambiguous: 'More than one printing matches this card, so no single price is set. Open a row to see which one is yours.',
    ev_range: 'Matching records', ev_use: 'Use as my value', ev_used: 'Value set from market evidence',
    ev_failed: 'Could not reach:', ev_lookup: 'Look up', ev_this_work: 'Sales of this work',
    import_records: 'Import price records', import_records_sub: 'CSV with title or artist, price, and optionally currency and year. Stays in this browser.',
    remove_records: 'Remove price records', records_none: 'No price records to remove', records_removed: 'Price records removed',
    records_added: 'price records ready', records_skipped: 'rows without a price skipped', records_norate: 'no exchange rate for', records_bad: 'That CSV needs a price column and a title or artist column',
    similar: 'Similar items', ai_estimates: 'AI estimates',
    launch_price: 'Launch price', released: 'Released', demand: 'Demand', rarity: 'Rarity',
    from: 'From', match_conf: '% match confidence', identity_via: 'identity via', identified_on: 'Identified on',
    footer_note: 'Values are estimates and can differ from actual market prices.',
    verified_chip: '\u2713 Barcode verified', delta_sfx: '\u00b7 5 yr',
    toast_saved_asset: 'Saved to My Assets', toast_removed_asset: 'Removed from My Assets',
    toast_removed: 'Removed from history', toast_cleared: 'History cleared',
    toast_photo_added: 'Photo added', toast_photos_added: 'photos added',
    toast_updated: 'Result updated', toast_signed_out: 'Signed out',
    toast_guest: 'Browsing as guest. Sign in for AI scan and chat.',
    ai_not_configured: 'Scanning is not set up on this site yet. Please contact the site owner.',
    err_busy: 'The AI service is busy right now. Please try again in a moment.',
    loading_extras: 'Loading the price trend and similar items…',
    sign_in_ai: 'Sign in with Google to use AI features',
    
    continue_google: 'Continue with Google',
    gsi_hint: 'Sign in with your Google account to continue.',
    skip_for_now: 'Skip for now',
    skip_hint: 'Skipping lets you browse everything; AI scan and chat need sign-in.',
    select: 'Select', cancel: 'Cancel', move: 'Move', copy: 'Copy', remove: 'Remove', selected: 'selected',
    choose_portfolio: 'Choose collection', new_portfolio: 'New collection…', new_portfolio_short: 'New',
    default_portfolio: 'Main collection',
    no_other_portfolios: 'No other collections yet. Create one below.',
    portfolio_name_prompt: 'Name this collection',
    moved_toast: 'moved', copied_toast: 'copied', removed_bulk: 'removed from assets',
    portfolio_over_time: 'Value over time', range_all: 'All',
    pf_note: 'Value is recorded once a day as your assets change. Check back tomorrow to see the line move.',
    sort_newest: 'Newest', sort_value_high: 'Highest value', sort_value_low: 'Lowest value', sort_name: 'Name A-Z',
    export_csv: 'Export assets', filter_all: 'All',
    sfx_1y: '\u00b7 1 yr', sfx_10y: '\u00b7 10 yr', yours_badge: 'yours',
    cam_secure: 'Camera needs a secure connection (HTTPS). Open the deployed URL of this app, then try again.',
    cam_denied: 'Camera permission was denied. Allow camera access for this site in your browser settings, then retry.',
    cam_none: 'No camera was found on this device. You can upload a photo instead.',
    cam_busy: 'The camera is in use by another app. Close it and retry.',
    assets_title: 'My Assets',
    tab_scan: 'Scan',
    scan_hero: 'Scan an item',
    scan_hero_sub: 'or upload a photo',
    search_assets_ph: 'Search assets…',
    assets_empty_pf: 'Save a scan here, or move assets in from another collection.',
    clear_title: 'Clear scan history?',
    clear_msg: 'Scans saved to My Assets are kept.',
    clear_ok: 'Clear history',
    create: 'Create',
    undo: 'Undo',
    scan_another: 'Scan another',
    scan_own: 'Scan your own item',
    new_chat: 'New chat',
    chat_cleared: 'Chat cleared',
    optional: 'Optional',
    key_active: 'Active',
    key_title: 'Your own Gemini key',
    save_key: 'Save key',
    key_help: 'To scan on your own quota, paste a free key from <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">aistudio.google.com</a>. It stays in this browser and is sent only to Google.',
    trend_title: 'Price trend',
    trend_note: 'Modelled by AI, not from sales records',
    trend_flat: 'No price change modelled over this period.',
    no_change: 'No change',
    about_same: 'About the same price',
    scan_failed: 'The scan did not work. Please try again.',
    home_title: 'What is it worth?',
    ex_title: 'Explore', ex_scan: 'Scan one like this', recent: 'Recent scans',
    see_all: 'See all',
    history_empty_title: 'No scans yet',
    assets_empty_title: 'Nothing saved yet',
    assets_empty_pf_title: 'This collection is empty',
    scanning_section: 'Scanning',
    key_sub: 'Scans work without one',
  },
  hi: {
    no_estimate: 'इस वस्तु का मूल्य अनुमान नहीं है',
    tab_home: '\u0939\u094b\u092e', tab_history: '\u0907\u0924\u093f\u0939\u093e\u0938', tab_assets: 'संपत्ति', tab_settings: '\u0938\u0947\u091f\u093f\u0902\u0917\u094d\u0938',
    overview: 'आपकी संपत्ति', portfolio_value: 'कुल मूल्य', saved_assets: 'सहेजी गईं', total_scans: 'स्कैन',
    scan_card: '\u0938\u094d\u0915\u0948\u0928 \u0915\u0930\u0947\u0902', scan_card_sub: '\u0915\u0948\u092e\u0930\u0947 \u0938\u0947 \u0909\u0924\u094d\u092a\u093e\u0926 \u092a\u0939\u091a\u093e\u0928\u0947\u0902', chat_card: 'किसी वस्तु के बारे में पूछें', chat_card_sub: 'विवरण लिखें या फोटो जोड़ें',
    scan_title: '\u0938\u094d\u0915\u0948\u0928', chat_title: '\u0935\u0948\u0932\u094d\u092f\u0942\u090f\u091f\u0930 \u0938\u0947 \u092a\u0942\u091b\u0947\u0902',
    
    welcome_sub: 'जो भी आप संग्रह करते हैं, उस पर कैमरा रखें। उसका नाम, कीमत और कीमत का उतार-चढ़ाव देखें।',
    guest_sub: '\u092c\u0947\u091d\u093f\u091d\u0915 \u0926\u0947\u0916\u0947\u0902\u0964 \u090f\u0906\u0908 \u0938\u094d\u0915\u0948\u0928 \u0914\u0930 \u091a\u0948\u091f \u0915\u0947 \u0932\u093f\u090f Google \u0938\u0947 \u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902\u0964', guest_locked: 'साइन इन नहीं हैं। एआई स्कैन और चैट के लिए साइन इन ज़रूरी है।',
    vp_idle: 'वस्तु पर कैमरा रखें।<br>कुछ ही सेकंड में नाम और कीमत मिलेगी।',
    turn_on_camera: '\u0915\u0948\u092e\u0930\u093e \u091a\u093e\u0932\u0942 \u0915\u0930\u0947\u0902', upload_instead: '\u092b\u094b\u091f\u094b \u0905\u092a\u0932\u094b\u0921 \u0915\u0930\u0947\u0902', try_again: '\u092b\u093f\u0930 \u0938\u0947 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902',
    retake: '\u0926\u094b\u092c\u093e\u0930\u093e \u0932\u0947\u0902', 
    scan_tip: 'एक वस्तु, बीच में और अच्छी रोशनी में सबसे अच्छे नतीजे मिलते हैं।',
    err_offline_sample: 'सैंपल लोड नहीं हुआ। अपना कनेक्शन जाँचें।',
    scan_privacy: 'आपकी फ़ोटो पहचान के लिए Google Gemini को भेजी जाती है। <a href="privacy.html">ब्राउज़र से क्या बाहर जाता है</a>',
    privacy_row: 'गोपनीयता', privacy_row_sub: 'क्या इस ब्राउज़र में रहता है और क्या बाहर जाता है',
    alt_hint: 'किसी एक पर टैप करें, स्कैन का मूल्य उस वस्तु के रूप में लगेगा।', alt_changed: 'अब इस रूप में मूल्यांकन:',
    identifying: 'स्कैन हो रहा है…', bc_verifying: '\u092c\u093e\u0930\u0915\u094b\u0921 \u092e\u093f\u0932\u093e, \u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0939\u094b \u0930\u0939\u093e \u0939\u0948\u2026', reading: '\u0935\u093f\u0935\u0930\u0923 \u092a\u095d\u0947 \u091c\u093e \u0930\u0939\u0947 \u0939\u0948\u0902\u2026',
    search_ph: '\u0938\u094d\u0915\u0948\u0928 \u0916\u094b\u091c\u0947\u0902\u2026',
    history_empty: 'स्कैन की गई वस्तुएँ यहाँ दिखेंगी।', no_results: '\u0915\u094b\u0908 \u092a\u0930\u093f\u0923\u093e\u092e \u0928\u0939\u0940\u0902:',
    total_portfolio: 'कुल मूल्य',
    assets_empty: 'कोई वस्तु स्कैन करें और <strong>संपत्ति में सहेजें</strong> दबाएँ।',
    item_one: '\u0935\u0938\u094d\u0924\u0941', item_many: '\u0935\u0938\u094d\u0924\u0941\u090f\u0901', assets_note: '\u090f\u0906\u0908 \u0905\u0928\u0941\u092e\u093e\u0928 \u0914\u0930 \u0906\u092a\u0915\u0947 \u0905\u092a\u0928\u0947 \u092e\u0942\u0932\u094d\u092f\u093e\u0902\u0915\u0928',
    
    chat_welcome: 'नमस्ते! किसी वस्तु का विवरण लिखें या फोटो जोड़ें। मैं उसे पहचानकर कीमत का अनुमान दूँगा। कीमतों और ट्रेंड पर सवाल भी पूछ सकते हैं।',
    chat_ph: '\u091c\u0948\u0938\u0947: \u0935\u093f\u0902\u091f\u0947\u091c HMT \u091c\u0928\u0924\u093e \u0918\u0921\u093c\u0940, \u0938\u094d\u091f\u0940\u0932 \u0921\u093e\u092f\u0932\u2026',
    preferences: '\u092a\u094d\u0930\u093e\u0925\u092e\u093f\u0915\u0924\u093e\u090f\u0901', currency: '\u092e\u0941\u0926\u094d\u0930\u093e', appearance: '\u0926\u093f\u0916\u093e\u0935\u091f', appearance_sub: '\u0910\u092a \u0915\u0940 \u0925\u0940\u092e',
    theme_light: '\u0932\u093e\u0907\u091f', theme_dark: '\u0921\u093e\u0930\u094d\u0915', theme_auto: '\u0911\u091f\u094b', language: '\u092d\u093e\u0937\u093e', language_sub: '\u0910\u092a \u0914\u0930 \u090f\u0906\u0908 \u091c\u0935\u093e\u092c\u094b\u0902 \u0915\u0940 \u092d\u093e\u0937\u093e',
    data_section: 'आपका डेटा', export_history: 'इतिहास निर्यात करें', clear_history: '\u0907\u0924\u093f\u0939\u093e\u0938 \u0938\u093e\u095e \u0915\u0930\u0947\u0902',
    sign_out: '\u0938\u093e\u0907\u0928 \u0906\u0909\u091f', sign_in_google: 'Google \u0938\u0947 \u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902',
    about_note: 'Valuater v3.0 · मूल्य अनुमान हैं, वित्तीय सलाह नहीं। साइन इन हों या नहीं, आपका इतिहास, संग्रह और सेटिंग इसी ब्राउज़र में रहते हैं। स्कैन की गई फ़ोटो पहचान के लिए Google Gemini को भेजी जाती है।',
    save_to_assets: '\u0938\u0902\u092a\u0924\u094d\u0924\u093f \u092e\u0947\u0902 \u0938\u0939\u0947\u091c\u0947\u0902', in_assets: '\u0938\u0902\u092a\u0924\u094d\u0924\u093f \u092e\u0947\u0902',
    market_value: '\u0935\u0930\u094d\u0924\u092e\u093e\u0928 \u092c\u093e\u095b\u093e\u0930 \u092e\u0942\u0932\u094d\u092f (\u0905\u0928\u0941\u092e\u093e\u0928\u093f\u0924)', your_valuation: '\u0906\u092a\u0915\u093e \u092e\u0942\u0932\u094d\u092f\u093e\u0902\u0915\u0928', value_label: '\u092e\u0942\u0932\u094d\u092f',
    form_label: 'यह कृति है', form_original: 'मूल', form_edition: 'सीमित संस्करण', form_copy: 'प्रतिकृति',
    by_condition: '\u0938\u094d\u0925\u093f\u0924\u093f \u0915\u0947 \u0905\u0928\u0941\u0938\u093e\u0930', as_shown: '\u091c\u0948\u0938\u0940 \u0926\u093f\u0916 \u0930\u0939\u0940 \u0939\u0948', cond_mint: '\u0928\u0908 \u091c\u0948\u0938\u0940', cond_good: '\u0905\u091a\u094d\u091b\u0940', cond_fair: '\u0938\u093e\u0927\u093e\u0930\u0923',
    typical_range: 'संभावित दायरा', ai_estimate: '\u090f\u0906\u0908 \u0905\u0928\u0941\u092e\u093e\u0928',
    about_product: 'इस वस्तु के बारे में', could_also_be: '\u092f\u0939 \u092d\u0940 \u0939\u094b \u0938\u0915\u0924\u093e \u0939\u0948', details: '\u0935\u093f\u0935\u0930\u0923',
    model_number: '\u092e\u0949\u0921\u0932 \u0928\u0902\u092c\u0930', barcode: '\u092c\u093e\u0930\u0915\u094b\u0921', condition_photo: '\u0938\u094d\u0925\u093f\u0924\u093f (\u092b\u094b\u091f\u094b \u0938\u0947)',
    photos_corrections: '\u092b\u094b\u091f\u094b \u0914\u0930 \u0938\u0941\u0927\u093e\u0930',
    photos_hint: 'उसी वस्तु के 4 और कोण जोड़ें। ज़्यादा फोटो से नतीजा बेहतर होता है।',
    feedback_label: 'कुछ गलत या अधूरा है? बताएँ',
    feedback_ph: '\u091c\u0948\u0938\u0947: \u092f\u0939 2022 \u0915\u093e 256 GB \u0935\u0948\u0930\u093f\u090f\u0902\u091f \u0939\u0948, \u0921\u093f\u092c\u094d\u092c\u0947 \u0938\u0939\u093f\u0924',
    reanalyse: 'दोबारा स्कैन करें', reanalysing: 'दोबारा स्कैन हो रहा है…', last_reanalysed: 'दोबारा स्कैन:',
    notes_fields: '\u0906\u092a\u0915\u0947 \u0928\u094b\u091f\u094d\u0938 \u0914\u0930 \u095e\u0940\u0932\u094d\u0921', notes: '\u0928\u094b\u091f\u094d\u0938', notes_ph: '\u0938\u094d\u0925\u093f\u0924\u093f, \u0915\u0939\u093e\u0901 \u0926\u0947\u0916\u093e, \u092e\u093e\u0901\u0917\u0940 \u0917\u0908 \u0915\u0940\u092e\u0924\u2026',
    add_field: '\u095e\u0940\u0932\u094d\u0921 \u091c\u094b\u0921\u093c\u0947\u0902',
    own_value_hint: '\u0930\u093e\u0936\u093f {cur} \u092e\u0947\u0902\u0964 \u092e\u0947\u0930\u0940 \u0938\u0902\u092a\u0924\u094d\u0924\u093f \u0914\u0930 \u0938\u0942\u091a\u093f\u092f\u094b\u0902 \u092e\u0947\u0902 \u0926\u093f\u0916\u0947\u0917\u0940\u0964 \u090f\u0906\u0908 \u0905\u0928\u0941\u092e\u093e\u0928 \u092a\u0930 \u0932\u094c\u091f\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u0916\u093e\u0932\u0940 \u0915\u0930\u0947\u0902\u0964',
    ev_title: 'बाज़ार के प्रमाण', ev_checking: 'स्रोत जाँच रहे हैं…', ev_pricing: 'बिकी कीमतें जाँच रहे हैं…', ev_own: 'आपके रिकॉर्ड', ev_lots: 'बिके हुए लॉट',
    ev_lead: '<strong>{what}: {n}</strong>, नीलामी में बिक्री {when}।', ev_most: '{n} में से {k} की कीमत:', ev_from_to: 'कीमत:', ev_stop: '।',
    ev_kinds: {
      painting: ['{maker} की पेंटिंग', '{maker} की पेंटिंग'], paper: ['काग़ज़ पर {maker} का काम', 'काग़ज़ पर {maker} के काम'],
      print: ['{maker} का प्रिंट', '{maker} के प्रिंट'], photo: ['{maker} की तस्वीर', '{maker} की तस्वीरें'],
      sculpture: ['{maker} की मूर्ति या वस्तु', '{maker} की मूर्तियाँ और वस्तुएँ'], after: ['{maker} की नक़ल', '{maker} की नक़लें'],
      work: ['{maker} की कृति', '{maker} की कृतियाँ'], lot: ['ऐसा {maker} लॉट', 'ऐसे {maker} लॉट'],
    },
    ev_estimate: 'अनुमान', ev_same: 'वही शीर्षक', ev_more: '{n} और दिखाएँ',
    ev_mix: 'अनुमान में तीन हिस्से ये कीमतें हैं और एक हिस्सा आपकी फ़ोटो पर एआई की राय।', ev_mix_same: 'अनुमान में तीन हिस्से इसी शीर्षक की बिक्री कीमत है और एक हिस्सा आपकी फ़ोटो पर एआई की राय।', ev_mix_half: 'अनुमान में आधा हिस्सा ये कीमतें हैं और आधा आपकी फ़ोटो पर एआई की राय।',
    ev_mix_major: 'एआई इस कृति को कलाकार की आम कीमतों से बहुत ऊपर रखता है, जैसा मशहूर और बड़ी कृतियों के साथ होता है। इसलिए अनुमान में तीन हिस्से एआई की राय हैं, एक हिस्सा ये कीमतें, और दायरा चौड़ा है। भरोसा करने से पहले इसी कृति की बिक्री खोज लें।',
    ev_mix_none: 'अनुमान इन्हीं कीमतों से है।', ev_ai_said: 'सिर्फ़ एआई का अनुमान था',
    ev_after: 'मूल्य प्रतिकृति के रूप में लगाया गया है, इसलिए सिर्फ़ वे कृतियाँ दिखाई हैं जो कलाकार की नक़ल के रूप में बिकीं। इनसे अनुमान नहीं बदला।',
    ev_unsure: 'फ़ोटो से तय नहीं होता कि यह मूल कृति है, सीमित संस्करण है या प्रतिकृति, इसलिए इन कीमतों से अनुमान नहीं बदला। ऊपर मूल्य के नीचे चुनें कि यह क्या है, तब ये कीमतें जुड़ेंगी।',
    ev_other: 'इनमें से कोई इसी तरह की कृति नहीं है, इसलिए इनसे अनुमान नहीं बदला।', ev_few: 'एक ही बिक्री से अनुमान नहीं बदला जाता।', ev_credit: 'कीमतों में खरीदार का प्रीमियम शामिल है। बिके लॉट:',
    ev_basis: ['1 बिकी कीमत पर आधारित', '{n} बिकी कीमतों पर आधारित'], ev_basis_same: ['इसी शीर्षक की 1 बिक्री पर आधारित', 'इसी शीर्षक की {n} बिक्रियों पर आधारित'], ev_basis_card: 'इसी कार्ड का बाज़ार मूल्य, {s} से', ev_basis_ai: 'एआई का अंदाज़ा, बिक्री से मिलाया नहीं गया', ev_basis_major: 'ज़्यादातर एआई की राय: एक बड़ी कृति',
    ev_apply: 'इन कीमतों से अनुमान बदलें', ev_updated: 'अनुमान बदल गया',
    ev_reported: 'ख़बरों में दर्ज बिक्री', ev_reported_note: 'ख़बरों में ज़्यादातर सबसे ऊँची बिक्री आती है। इनसे पता चलता है कि कलाकार की कीमतें कहाँ तक जाती हैं, इस कृति की कीमत नहीं।',
    ev_asking: 'माँगी गई कीमत का मध्य', ev_listings: 'लिस्टिंग',
    ev_none: 'कोई बिकी कीमत नहीं मिली, इसलिए यह रेंज सिर्फ़ एआई का अंदाज़ा है। इसे मोटा अनुमान मानें।',
    ev_repro: 'मूल्य प्रतिकृति के रूप में लगाया गया है, इसलिए मूल कृतियों की कीमतें इस पर लागू नहीं होतीं। मूल कृति या सीमित संस्करण हो तो ऊपर मूल्य के नीचे चुनें।',
    ev_ambiguous: 'इस कार्ड की एक से ज़्यादा छपाई मिलती है, इसलिए एक दाम तय नहीं किया गया। अपनी छपाई देखने के लिए कोई पंक्ति खोलें।',
    ev_range: 'मिलते रिकॉर्ड', ev_use: 'मेरा मूल्य बनाएँ', ev_used: 'मूल्य बाज़ार के प्रमाण से लिया गया',
    ev_failed: 'इन तक पहुँच नहीं हुई:', ev_lookup: 'खोजें', ev_this_work: 'इस कृति की बिक्री',
    import_records: 'मूल्य रिकॉर्ड आयात करें', import_records_sub: 'CSV जिसमें शीर्षक या कलाकार, मूल्य, और चाहें तो मुद्रा व वर्ष हो। इसी ब्राउज़र में रहता है।',
    remove_records: 'मूल्य रिकॉर्ड हटाएँ', records_none: 'हटाने के लिए कोई मूल्य रिकॉर्ड नहीं', records_removed: 'मूल्य रिकॉर्ड हटा दिए गए',
    records_added: 'मूल्य रिकॉर्ड तैयार', records_skipped: 'बिना मूल्य की पंक्तियाँ छोड़ी गईं', records_norate: 'इस मुद्रा की विनिमय दर नहीं मिली:', records_bad: 'CSV में मूल्य का कॉलम और शीर्षक या कलाकार का कॉलम चाहिए',
    similar: 'मिलती-जुलती वस्तुएँ', ai_estimates: '\u090f\u0906\u0908 \u0905\u0928\u0941\u092e\u093e\u0928',
    launch_price: '\u0932\u0949\u0928\u094d\u091a \u0915\u0940\u092e\u0924', released: '\u0930\u093f\u0932\u0940\u095b \u0935\u0930\u094d\u0937', demand: '\u092e\u093e\u0902\u0917', rarity: '\u0926\u0941\u0930\u094d\u0932\u092d\u0924\u093e',
    from: '\u092e\u0942\u0932:', match_conf: '% \u092e\u093f\u0932\u093e\u0928 \u0935\u093f\u0936\u094d\u0935\u093e\u0938', identity_via: '\u092a\u0939\u091a\u093e\u0928 \u0938\u094d\u0930\u094b\u0924:', identified_on: '\u092a\u0939\u091a\u093e\u0928\u093e \u0917\u092f\u093e:',
    footer_note: '\u092e\u0942\u0932\u094d\u092f \u090f\u0906\u0908 \u0905\u0928\u0941\u092e\u093e\u0928 \u0939\u0948\u0902 \u0914\u0930 \u0935\u093e\u0938\u094d\u0924\u0935\u093f\u0915 \u092c\u093e\u095b\u093e\u0930 \u0915\u0940\u092e\u0924\u094b\u0902 \u0938\u0947 \u092d\u093f\u0928\u094d\u0928 \u0939\u094b \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964',
    verified_chip: '\u2713 \u092c\u093e\u0930\u0915\u094b\u0921 \u0938\u0924\u094d\u092f\u093e\u092a\u093f\u0924', delta_sfx: '\u00b7 5 \u0935\u0930\u094d\u0937',
    toast_saved_asset: '\u092e\u0947\u0930\u0940 \u0938\u0902\u092a\u0924\u094d\u0924\u093f \u092e\u0947\u0902 \u0938\u0939\u0947\u091c\u093e \u0917\u092f\u093e', toast_removed_asset: '\u092e\u0947\u0930\u0940 \u0938\u0902\u092a\u0924\u094d\u0924\u093f \u0938\u0947 \u0939\u091f\u093e\u092f\u093e \u0917\u092f\u093e',
    toast_removed: '\u0907\u0924\u093f\u0939\u093e\u0938 \u0938\u0947 \u0939\u091f\u093e\u092f\u093e \u0917\u092f\u093e', toast_cleared: '\u0907\u0924\u093f\u0939\u093e\u0938 \u0938\u093e\u095e \u0939\u094b \u0917\u092f\u093e',
    toast_photo_added: '\u092b\u094b\u091f\u094b \u091c\u0941\u0921\u093c \u0917\u0908', toast_photos_added: '\u092b\u094b\u091f\u094b \u091c\u0941\u0921\u093c \u0917\u0908\u0902',
    toast_updated: 'परिणाम अपडेट हुआ', toast_signed_out: '\u0938\u093e\u0907\u0928 \u0906\u0909\u091f \u0939\u094b \u0917\u092f\u093e',
    toast_guest: '\u0905\u0924\u093f\u0925\u093f \u0930\u0942\u092a \u092e\u0947\u0902 \u0926\u0947\u0916 \u0930\u0939\u0947 \u0939\u0948\u0902\u0964 \u090f\u0906\u0908 \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902\u0964',
    ai_not_configured: 'इस साइट पर स्कैन अभी सेट नहीं है। कृपया साइट ओनर से संपर्क करें।',
    err_busy: '\u090f\u0906\u0908 \u0938\u0947\u0935\u093e \u0905\u092d\u0940 \u0935\u094d\u092f\u0938\u094d\u0924 \u0939\u0948\u0964 \u0915\u0943\u092a\u092f\u093e \u0925\u094b\u0921\u093c\u0940 \u0926\u0947\u0930 \u092e\u0947\u0902 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964',
    loading_extras: 'मूल्य ट्रेंड और मिलती-जुलती वस्तुएँ लोड हो रही हैं…',
    sign_in_ai: '\u090f\u0906\u0908 \u0938\u0941\u0935\u093f\u0927\u093e\u0913\u0902 \u0915\u0947 \u0932\u093f\u090f Google \u0938\u0947 \u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902',
    
    continue_google: 'Google \u0938\u0947 \u091c\u093e\u0930\u0940 \u0930\u0916\u0947\u0902',
    gsi_hint: '\u091c\u093e\u0930\u0940 \u0930\u0916\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u0905\u092a\u0928\u0947 Google \u0916\u093e\u0924\u0947 \u0938\u0947 \u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902\u0964',
    skip_for_now: '\u0905\u092d\u0940 \u091b\u094b\u0921\u093c\u0947\u0902',
    skip_hint: '\u091b\u094b\u0921\u093c\u0928\u0947 \u092a\u0930 \u0938\u092c \u0915\u0941\u091b \u0926\u0947\u0916 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902; \u090f\u0906\u0908 \u0938\u094d\u0915\u0948\u0928 \u0914\u0930 \u091a\u0948\u091f \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u0907\u0928 \u0907\u0928 \u091a\u093e\u0939\u093f\u090f\u0964',
    select: '\u091a\u0941\u0928\u0947\u0902', cancel: '\u0930\u0926\u094d\u0926 \u0915\u0930\u0947\u0902', move: '\u0932\u0947 \u091c\u093e\u090f\u0901', copy: '\u0915\u0949\u092a\u0940 \u0915\u0930\u0947\u0902', remove: '\u0939\u091f\u093e\u090f\u0901', selected: '\u091a\u092f\u0928\u093f\u0924',
    choose_portfolio: 'संग्रह चुनें', new_portfolio: 'नया संग्रह…', new_portfolio_short: '\u0928\u092f\u093e',
    default_portfolio: 'मुख्य संग्रह',
    no_other_portfolios: 'अभी कोई और संग्रह नहीं है। नीचे नया बनाएँ।',
    portfolio_name_prompt: 'संग्रह का नाम',
    moved_toast: '\u0906\u0907\u091f\u092e \u0932\u0947 \u091c\u093e\u090f \u0917\u090f', copied_toast: '\u0906\u0907\u091f\u092e \u0915\u0949\u092a\u0940 \u0939\u0941\u090f', removed_bulk: '\u0938\u0902\u092a\u0924\u094d\u0924\u093f \u0938\u0947 \u0939\u091f\u093e\u090f \u0917\u090f',
    portfolio_over_time: 'समय के साथ मूल्य', range_all: '\u092a\u0942\u0930\u093e',
    pf_note: 'संपत्ति बदलने पर मूल्य दिन में एक बार दर्ज होता है। लाइन को चलते देखने के लिए कल फिर देखें।',
    sort_newest: '\u0928\u0935\u0940\u0928\u0924\u092e', sort_value_high: '\u0938\u092c\u0938\u0947 \u092e\u0939\u0902\u0917\u093e', sort_value_low: '\u0938\u092c\u0938\u0947 \u0938\u0938\u094d\u0924\u093e', sort_name: '\u0928\u093e\u092e A-Z',
    export_csv: 'संपत्ति निर्यात करें', filter_all: '\u0938\u092d\u0940',
    sfx_1y: '\u00b7 1 \u0935\u0930\u094d\u0937', sfx_10y: '\u00b7 10 \u0935\u0930\u094d\u0937', yours_badge: '\u0906\u092a\u0915\u093e',
    cam_secure: '\u0915\u0948\u092e\u0930\u0947 \u0915\u0947 \u0932\u093f\u090f \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 (HTTPS) \u0915\u0928\u0947\u0915\u094d\u0936\u0928 \u091a\u093e\u0939\u093f\u090f\u0964 \u0910\u092a \u0915\u093e \u0921\u093f\u092a\u094d\u0932\u0949\u092f \u0915\u093f\u092f\u093e \u0917\u092f\u093e URL \u0916\u094b\u0932\u0947\u0902\u0964',
    cam_denied: '\u0915\u0948\u092e\u0930\u093e \u0905\u0928\u0941\u092e\u0924\u093f \u0928\u0939\u0940\u0902 \u092e\u093f\u0932\u0940\u0964 \u092c\u094d\u0930\u093e\u0909\u095b\u0930 \u0938\u0947\u091f\u093f\u0902\u0917 \u092e\u0947\u0902 \u0905\u0928\u0941\u092e\u0924\u093f \u0926\u0947\u0915\u0930 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964',
    cam_none: '\u0907\u0938 \u0921\u093f\u0935\u093e\u0907\u0938 \u092a\u0930 \u0915\u094b\u0908 \u0915\u0948\u092e\u0930\u093e \u0928\u0939\u0940\u0902 \u092e\u093f\u0932\u093e\u0964 \u0906\u092a \u092b\u094b\u091f\u094b \u0905\u092a\u0932\u094b\u0921 \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964',
    cam_busy: '\u0915\u0948\u092e\u0930\u093e \u0915\u093f\u0938\u0940 \u0914\u0930 \u0910\u092a \u092e\u0947\u0902 \u0907\u0938\u094d\u0924\u0947\u092e\u093e\u0932 \u0939\u094b \u0930\u0939\u093e \u0939\u0948\u0964 \u0909\u0938\u0947 \u092c\u0902\u0926 \u0915\u0930\u0915\u0947 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964',
    assets_title: 'मेरी संपत्ति',
    tab_scan: 'स्कैन',
    scan_hero: 'कोई वस्तु स्कैन करें',
    scan_hero_sub: 'या फोटो अपलोड करें',
    sample_card: 'नमूना परिणाम देखें',
    sample_card_sub: 'स्कैन से पहले पूरा परिणाम',
    sample_note: 'नमूना परिणाम: {date} का असली स्कैन{note}। मूल्य अनुमान हैं, आधिकारिक मूल्यांकन नहीं।', sample_told: ', AI को यह बताने के बाद: “{n}”', sample_print: 'आर्ट प्रिंट', sample_watch: 'घड़ी', sample_coin: 'सिक्का', sample_tcard: 'ट्रेडिंग कार्ड',
    shared_note: 'आपके साथ साझा किया गया: किसी का {date} का स्कैन। फ़ोटो शामिल नहीं है। मूल्य अनुमान हैं, आधिकारिक मूल्यांकन नहीं।', share: 'साझा करें',
    ins_title: 'बीमा के लिए', ins_paid: 'आपने कितना दिया', ins_when: 'कब खरीदा', ins_receipt: 'रसीद', ins_add: 'रसीद की फ़ोटो जोड़ें', ins_replace: 'रसीद बदलें', ins_unread: 'वह तस्वीर पढ़ी नहीं जा सकी', ins_make: 'बीमा रिकॉर्ड बनाएँ',
    search_assets_ph: 'संपत्ति खोजें…',
    assets_empty_pf: 'यहाँ कोई स्कैन सहेजें, या दूसरे संग्रह से संपत्ति यहाँ लाएँ।',
    clear_title: 'स्कैन इतिहास साफ़ करें?',
    clear_msg: 'मेरी संपत्ति में सहेजे स्कैन बने रहेंगे।',
    clear_ok: 'इतिहास साफ़ करें',
    create: 'बनाएँ',
    undo: 'वापस लें',
    scan_another: 'एक और स्कैन',
    scan_own: 'अपनी वस्तु स्कैन करें',
    new_chat: 'नई चैट',
    chat_cleared: 'चैट साफ़ हुई',
    optional: 'वैकल्पिक',
    key_active: 'सक्रिय',
    key_title: 'आपकी अपनी Gemini की',
    save_key: 'की सहेजें',
    key_help: 'अपने कोटे पर स्कैन करने के लिए <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">aistudio.google.com</a> से मुफ़्त की चिपकाएँ। यह इसी ब्राउज़र में रहती है और केवल Google को भेजी जाती है।',
    trend_title: 'मूल्य ट्रेंड',
    trend_note: 'एआई द्वारा अनुमानित, बिक्री रिकॉर्ड से नहीं',
    trend_flat: 'इस अवधि में कीमत में कोई बदलाव अनुमानित नहीं।',
    no_change: 'कोई बदलाव नहीं',
    about_same: 'लगभग यही कीमत',
    scan_failed: 'स्कैन नहीं हो पाया। कृपया फिर कोशिश करें।',
    home_title: 'इसकी कीमत क्या है?',
    ex_title: 'खोजें', ex_scan: 'ऐसी चीज़ स्कैन करें', recent: 'हाल के स्कैन',
    see_all: 'सभी देखें',
    history_empty_title: 'अभी कोई स्कैन नहीं',
    assets_empty_title: 'अभी कुछ सहेजा नहीं गया',
    assets_empty_pf_title: 'यह संग्रह खाली है',
    scanning_section: 'स्कैनिंग',
    key_sub: 'स्कैन इसके बिना भी चलते हैं',
  },
};
function t(k) { return (I18N[settings.lang] && I18N[settings.lang][k]) || I18N.en[k] || k; }
function applyI18n() {
  document.documentElement.lang = settings.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  const sel = $('langSelect');
  if (sel) sel.value = settings.lang;
  if (user) updateWelcome();
  renderHome(); renderHistory(); renderAssets(); renderChat();
  if (currentRecord) renderResult(currentRecord, { keepScroll: true });
  updateApiKeyStatus();
}
const langDirective = () => settings.lang === 'hi'
  ? '\n\nLanguage: write description, specs values, condition_estimate, rarity, demand, relation, and conversational replies in Hindi (Devanagari script). Keep product name, brand and model_number in their original form, and keep all JSON keys exactly in English as specified.'
  : '';

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('storage', e); } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer = null;
/* action: { label, run } adds one button, e.g. Undo, and keeps the toast up longer. */
function toast(msg, action) {
  const el = $('toast');
  el.textContent = '';
  const text = document.createElement('span');
  text.textContent = msg;
  el.appendChild(text);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-action'; b.textContent = action.label;
    b.addEventListener('click', () => { el.hidden = true; action.run(); });
    el.appendChild(b);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 6000 : 2600);
}

/* One in-app sheet replaces the browser's confirm() and prompt().
   Resolves to the typed text (input mode), true (confirm mode) or null (cancelled). */
function askSheet({ title, message = '', input = false, ok, danger = false }) {
  return new Promise(resolve => {
    const sheet = $('sheet'), field = $('sheetInput'), back = document.activeElement;
    $('sheetTitle').textContent = title;
    $('sheetMsg').textContent = message; $('sheetMsg').hidden = !message;
    $('sheetField').hidden = !input; $('sheetLabel').textContent = title; field.value = '';
    $('sheetOk').textContent = ok;
    $('sheetOk').className = 'btn btn-sm ' + (danger ? 'btn-danger' : 'btn-primary');
    sheet.hidden = false;
    (input ? field : $('sheetOk')).focus();
    const done = value => {
      sheet.hidden = true;
      $('sheetForm').onsubmit = $('sheetCancel').onclick = sheet.onkeydown = sheet.onclick = null;
      if (back && back.focus) back.focus();
      resolve(value);
    };
    $('sheetForm').onsubmit = e => {
      e.preventDefault();
      if (!input) return done(true);
      const v = field.value.trim();
      if (v) done(v); else field.focus();
    };
    $('sheetCancel').onclick = () => done(null);
    sheet.onclick = e => { if (e.target === sheet) done(null); };
    sheet.onkeydown = e => { if (e.key === 'Escape') done(null); };
  });
}

function fmtMoney(usd) {
  if (usd == null || isNaN(usd)) return '—';
  const inINR = settings.currency === 'INR';
  const val = inINR ? usd * fx.rate : usd;
  const opts = { style: 'currency', currency: inINR ? 'INR' : 'USD', maximumFractionDigits: 0 };
  return new Intl.NumberFormat(inINR ? 'en-IN' : 'en-US', opts).format(val);
}
/* An estimate is only good to about two figures, so it is not written out to the last rupee. */
function roundEst(usd) {
  const rate = settings.currency === 'INR' ? fx.rate : 1, v = usd * rate;
  if (!(v >= 1000)) return usd;
  const step = 10 ** (Math.floor(Math.log10(v)) - 1);
  return Math.round(v / step) * step / rate;
}
const fmtEst = usd => fmtMoney(roundEst(usd));
const fmtEstShort = usd => fmtShort(roundEst(usd));
// an item's value in a list: the owner's own figure as given, an estimate rounded
const listValue = rec => (rec.customValueUsd != null ? fmtShort(rec.customValueUsd) : rec.data.est_value_usd != null ? fmtEstShort(rec.data.est_value_usd) : '');
/* Three figures at most: ₹2.26 Cr, ₹98.8 L, $243K. Whole amounts below a lakh. */
function fmtShort(usd) {
  const inr = settings.currency === 'INR', v = inr ? usd * fx.rate : usd;
  const [size, unit] = v < 99950 ? [1, ''] : inr ? (v >= 9.995e6 ? [1e7, ' Cr'] : [1e5, ' L']) : v >= 9.995e5 ? [1e6, 'M'] : [1e3, 'K'];
  return size === 1 ? fmtMoney(usd) : (inr ? '₹' : '$') + +(v / size).toPrecision(3) + unit;
}
const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/* ---------- storage: IndexedDB for unlimited history ---------- */
const idb = {
  db: null, ok: false,
  open() {
    return new Promise((resolve, reject) => {
      const rq = indexedDB.open('valuater', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => { idb.db = rq.result; resolve(); };
      rq.onerror = () => reject(rq.error);
    });
  },
  get(k) {
    return new Promise((resolve, reject) => {
      const r = idb.db.transaction('kv').objectStore('kv').get(k);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  },
  set(k, v) {
    return new Promise((resolve, reject) => {
      const tx = idb.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  },
};
async function initStorage() {
  try {
    await idb.open();
    const stored = await idb.get('history');
    if (Array.isArray(stored)) historyItems = stored;
    else {
      // one-time migration from localStorage
      historyItems = load(LS.history, []);
      if (historyItems.length) await idb.set('history', historyItems);
    }
    idb.ok = true;
  } catch {
    historyItems = load(LS.history, []);
  }
}

/* daily portfolio snapshots — real data for the market-style chart */
function updateSeries() {
  const day = new Date().toISOString().slice(0, 10);
  const total = historyItems.filter(r => r.asset).reduce((sum, r) => sum + (displayValueUsd(r) || 0), 0);
  let series = load(LS_EXTRA.series, []);
  const last = series[series.length - 1];
  if (last && last.d === day) last.v = total;
  else series.push({ d: day, v: total });
  if (series.length > 1100) series = series.slice(-1100);
  save(LS_EXTRA.series, series);
}

/* ---------- theme ---------- */
function applyTheme() {
  const sys = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const mode = settings.theme === 'system' ? (sys ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = mode;
  document.querySelectorAll('[data-set-theme]').forEach(b =>
    b.setAttribute('aria-checked', String(b.dataset.setTheme === settings.theme)));
  if (trendChart && currentRecord) renderTrendChart(currentRecord.data, currentRecord.chartRange);
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.theme === 'system') applyTheme();
});

/* ---------- currency ---------- */
function applyCurrency() {
  document.querySelectorAll('[data-set-currency]').forEach(b =>
    b.setAttribute('aria-checked', String(b.dataset.setCurrency === settings.currency)));
  if (currentRecord) renderResult(currentRecord, { keepScroll: true });
  renderHome();
  renderHistory();
  renderAssets();
  renderChat();
}
async function refreshFx() {
  const cached = load(LS.fx, null);
  if (cached && Date.now() - cached.ts < FX_TTL) { fx = cached; updateFxNote(); return; }
  for (const src of FX_SOURCES) {
    try {
      const r = await fetch(src.url);
      const rate = src.pick(await r.json());
      if (rate) {
        fx = { rate, ts: Date.now(), live: true };
        save(LS.fx, fx);
        break;
      }
    } catch { /* try next source */ }
  }
  updateFxNote();
}
function updateFxNote() {
  const el = $('fxNote');
  if (el) el.textContent = `1 USD ≈ ₹${fx.rate.toFixed(2)}${fx.live ? ', live' : ', approx.'}`;
}

/* ---------- views ---------- */
function showView(id) {
  ['homeView', 'scanView', 'historyView', 'assetsView', 'chatView', 'settingsView'].forEach(v => { $(v).hidden = v !== id; });
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.view === id;
    t.classList.toggle('active', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  if (id === 'homeView') renderHome();
  if (id === 'scanView') enterScan(); else leaveScan();
  if (id !== 'assetsView' && selMode) { selMode = false; selIds.clear(); }
  const bb = $('bulkBar');
  if (bb && id !== 'assetsView') bb.hidden = true;
  if (id === 'historyView') renderHistory();
  if (id === 'assetsView') renderAssets();
  if (id === 'chatView') { renderChat(); requestAnimationFrame(scrollChatToEnd); }
  window.scrollTo(0, 0);
}

/* ---------- auth ---------- */
function decodeJwt(cred) {
  const part = cred.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const json = decodeURIComponent(atob(part).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
  return JSON.parse(json);
}
/* Google's token is checked once by the proxy, which answers with a 30-day pass for AI scan and chat. */
async function getPass(credential) {
  const r = await fetch(PROXY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }), signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('pass ' + r.status);
  return (await r.json()).pass;
}
const hasPass = () => !!user && parseInt(user.pass) * 1000 > Date.now();
async function onGoogleCredential(resp) {
  try {
    const p = decodeJwt(resp.credential);
    const pass = await getPass(resp.credential);
    user = { name: p.name || p.email, given: p.given_name || '', email: p.email, picture: p.picture || '', sub: p.sub, pass };
    save(LS.user, user);
    enterApp();
    toast(`Signed in as ${user.name}`);
  } catch (e) {
    console.error(e);
    toast('Sign-in failed. Please try again.');
  }
}
function initGsi() {
  if (!effClientId() || !window.google || !google.accounts || gsiReady) return;
  try {
    google.accounts.id.initialize({
      client_id: effClientId(),
      callback: onGoogleCredential,
      auto_select: false,
      ux_mode: 'popup',
    });
    // Real GIS button rendered invisibly over the custom "Continue with Google" pill
    google.accounts.id.renderButton($('gsiButton'), {
      theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 220,
    });
    gsiReady = true;
  } catch (e) {
    console.error('GSI init', e);
    $('gsiHint').textContent = 'Could not load Google Sign-In. Check the Client ID and that this URL is an authorized origin.';
  }
}
function showAuth() {
  $('authView').hidden = false;
  $('shell').hidden = true;
  $('resultView').hidden = true;
  $('originCode').textContent = location.origin.startsWith('http') ? location.origin : 'your deployed https:// URL';
  const hasId = !!effClientId();
  $('gsiWrap').hidden = !hasId;
  $('oauthSetup').hidden = hasId;
  if (hasId) {
    if (window.google && google.accounts) initGsi();
    else {
      let tries = 0;
      const t = setInterval(() => {
        if (window.google && google.accounts) { clearInterval(t); initGsi(); }
        else if (++tries > 40) {
          clearInterval(t);
          $('gsiHint').textContent = 'Google Sign-In script failed to load. Check your connection and reload.';
        }
      }, 250);
    }
  }
}
function enterApp() {
  $('authView').hidden = true;
  $('shell').hidden = false;
  $('avatarBtn').hidden = isGuest();
  $('avatarImg').src = user.picture || avatarFallback(user.name);
  $('settingsAvatar').src = user.picture || avatarFallback(user.name);
  $('settingsName').textContent = user.name;
  $('settingsEmail').textContent = !isGuest() ? user.email : GATED ? t('guest_locked') : t('static_account');
  $('accountCard').hidden = isGuest() && !GATED; // a guest on the static site has no account to show
  $('signOutBtn').hidden = isGuest();
  $('signInBtn').hidden = !isGuest() || !GATED;
  const showCfg = isSetupMode() && !isGuest();
  $('apiKeyCard').hidden = HOSTED && !showCfg;
  $('clientIdCard').hidden = !HOSTED || !showCfg;
  updateWelcome();
  showView('homeView');
}
function updateWelcome() {
  const guestLocked = isGuest() && GATED;
  $('welcomeSub').textContent = t(guestLocked ? 'guest_sub' : (effApiKey() || PROXY_URL || HOSTED) ? 'welcome_sub' : 'static_sub');
}
/* One row of a scan list; History, My Assets and Home's recent scans share it. */
const scanRowHtml = (it, value) => `
      <button class="history-open" data-open="${it.id}" type="button">
        <img class="history-thumb" src="${it.thumb}" alt="">
        <span class="history-body">
          <strong>${esc(it.data.name)}</strong>
          <span>${esc(it.data.brand || normCat(it.data.category))}${it.data.brand || it.data.category ? ' · ' : ''}${fmtDate(it.ts)}</span>
        </span>
        <span class="history-value">${value}</span>
      </button>`;
/* Items for Home's demo loop: line drawings and example estimates (USD), shown in the user's currency. */
const DEMO_ITEMS = [
  { name: 'Casio F-91W', usd: 20, art: '<rect x="44" y="10" width="32" height="24" rx="4"/><rect x="44" y="86" width="32" height="24" rx="4"/><rect x="32" y="34" width="56" height="52" rx="13"/><rect x="43" y="47" width="34" height="19" rx="3"/><path d="M47 75h11M65 75h8"/>' },
  { name: 'Framed art print', usd: 45, art: '<rect x="14" y="22" width="92" height="76" rx="3"/><rect x="25" y="33" width="70" height="54"/><path d="M25 79l19-21 13 13 10-9 28 25"/><circle cx="78" cy="48" r="6"/>' },
  { name: 'Nike Air Force 1', usd: 110, art: '<path d="M12 84h94a5 5 0 0 0 3-9c-8-7-22-8-33-16L64 44c-3 7-13 9-19 4l-7-6-24 7c-3 11-3 23-2 35z"/><path d="M12 73h96"/><path d="M56 54l7 6M64 47l7 6"/>' },
  { name: 'Holo trading card', usd: 300, art: '<rect x="32" y="12" width="56" height="96" rx="7"/><rect x="41" y="22" width="38" height="36" rx="3"/><path d="M60 29l3.4 7 7.6 1-5.5 5.4 1.3 7.6-6.8-3.6-6.8 3.6 1.3-7.6L49 37l7.6-1z"/><path d="M41 69h38M41 79h38M41 89h23"/>' },
];
function renderDemo() {
  $('homeDemo').innerHTML = DEMO_ITEMS.map(it => `
    <span class="demo-slide">
      <svg viewBox="0 0 120 120">${it.art.replace(/<(rect|path|circle) /g, '<$1 pathLength="1" ')}</svg>
      <span class="demo-chip">${esc(it.name)} <b>≈ ${fmtMoney(it.usd)}</b></span>
    </span>`).join('') + '<span class="demo-line"></span>';
}
/* Explore's code and words load after Home has painted */
function renderExplore() {
  if ($('exploreBlock')) loadScript('explore.js').then(() => drawExplore()).catch(() => {});
}
function renderHome() {
  if (!$('ovPortfolio')) return;
  if ($('homeDemo').dataset.cur !== settings.currency) { renderDemo(); $('homeDemo').dataset.cur = settings.currency; }
  const items = assetItems();
  const total = items.reduce((sum, r) => sum + (displayValueUsd(r) || 0), 0);
  // Home fills with the user's own scans as they arrive; a first visit shows the actions only
  const recent = historyItems.slice(0, 3);
  $('recentBlock').hidden = !recent.length;
  $('recentList').innerHTML = recent.map(it => `<li class="history-item">${scanRowHtml(it, listValue(it))}</li>`).join('');
  $('ovBlock').hidden = !items.length;
  $('ovPortfolio').textContent = fmtShort(total);
  $('ovAssets').textContent = String(items.length);
  $('ovScans').textContent = String(historyItems.length);
  renderExplore();
}
function enterAsGuest() {
  user = { guest: true, chose: true, name: 'Guest', email: '', picture: '', sub: 'guest' }; // chose: Skip was their own choice
  save(LS.user, user);
  enterApp();
  toast(t('toast_guest'));
}
/* Saved, real results, so the full report can be seen before signing in. sample.js holds them; the photos are files beside it. */
function openSample(id) {
  const all = window.VALUATER_SAMPLES;
  if (!all) { loadScript('sample.js').then(() => openSample(id), () => toast(t('err_offline_sample'))); return; }
  const s = all.find(x => x.id === id) || all[0], img = `samples/${s.id}.jpg${ASSET_V}`;
  const rec = { ...s, thumb: img, img, notes: '', fields: [], enriched: true, sample: s.id, readOnly: true };
  if ($('resultView').hidden) return openResult(rec);
  currentRecord = rec; // already on a sample: swap it in place
  renderResult(rec);
  $('resultScroll').scrollTop = 0;
}
/* Gate for AI features. Returns true when the caller should stop. */
function aiGate() {
  if (GATED && (isGuest() || !hasPass())) { // a guest, or a sign-in whose pass has run out
    toast(t('sign_in_ai'));
    user = null;
    localStorage.removeItem(LS.user);
    showAuth();
    return true;
  }
  if (!effApiKey() && !(CONFIG.USE_PROXY && !proxyDead)) {
    if (isSetupMode() || !HOSTED) {
      toast(HOSTED ? 'Add your Gemini API key below' : t('need_key'));
      showView('settingsView');
      $('apiKeyCard').open = true;
      $('apiKeyInput').focus();
    } else {
      toast(t('ai_not_configured'));
    }
    return true;
  }
  return false;
}
const avatarFallback = name => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#222222"/><text x="32" y="41" font-family="sans-serif" font-size="26" fill="#fff" text-anchor="middle" font-weight="700">${esc((name || '?')[0].toUpperCase())}</text></svg>`);
function signOut() {
  user = null;
  localStorage.removeItem(LS.user);
  try { if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); } catch {}
  stopCamera();
  showAuth();
  toast(t('toast_signed_out'));
}

/* ---------- camera ---------- */
async function startCamera() {
  $('vpError').hidden = true;
  if (!window.isSecureContext) {
    return camError(t('cam_secure'));
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return camError('This browser does not support camera access. You can still upload a photo.');
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false,
    });
  } catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      return camError(t('cam_denied'));
    if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')
      return camError(t('cam_none'));
    if (e.name === 'NotReadableError')
      return camError(t('cam_busy'));
    return camError('Could not start the camera: ' + (e.message || e.name));
  }
  if ($('scanView').hidden || capturedFull) { stopCamera(); return; } // the user moved on while the prompt was open
  save(LS_EXTRA.cam, true);
  const v = $('cameraFeed');
  v.srcObject = stream;
  v.hidden = false;
  try { await v.play(); } catch {}
  $('vpIdle').hidden = true;
  $('captureImg').hidden = true;
  $('liveControls').hidden = false;
  $('captureControls').hidden = true;
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    hasMultipleCams = devs.filter(d => d.kind === 'videoinput').length > 1;
  } catch { hasMultipleCams = false; }
  $('flipBtn').hidden = !hasMultipleCams;
}
function camError(msg) {
  stopCamera();
  $('vpIdle').hidden = true;
  $('vpError').hidden = false;
  $('vpErrorMsg').textContent = msg;
}
function stopCamera() {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  const v = $('cameraFeed');
  v.srcObject = null;
  v.hidden = true;
  $('liveControls').hidden = true;
}
async function flipCamera() {
  facing = facing === 'environment' ? 'user' : 'environment';
  stopCamera();
  await startCamera();
}
function scaleToDataUrl(source, w, h, max, q) {
  const scale = Math.min(1, max / Math.max(w, h));
  const c = $('workCanvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
function capturePhoto() {
  const v = $('cameraFeed');
  if (!v.videoWidth) { toast('Camera not ready yet'); return; }
  setCaptured(v, v.videoWidth, v.videoHeight, 'camera');
}
/* A captured or uploaded photo goes straight to the scan: no second tap. */
function setCaptured(source, w, h, from) {
  capturedFull = scaleToDataUrl(source, w, h, 768, 0.8);
  capturedMid = scaleToDataUrl(source, w, h, 640, 0.78);
  capturedThumb = scaleToDataUrl(source, w, h, 256, 0.75);
  capturedFrom = from;
  stopCamera();
  const img = $('captureImg');
  img.src = capturedFull;
  img.hidden = false;
  $('vpIdle').hidden = true;
  $('vpError').hidden = true;
  $('captureControls').hidden = false;
  analyze();
}
/* Back to an empty scan surface. Cancels a scan in flight: its answer is ignored. */
function resetScan() {
  scanRun++;
  analyzing = false;
  capturedFull = capturedMid = capturedThumb = null;
  $('captureImg').hidden = true;
  $('captureControls').hidden = true;
  $('scanline').hidden = true;
  $('vpAnalyzing').hidden = true;
  $('vpFail').hidden = true;
  $('vpError').hidden = true;
  $('vpIdle').hidden = false;
}
function retake() {
  const from = capturedFrom;
  resetScan();
  if (from === 'camera') startCamera();
}
/* Opening Scan starts the camera by itself once the user has allowed it before.
   The first visit keeps the explain-then-ask screen, so the permission prompt has context. */
async function enterScan() {
  if (capturedFull || stream) return;
  resetScan();
  let granted = load(LS_EXTRA.cam, false);
  try {
    const st = await navigator.permissions.query({ name: 'camera' });
    if (st.state === 'granted') granted = true;
    if (st.state === 'denied') granted = false;
  } catch { /* Permissions API has no camera entry here: fall back to the remembered answer */ }
  if (granted && !$('scanView').hidden && !capturedFull) startCamera();
}
function leaveScan() {
  stopCamera();
  if (capturedFull && $('resultView').hidden) resetScan();
}
function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => { setCaptured(im, im.naturalWidth, im.naturalHeight, 'file'); URL.revokeObjectURL(url); };
  im.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that image'); };
  im.src = url;
}

/* ---------- barcode verification (free, keyless) ---------- */
async function detectBarcode(dataUrl) {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
    const im = new Image();
    await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = dataUrl; });
    const found = await det.detect(im);
    return found && found.length ? found[0].rawValue : null;
  } catch { return null; }
}
async function lookupBarcode(code) {
  for (const mk of BARCODE_SOURCES) {
    try {
      const r = await fetch(mk(code));
      if (!r.ok) continue;
      const j = await r.json();
      const p = j && j.product;
      if (j && j.status === 1 && p && (p.product_name || p.brands)) {
        return {
          name: p.product_name || '',
          brand: (p.brands || '').split(',')[0].trim(),
          quantity: p.quantity || '',
          categories: p.categories || '',
          image_url: p.image_front_url || p.image_url || '',
          source: mk(code).includes('openfoodfacts') ? 'Open Food Facts' : 'Open Products Facts',
        };
      }
    } catch { /* try next database */ }
  }
  return null;
}

/* ---------- categories: one fixed list, so filters stay short and stable ---------- */
const CATEGORIES = ['Art', 'Collectibles', 'Watches & Jewellery', 'Electronics', 'Fashion', 'Toys & Games', 'Books & Media', 'Food & Drink', 'Home', 'Vehicles', 'Sports', 'Other'];
const CATEGORY_HINTS = [ // first match wins; also maps the free-text categories of older scans
  ['Art', /\bart|paint|print|poster|sculpt|canvas|photograph|reproduction|drawing/],
  ['Watches & Jewellery', /watch|jewel|necklace|bracelet|\brings?\b/],
  ['Collectibles', /collect|trading card|\bcoins?\b|stamp|memorabilia|figurine|antique|vintage/],
  ['Electronics', /electr|phone|laptop|computer|camera|audio|headphone|tablet|console|\btv\b|gadget/],
  ['Fashion', /fashion|cloth|apparel|shoe|sneaker|footwear|\bbags?\b|handbag|accessor|eyewear/],
  ['Toys & Games', /\btoys?\b|game|lego|puzzle/],
  ['Books & Media', /book|comic|magazine|vinyl|record|music|film|dvd/],
  ['Food & Drink', /food|beverage|drink|snack|grocer|wine|spirit/],
  ['Home', /home|furnitur|kitchen|decor|appliance|tool|garden/],
  ['Vehicles', /vehicle|\bcars?\b|bike|motor|scooter|automot/],
  ['Sports', /sport|fitness|outdoor|cycling/],
];
function normCat(raw) {
  if (!raw) return '';
  const hit = CATEGORIES.find(c => c.toLowerCase() === String(raw).trim().toLowerCase());
  if (hit) return hit;
  const low = String(raw).toLowerCase();
  const m = CATEGORY_HINTS.find(([, re]) => re.test(low));
  return m ? m[0] : 'Other';
}

/* ---------- recognition (Gemini) ---------- */
const FULL_SCHEMA = {
  type: 'object',
  properties: {
    identified: { type: 'boolean' },
    name: { type: 'string' },
    brand: { type: ['string', 'null'] },
    category: { type: ['string', 'null'] },
    origin_country: { type: ['string', 'null'] },
    manufacturer: { type: ['string', 'null'] },
    variant: { type: ['string', 'null'] },
    model_number: { type: ['string', 'null'] },
    release_year: { type: ['integer', 'null'] },
    rarity: { type: ['string', 'null'] },
    demand: { type: ['string', 'null'] },
    msrp_usd: { type: ['number', 'null'] },
    condition_estimate: { type: ['string', 'null'] },
    condition_values: {
      type: ['object', 'null'],
      properties: {
        mint_usd: { type: ['number', 'null'] },
        good_usd: { type: ['number', 'null'] },
        fair_usd: { type: ['number', 'null'] },
      },
    },
    confidence: { type: 'number' },
    description: { type: 'string' },
    est_value_usd: { type: ['number', 'null'] },
    value_low_usd: { type: ['number', 'null'] },
    value_high_usd: { type: ['number', 'null'] },
    value_trend_5yr: {
      type: 'array',
      items: {
        type: 'object',
        properties: { year: { type: 'integer' }, value_usd: { type: ['number', 'null'] } },
        required: ['year'],
      },
    },
    value_trend_10yr: {
      type: 'array',
      items: {
        type: 'object',
        properties: { year: { type: 'integer' }, value_usd: { type: ['number', 'null'] } },
        required: ['year'],
      },
    },
    value_trend_12mo: {
      type: 'array',
      items: {
        type: 'object',
        properties: { month: { type: 'string' }, value_usd: { type: ['number', 'null'] } },
        required: ['month'],
      },
    },
    specs: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, value: { type: 'string' } },
        required: ['label', 'value'],
      },
    },
    kind: { type: ['string', 'null'] },
    artist: { type: ['string', 'null'] },
    work_title: { type: ['string', 'null'] },
    other_titles: { type: ['array', 'null'], items: { type: 'string' } },
    medium: { type: ['string', 'null'] },
    art_form: { type: ['string', 'null'] },
    card_game: { type: ['string', 'null'] },
    card_name: { type: ['string', 'null'] },
    card_number: { type: ['string', 'null'] },
    card_set: { type: ['string', 'null'] },
    alternates: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, confidence: { type: ['number', 'null'] } },
        required: ['name'],
      },
    },
    similar_products: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          brand: { type: ['string', 'null'] },
          est_price_usd: { type: ['number', 'null'] },
          relation: { type: ['string', 'null'] },
          wiki_image_query: { type: ['string', 'null'] },
        },
        required: ['name'],
      },
    },
  },
  required: ['identified', 'name', 'confidence', 'description'],
};

const ANALYZE_PROMPT = `You are an item identification engine (in the spirit of Google Lens). Analyze the photo and identify the main product or object as precisely as possible - exact brand, model and variant when you are confident.

Rules:
- All monetary values are plain numbers in USD.
- est_value_usd: current typical market/resale value in 2026 for the exact item as it appears. value_low_usd / value_high_usd: realistic range.
- category: exactly one of ${CATEGORIES.map(c => `"${c}"`).join(', ')}.
- origin_country: where the brand originates; manufacturer: company that makes it.
- variant: exact edition/trim/colorway/storage/size variant visible or most likely. model_number: manufacturer model/reference number if identifiable. release_year: year this product/variant launched.
- rarity: one of "Common", "Popular", "Limited", "Rare", "Collectible", "Discontinued". demand: current resale market demand, one of "High", "Medium", "Low".
- msrp_usd: original launch retail price in USD. condition_estimate: apparent condition from the photo (e.g. "Like new", "Used, good", "Worn").
- condition_values: typical current resale value by condition {mint_usd, good_usd, fair_usd}; null when condition-based pricing is not meaningful for this item.
- specs: 5 to 8 informative label/value pairs (materials, dimensions, launch year, key features).
- alternates: up to 3 other products this could plausibly be, most likely first.
- kind: "trading_card", "artwork" or "other".
- Trading cards: card_game is "pokemon", "magic", "yugioh", "lorcana" or "onepiece" (null for any other game or sport); card_name is only the name printed on the card, with its subtitle for Lorcana ("Elsa - Spirit of Winter"); card_number is the collector number as printed (e.g. "4/102" or "OP01-001"); card_set is the set name. Null when not a trading card or not readable.
- Artworks (paintings, drawings, prints, sculpture, photographs): artist is the artist's full name, spelled out with no initials where known ("Maqbool Fida Husain", not "M. F. Husain"), when the work is signed, labelled, named in the user's note, or recognisably theirs, otherwise null. Never guess an artist from style alone. work_title is the title if known; other_titles is up to 3 other names the work is known by in sale catalogues: its title in English, in French, and in its original language (transliterated), empty when you know none; medium e.g. "Acrylic on canvas"; art_form is "original", "limited_edition_print", "reproduction" or "unknown". Null for anything that is not an artwork.
- If the image shows no commercial product (e.g. a pet or landscape), still describe the object: set identified=true, category "Other", and leave value fields null. Only set identified=false if the image is unusable (blurred, empty, unreadable).
- A photo cannot prove that something is an original or authentic. For artworks, signed items and collectibles, if the photo could show a print, poster, reproduction, replica or a picture of a famous work, name it as a reproduction of that work and value it as a reproduction. Call it an original only when the photo shows clear evidence, or the user's note says so. List the original among the alternates.
- confidence: 0..1 for the primary identification. Never above 0.9 from a photo alone. Lower it when authenticity, edition or condition cannot be seen.
Return ONLY a single JSON object with exactly these keys: identified, name, brand, category, origin_country, manufacturer, variant, model_number, release_year, rarity, demand, msrp_usd, condition_estimate, condition_values, confidence, description, est_value_usd, value_low_usd, value_high_usd, specs, kind, artist, work_title, other_titles, medium, art_form, card_game, card_name, card_number, card_set, alternates. No markdown, no commentary.`;

// Phase 1 (fast): identity + valuation only — everything needed to show a result.
// One photo is never proof, so the figure shown stops at 90%. A barcode match may go higher.
const confPct = (c, verified) => Math.min(verified && verified.source ? 99 : 90, Math.round((c || 0) * 100));
const CORE_SCHEMA = { type: 'object', properties: {}, required: ['identified', 'name', 'confidence', 'description'] };
// Phase 2 (background): the token-heavy extras that used to blow the time budget.
const ENRICH_SCHEMA = { type: 'object', properties: {}, required: [] };
(() => {
  const heavy = ['value_trend_5yr', 'value_trend_10yr', 'value_trend_12mo', 'similar_products'];
  for (const [k, v] of Object.entries(FULL_SCHEMA.properties)) {
    if (heavy.includes(k)) { if (k !== 'value_trend_10yr') ENRICH_SCHEMA.properties[k] = v; }
    else CORE_SCHEMA.properties[k] = v;
  }
})();

const ENRICH_PROMPT = `For the product named below, return ONLY JSON with these keys:
- value_trend_5yr: one entry per year for the last 5 calendar years through 2026, {year, value_usd}; null before launch.
- value_trend_12mo: 12 entries for the last 12 months, {month:"YYYY-MM", value_usd}, realistic month-to-month movement.
- similar_products: 8 close competitors, same-line or visually similar items, most similar first, each {name, brand, est_price_usd, relation, wiki_image_query}. Each is shown with a photo, so prefer well-known items that have their own English Wikipedia article. wiki_image_query is the exact title of the item's own English Wikipedia article; leave it null when it has none.
All money values are plain USD numbers. No markdown, no commentary.`;

/* Robust JSON extraction: tolerates code fences or stray prose around the object */
function extractJson(text) {
  if (!text) throw new Error('empty');
  let t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a === -1 || b === -1) throw new Error('no json');
  return JSON.parse(t.slice(a, b + 1));
}

function apiErr(status, detail) {
  if (status === 401 && detail === 'sign-in needed') { // the pass was ended on the server: the next try opens the sign-in
    if (user) { delete user.pass; save(LS.user, user); }
    return new Error(t('sign_in_ai'));
  }
  if (status === 400 && /API key/i.test(detail)) return new Error('That Gemini API key looks invalid. Check it in Settings.');
  if (status === 401 || status === 403) return new Error('The API key was rejected (restricted or disabled). Check it in Settings.');
  if (status === 429) return new Error(t('err_busy'));
  if (isTransient(status)) return new Error(t('err_busy'));
  return new Error(detail || `Recognition failed (HTTP ${status}).`);
}
// 502/504 = our serverless proxy timed out; 503/429 = Gemini capacity. All worth
// retrying, then falling back to a lighter/faster model instead of failing.
const isTransient = status => status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
const wait = ms => new Promise(r => setTimeout(r, ms));
const isModelGone = (status, detail) =>
  (status === 404 || status === 400) && /model|not (available|found|supported)|deprecated|no longer/i.test(detail);

/* Calls the Gemini Interactions API, walking a model fallback chain.
   Degrades gracefully: drops response_format if rejected, falls back to the
   legacy generateContent endpoint if the Interactions endpoint is missing.
   parts: array of {type:'text', text} | {type:'image', mime_type, data}.
   Returns the model's raw output text. */
/* A visitor's own key goes straight to Google. Without one, the serverless proxy adds the shared key. */
async function aiFetch(path, body, apiKey) {
  if (!apiKey && CONFIG.USE_PROXY && !proxyDead) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000); // never hang the UI
    try {
      const r = await fetch(PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, body, pass: user && user.pass }),
        signal: ctl.signal,
      });
      // Only a hard 404 means the function genuinely is not deployed here.
      if (r.status === 404) proxyDead = true;
      else return r;
    } catch {
      // Dropped connection or client timeout: transient, NOT a missing proxy.
      // Report it as a retryable status so the caller retries / falls back a model.
      return { ok: false, status: 504, json: async () => ({ error: { message: 'proxy timeout' } }) };
    } finally {
      clearTimeout(timer);
    }
  }
  if (!apiKey) throw new Error(t('ai_not_configured'));
  return fetch(GLA + path + `?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });
}

async function aiText(apiKey, parts, schema) {
  let lastErr = null;

  for (const path of INTERACTIONS_PATHS) {
    let endpointMissing = false;
    for (const model of MODEL_CHAIN) {
      let retried = false;
      for (const withSchema of (schema ? [true, false] : [false])) {
        const body = {
          model,
          input: parts,
          generation_config: { temperature: schema ? 0.25 : 0.6 },
        };
        if (withSchema) body.response_format = [{ type: 'text', mime_type: 'application/json', schema }];
        let r;
        try { r = await aiFetch(path, body, apiKey); }
        catch (e) {
          if (e.message === t('ai_not_configured')) throw e;
          throw new Error('Network error. Check your connection and try again.');
        }
        if (r.ok) {
          const j = await r.json();
          let text = j.output_text || '';
          if (!text && Array.isArray(j.steps)) {
            for (const s of j.steps) {
              if (s.type === 'model_output' && Array.isArray(s.content)) {
                text = s.content.filter(c => c.type === 'text').map(c => c.text).join('');
              }
            }
          }
          return text;
        }
        let detail = '';
        try { detail = (await r.json()).error?.message || ''; } catch {}
        if (r.status === 404 && !detail) { endpointMissing = true; break; }          // endpoint itself missing → next path
        if (withSchema && r.status === 400 && /response_format|schema|unknown|invalid/i.test(detail)) continue; // retry same model without schema
        if (isModelGone(r.status, detail)) { lastErr = apiErr(r.status, detail); break; } // next model
        if (isTransient(r.status)) {                                                 // busy or proxy timeout
          lastErr = apiErr(r.status, detail);
          if (!retried) { retried = true; await wait(1200); continue; }              // one quick retry, same model
          break;                                                                     // then try the next (faster) model
        }
        throw apiErr(r.status, detail);                                              // fatal (key, quota, etc.)
      }
      if (endpointMissing) break;
    }
    if (!endpointMissing) break; // model chain exhausted on a live endpoint → stop
  }

  // Legacy generateContent fallback
  const legacyParts = parts.map(p => p.type === 'image'
    ? { inline_data: { mime_type: p.mime_type, data: p.data } }
    : { text: p.text });
  for (const model of MODEL_CHAIN) {
    const body = {
      contents: [{ parts: legacyParts }],
      generationConfig: schema
        ? { temperature: 0.25, response_mime_type: 'application/json' }
        : { temperature: 0.6 },
    };
    let r;
    try { r = await aiFetch(`/v1beta/models/${model}:generateContent`, body, apiKey); }
    catch (e) {
      if (e.message === t('ai_not_configured')) throw e;
      throw new Error('Network error. Check your connection and try again.');
    }
    if (r.ok) {
      const j = await r.json();
      return j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    }
    let detail = '';
    try { detail = (await r.json()).error?.message || ''; } catch {}
    if (isModelGone(r.status, detail) || isTransient(r.status)) { lastErr = apiErr(r.status, detail); continue; }
    throw apiErr(r.status, detail);
  }
  throw lastErr || new Error('No available Gemini model could be reached. Please try again later.');
}

async function recognize(apiKey, prompt, imageB64, contextText) {
  const fullPrompt = (contextText
    ? `${prompt}\n\nAdditional context from the user (trust it for condition, variant and location):\n${contextText}`
    : prompt) + langDirective();
  const text = await aiText(apiKey, [
    { type: 'text', text: fullPrompt },
    { type: 'image', mime_type: 'image/jpeg', data: imageB64 },
  ], CORE_SCHEMA);
  return extractJson(text);
}

/* Phase 2: fetch trends + similar products after the result is already on screen. */
async function enrichRecord(rec) {
  if (rec.enriched || enriching.has(rec)) return;
  const scan = rec.scanNo;
  enriching.add(rec);
  refreshResult(rec);
  let extra = null;
  try {
    const d = rec.data;
    const who = `${d.name}${d.brand ? ' by ' + d.brand : ''}${d.variant ? ' (' + d.variant + ')' : ''}${d.est_value_usd != null ? ', currently worth about ' + Math.round(d.est_value_usd) + ' USD' : ''}.`;
    const text = await aiText(effApiKey(), [{ type: 'text', text: ENRICH_PROMPT + '\n\nProduct: ' + who + langDirective() }], ENRICH_SCHEMA);
    extra = extractJson(text);
  } catch { /* the result stands without them */ }
  if (rec.scanNo !== scan) return; // the item has become something else, with a lookup of its own
  enriching.delete(rec);
  if (extra) { rec.data = Object.assign({}, rec.data, extra); rec.enriched = true; }
  persistHistory();
  refreshResult(rec);
  renderHistory();
}

async function analyze() {
  if (analyzing || !capturedFull) return;
  if (aiGate()) return;
  const run = ++scanRun;
  const stale = () => run !== scanRun;
  analyzing = true;
  $('vpFail').hidden = true;
  $('identifyBtn').hidden = true;
  $('scanline').hidden = false;
  $('vpAnalyzing').hidden = false;
  $('analyzeStatus').textContent = t('identifying');
  try {
    // free precision boost: read the barcode locally, verify against open product databases
    let verified = null, barcode = null, bcContext = '';
    barcode = await detectBarcode(capturedFull);
    if (stale()) return;
    if (barcode) {
      $('analyzeStatus').textContent = t('bc_verifying');
      verified = await lookupBarcode(barcode);
      if (stale()) return;
      bcContext = `A barcode was detected on the item: ${barcode}.`;
      if (verified) {
        bcContext += ` VERIFIED product data from ${verified.source} (treat as authoritative for identity): name "${verified.name}", brand "${verified.brand}"${verified.quantity ? ', quantity ' + verified.quantity : ''}${verified.categories ? ', categories: ' + verified.categories : ''}.`;
      }
      $('analyzeStatus').textContent = t('identifying');
    }
    let data;
    try {
      data = await recognize(effApiKey(), ANALYZE_PROMPT, capturedFull.split(',')[1], bcContext || undefined);
    } catch (e) {
      if (e.message === 'empty' || e.message === 'no json' || e instanceof SyntaxError)
        throw new Error('Could not read the scan result. Please try again.');
      throw e;
    }
    if (stale()) return;
    if (!data.identified) throw new Error('Could not make out anything in this photo. Try a clearer, closer shot.');

    const rec = {
      id: newId(),
      ts: Date.now(),
      thumb: capturedThumb,
      img: capturedMid,
      photos: [],
      verified: verified ? { code: barcode, source: verified.source, image_url: verified.image_url } : (barcode ? { code: barcode, source: null } : null),
      data, notes: '', fields: [], asset: false, customValueUsd: null,
    };
    // sold prices settle the estimate before it is shown; a slow source is not waited for
    $('analyzeStatus').textContent = t('ev_pricing');
    await Promise.race([priceRecord(rec, true), wait(2500)]);
    if (stale()) return;
    addToHistory(rec);
    openResult(rec);
    enrichRecord(rec);
  } catch (e) {
    if (stale()) return;
    // The failure stays on the photo, with the way out beside it, until the user acts.
    $('vpFail').textContent = e.message || t('scan_failed');
    $('vpFail').hidden = false;
    $('identifyBtn').hidden = false;
  } finally {
    if (!stale()) {
      analyzing = false;
      $('scanline').hidden = true;
      $('vpAnalyzing').hidden = true;
    }
  }
}

/* ---------- history & assets (one list; assets are flagged records) ---------- */
const newId = () => (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random().toString(36).slice(2);
const assetItems = () => historyItems.filter(r => r.asset);
const displayValueUsd = rec => (rec.customValueUsd != null ? rec.customValueUsd : rec.data.est_value_usd);

function addToHistory(rec) {
  historyItems.unshift(rec);
  persistHistory();
}
function toggleAsset(rec) {
  rec.asset = !rec.asset;
  if (rec.asset) rec.portfolioId = rec.portfolioId || curPortfolio;
  persistHistory();
  renderResult(rec, { keepScroll: true });
  toast(rec.asset ? t('toast_saved_asset') : t('toast_removed_asset'));
}
/* The pinned bar under a result: Save is the action until it is done; the sample offers a real scan instead. */
function updateAssetBtn() {
  const rec = currentRecord;
  if (!rec) return;
  const save = $('saveAssetBtn'), next = $('scanAnotherBtn');
  save.hidden = !!rec.readOnly;
  $('shareBtn').hidden = !!rec.readOnly;
  save.classList.toggle('saved', !!rec.asset);
  save.classList.toggle('btn-primary', !rec.asset);
  save.setAttribute('aria-pressed', String(!!rec.asset));
  $('saveAssetLabel').textContent = rec.asset ? t('in_assets') : t('save_to_assets');
  next.textContent = rec.readOnly ? t('scan_own') : t('scan_another');
  next.className = 'btn ' + (rec.readOnly ? 'btn-primary btn-wide' : 'btn-ghost');
}
/* Remove records from history now; the toast offers to put them back where they were. */
function removeRecords(ids, message) {
  const before = historyItems;
  historyItems = historyItems.filter(r => !ids.includes(r.id));
  if (historyItems.length === before.length) return;
  persistHistory(); renderHistory(); renderAssets(); renderHome();
  toast(message, { label: t('undo'), run: () => {
    const now = new Set(historyItems.map(r => r.id));
    historyItems = historyItems.filter(r => !before.includes(r)).concat(before.filter(r => ids.includes(r.id) || now.has(r.id)));
    persistHistory(); renderHistory(); renderAssets(); renderHome();
  } });
}
function unsaveAssets(ids, message) {
  historyItems.forEach(r => { if (ids.includes(r.id)) r.asset = false; });
  persistHistory(); renderAssets();
  toast(message, { label: t('undo'), run: () => {
    historyItems.forEach(r => { if (ids.includes(r.id)) r.asset = true; });
    persistHistory(); renderAssets();
  } });
}
function renderAssets() {
  const list = $('assetsList');
  if (!list) return;
  const chips = $('pfChips');
  if (chips) {
    chips.innerHTML = portfolios.map(p =>
      `<button class="pf-chip" data-pf="${p.id}" role="radio" aria-checked="${p.id === curPortfolio}" type="button">${esc(pfName(p))}</button>`
    ).join('') + `<button class="pf-chip" data-newpf type="button">+ ${esc(t('new_portfolio_short'))}</button>`;
  }
  const anyAssets = assetItems().length > 0;
  const hereAssets = assetItems().some(r => recPf(r) === curPortfolio);
  chips.hidden = !anyAssets && portfolios.length < 2;
  $('totalCard').hidden = $('assetsSearchWrap').hidden = $('selToggle').hidden = !hereAssets;
  $('assetsEmptyTitle').textContent = t(anyAssets ? 'assets_empty_pf_title' : 'assets_empty_title');
  $('assetsEmptyText').innerHTML = t(anyAssets ? 'assets_empty_pf' : 'assets_empty');
  const q = ($('assetsSearch') && $('assetsSearch').value || '').trim().toLowerCase();
  const items = assetItems().filter(r => recPf(r) === curPortfolio).filter(r => {
    if (!q) return true;
    const d = r.data;
    return [d.name, d.brand, d.category, normCat(d.category), r.notes].filter(Boolean).join(' ').toLowerCase().includes(q);
  });
  $('assetsEmpty').hidden = items.length > 0 || q.length > 0;
  const total = items.reduce((sum, r) => sum + (displayValueUsd(r) || 0), 0);
  $('assetsTotal').textContent = fmtMoney(total);
  $('assetsCount').textContent = `${items.length} ${items.length === 1 ? t('item_one') : t('item_many')} · ${t('assets_note')}`;
  list.innerHTML = items.map(it => `
    <li class="history-item${selIds.has(it.id) ? ' selected' : ''}">
      <button class="history-open" data-open="${it.id}" type="button">
        ${selMode ? `<span class="hist-sel">✓</span>` : ''}
        <img class="history-thumb" src="${it.thumb}" alt="">
        <span class="history-body">
          <strong>${esc(it.data.name)}</strong>
          <span>${esc(it.data.brand || normCat(it.data.category))}${it.data.brand || it.data.category ? ' · ' : ''}${fmtDate(it.ts)}</span>
        </span>
        <span class="history-value">${listValue(it)}${it.customValueUsd != null ? '<span class="asset-own">' + t('yours_badge') + '</span>' : ''}</span>
      </button>
      ${selMode ? '' : `
      <button class="history-del" data-unasset="${it.id}" type="button" aria-label="Remove ${esc(it.data.name)} from assets">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/><line x1="4" y1="4" x2="20" y2="20"/></svg>
      </button>`}
    </li>`).join('');
  if (q && items.length === 0) {
    list.innerHTML = `<li class="empty-state" style="display:flex"><p>${t('no_results')} “${esc(q)}”.</p></li>`;
  }
  $('selToggle').textContent = selMode ? t('cancel') : t('select');
  document.body.classList.toggle('sel-mode', selMode);
  updateBulkBar();
  renderPfChart();
}
function updateBulkBar() {
  const bar = $('bulkBar');
  if (!bar) return;
  bar.hidden = !(selMode && selIds.size && !$('assetsView').hidden);
  $('bulkCount').textContent = `${selIds.size} ${t('selected')}`;
}
function exitSelMode() { selMode = false; selIds.clear(); renderAssets(); }
function openPfPicker(action) {
  pendingBulk = action;
  const listEl = $('pfPickerList');
  listEl.innerHTML = portfolios.filter(p => p.id !== curPortfolio)
    .map(p => `<button type="button" data-pick="${p.id}">${esc(pfName(p))}</button>`).join('')
    || `<p class="muted" style="margin:0">${esc(t('no_other_portfolios'))}</p>`;
  $('pfPicker').hidden = false;
}
function applyBulk(targetPf) {
  const ids = [...selIds];
  if (pendingBulk === 'move') {
    historyItems.forEach(r => { if (ids.includes(r.id)) r.portfolioId = targetPf; });
    toast(`${ids.length} ${t('moved_toast')}`);
  } else if (pendingBulk === 'copy') {
    const copies = historyItems.filter(r => ids.includes(r.id)).map(r =>
      ({ ...JSON.parse(JSON.stringify(r)), id: newId(), portfolioId: targetPf }));
    historyItems.unshift(...copies);
    toast(`${ids.length} ${t('copied_toast')}`);
  }
  pendingBulk = null;
  $('pfPicker').hidden = true;
  persistHistory();
  exitSelMode();
}
/* portfolio-over-time chart from real daily snapshots */
function renderPfChart() {
  const card = $('pfChartCard');
  if (!card) return;
  const series = load(LS_EXTRA.series, []);
  card.hidden = !assetItems().some(r => recPf(r) === curPortfolio);
  if (card.hidden) return;
  if (!window.Chart) { loadScript('chart.umd.js').then(renderPfChart, () => {}); return; }
  let pts = series;
  if (pfRange > 0) {
    const cutoff = new Date(Date.now() - pfRange * 86400000).toISOString().slice(0, 10);
    pts = series.filter(p => p.d >= cutoff);
  }
  const drawable = series.length >= 2;
  $('pfNote').hidden = drawable;
  $('pfChartWrap').hidden = $('pfRanges').hidden = !drawable;
  if (!drawable) { $('pfGain').hidden = true; if (pfChart) { pfChart.destroy(); pfChart = null; } return; }
  document.querySelectorAll('#pfRanges button').forEach(b =>
    b.setAttribute('aria-checked', String(+b.dataset.range === pfRange)));
  const gain = $('pfGain');
  if (pts.length >= 2 && pts[0].v > 0) {
    const pct = Math.round(((pts[pts.length - 1].v - pts[0].v) / pts[0].v) * 100);
    gain.hidden = false;
    gain.className = `delta ${pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}`;
    gain.textContent = pct === 0 ? t('no_change') : `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}%`;
  } else gain.hidden = true;
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--ok').trim() || '#0a8754';
  const line = css.getPropertyValue('--line').trim();
  const muted = css.getPropertyValue('--muted').trim();
  const values = pts.map(p => settings.currency === 'INR' ? p.v * fx.rate : p.v);
  const labels = pts.map(p => new Date(p.d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
  if (pfChart) pfChart.destroy();
  pfChart = new Chart($('pfCanvas'), {
    type: 'line',
    data: { labels, datasets: [{ data: values, borderColor: accent, backgroundColor: hexToRgba(accent, 0.12), fill: true, tension: 0.3, pointRadius: pts.length > 40 ? 0 : 2.5, borderWidth: 2 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: ctx => fmtMoneyAxis(ctx.parsed.y, false) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted, font: { size: 12 }, maxTicksLimit: 6 } },
        y: { grid: { color: line }, border: { display: false }, ticks: { color: muted, font: { size: 12 }, maxTicksLimit: 4, callback: axisTick } },
      },
    },
  });
}
function persistHistory() {
  updateSeries();
  if (idb.ok) { idb.set('history', historyItems).catch(() => {}); return; }
  // fallback path when IndexedDB is unavailable
  try { localStorage.setItem(LS.history, JSON.stringify(historyItems)); }
  catch {
    while (historyItems.length > 1) {
      historyItems.pop();
      try { localStorage.setItem(LS.history, JSON.stringify(historyItems)); return; } catch {}
    }
  }
}
function savePortfolios() { save(LS_EXTRA.portfolios, portfolios); }
const pfName = p => p.name || t('default_portfolio');
const recPf = r => r.portfolioId || 'default';
function renderHistory() {
  const listEl = $('historyList');
  if (!listEl) return;
  // smart filters: category chips derived from the data + sort
  const catCount = {};
  historyItems.forEach(r => { const c = normCat(r.data.category); if (c) catCount[c] = (catCount[c] || 0) + 1; });
  const cats = CATEGORIES.filter(c => catCount[c]);
  if (histFilter.cat && !cats.includes(histFilter.cat)) histFilter.cat = '';
  const chipsEl = $('catChips');
  if (chipsEl) {
    chipsEl.hidden = cats.length < 2; // one category is not a filter
    chipsEl.innerHTML = `<button class="cat-chip" data-cat=""" role="radio" aria-checked="${!histFilter.cat}" type="button">${t('filter_all')}</button>`
      + cats.map(c => `<button class="cat-chip" data-cat="${esc(c)}" role="radio" aria-checked="${histFilter.cat === c}" type="button">${esc(c)}</button>`).join('');
  }
  const q = ($('historySearch').value || '').trim().toLowerCase();
  let items = historyItems.filter(it => {
    if (histFilter.cat && normCat(it.data.category) !== histFilter.cat) return false;
    if (!q) return true;
    const d = it.data;
    return [d.name, d.brand, d.category, normCat(d.category), d.description].filter(Boolean).join(' ').toLowerCase().includes(q);
  });
  if (histFilter.sort === 'valhi') items = [...items].sort((a, b) => (displayValueUsd(b) || 0) - (displayValueUsd(a) || 0));
  else if (histFilter.sort === 'vallo') items = [...items].sort((a, b) => (displayValueUsd(a) || 0) - (displayValueUsd(b) || 0));
  else if (histFilter.sort === 'name') items = [...items].sort((a, b) => a.data.name.localeCompare(b.data.name));
  $('historyEmpty').hidden = historyItems.length > 0;
  $('historySearchWrap').hidden = $('histSort').hidden = !historyItems.length;
  listEl.innerHTML = items.map(it => `
    <li class="history-item">
      <button class="history-open" data-open="${it.id}" type="button">
        <img class="history-thumb" src="${it.thumb}" alt="">
        <span class="history-body">
          <strong>${esc(it.data.name)}${it.asset ? '<span class="asset-flag" title="In My Assets"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></span>' : ''}</strong>
          <span>${esc(it.data.brand || normCat(it.data.category))}${it.data.brand || it.data.category ? ' · ' : ''}${fmtDate(it.ts)}</span>
        </span>
        <span class="history-value">${listValue(it)}</span>
      </button>
      <button class="history-del" data-del="${it.id}" type="button" aria-label="Delete ${esc(it.data.name)}">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
      </button>
    </li>`).join('');
  if (q && items.length === 0) {
    listEl.innerHTML = `<li class="empty-state" style="display:flex"><p>${t('no_results')} “${esc(q)}”.</p></li>`;
  }
}

/* ---------- result rendering ---------- */
function openResult(rec) {
  currentRecord = rec;
  renderResult(rec);
  $('resultView').hidden = false;
  gatherEvidence(rec);
  try { history.pushState({ pl: 'result' }, ''); } catch {}
  $('resultScroll').scrollTop = 0;
}
let afterClose = null; // where to go once the result has closed
function closeResult() {
  $('resultView').hidden = true;
  currentRecord = null;
  if (trendChart) { trendChart.destroy(); trendChart = null; }
  resetScan(); // the photo behind this result has been used
  renderHistory(); renderAssets(); renderHome();
  const next = afterClose; afterClose = null;
  if (next) next();
  else if (!$('scanView').hidden) enterScan();
}
/* Leave the result through history, so the browser's Back and the app's Back agree. */
function leaveResult(then) {
  afterClose = then || null;
  if (window.history.state && window.history.state.pl === 'result') window.history.back();
  else closeResult();
}
window.addEventListener('popstate', () => { const r = $('recordView'); if (r) r.done(); else if (!$('resultView').hidden) closeResult(); });

function trendSeries(d, range) {
  const yearly = (d.value_trend_10yr && d.value_trend_10yr.length ? d.value_trend_10yr : (d.value_trend_5yr || []))
    .filter(p => p && p.year != null);
  const monthly = (d.value_trend_12mo || []).filter(p => p && p.month);
  // the modelled trend is drawn so that it ends at the estimate
  const end = (monthly[monthly.length - 1] || yearly[yearly.length - 1] || {}).value_usd, k = d.ai && end ? d.est_value_usd / end : 1;
  if (range === '1y' && monthly.length) {
    return monthly.map(m => ({
      label: new Date(m.month + '-01').toLocaleDateString(undefined, { month: 'short' }),
      v: m.value_usd != null ? m.value_usd * k : null,
    }));
  }
  let ys = yearly.map(y => ({ label: String(y.year), v: y.value_usd != null ? y.value_usd * k : null }));
  if (range === '5y') {
    const minYear = new Date().getFullYear() - 4;
    ys = ys.filter(p => +p.label >= minYear);
  }
  return ys;
}
function trendDelta(d, range) {
  const pts = trendSeries(d, range || '5y').filter(p => p.v != null);
  if (pts.length < 2 || !pts[0].v) return null;
  return Math.round(((pts[pts.length - 1].v - pts[0].v) / pts[0].v) * 100);
}

/* A redraw for something that arrived in the background. It waits while the user is typing on the result. */
let redrawLater = false;
function refreshResult(rec) {
  if (currentRecord !== rec) return;
  const at = document.activeElement;
  if (/^(INPUT|TEXTAREA)$/.test(at && at.tagName) && $('resultScroll').contains(at)) { redrawLater = true; return; }
  renderResult(rec, { keepScroll: true });
}
function renderResult(rec, { keepScroll = false } = {}) {
  redrawLater = false;
  const d = rec.data, redo = redoing.get(rec);
  const said = keepScroll && $('feedbackInput') ? $('feedbackInput').value : ''; // a correction not sent yet
  const scroll = keepScroll ? $('resultScroll').scrollTop : 0;
  const range = rec.chartRange || '5y';
  const delta = trendDelta(d, range);
  const deltaSfx = range === '1y' ? t('sfx_1y') : range === 'all' ? t('sfx_10y') : t('delta_sfx');
  const conf = confPct(d.confidence, rec.verified);
  const monthlyLen = (d.value_trend_12mo || []).length;
  const yearlyAll = trendSeries(d, 'all').filter(p => p.v != null).length;
  const hasTrend = trendSeries(d, range).some(p => p.v != null) || trendSeries(d, '5y').some(p => p.v != null);
  const origin = [d.manufacturer, d.origin_country].filter(Boolean).join(' · ');

  // the AI's condition prices move with the estimate
  const cvK = d.ai && d.ai.est ? d.est_value_usd / d.ai.est : 1;
  const cv = d.condition_values && Object.fromEntries(Object.entries(d.condition_values).map(([k, v]) => [k, v != null ? v * cvK : v]));
  const hasCond = !!(cv && (cv.mint_usd != null || cv.good_usd != null || cv.fair_usd != null));
  const condSel = hasCond && rec.conditionSel && cv[rec.conditionSel + '_usd'] != null ? rec.conditionSel : null;
  const CONDS = [['mint', t('cond_mint')], ['good', t('cond_good')], ['fair', t('cond_fair')]];
  let headVal = d.est_value_usd, headLabel = t('market_value');
  if (condSel) { headVal = cv[condSel + '_usd']; headLabel = `${t('value_label')}: ${CONDS.find(c => c[0] === condSel)[1]}`; }
  if (rec.customValueUsd != null) { headVal = rec.customValueUsd; headLabel = t('your_valuation'); }
  const statTiles = [
    d.msrp_usd != null ? [t('launch_price'), fmtShort(d.msrp_usd)] : null,
    d.release_year ? [t('released'), String(d.release_year)] : null,
    d.demand ? [t('demand'), esc(d.demand)] : null,
    d.rarity ? [t('rarity'), esc(d.rarity)] : null,
  ].filter(Boolean);

  $('resultTitle').textContent = d.name;
  // A trend that does not move is said in words, not drawn as a chart.
  const trendVals = trendSeries(d, range).map(p => p.v).filter(v => v != null);
  const showTrend = hasTrend && d.est_value_usd != null;
  const flatTrend = trendVals.length < 2 || Math.max(...trendVals) - Math.min(...trendVals) <= Math.max(...trendVals) * 0.005;
  const deltaBadge = delta == null ? '' : delta === 0
    ? `<span class="delta flat">${t('no_change')} ${deltaSfx}</span>`
    : `<span class="delta ${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}% ${deltaSfx}</span>`;
  const simPrice = sp => {
    if (sp.est_price_usd == null) return '';
    const base = d.est_value_usd; // an identical figure on every card reads as copied, so say what it means
    if (base && Math.abs(sp.est_price_usd - base) <= base * 0.01) return t('about_same');
    return '≈ ' + fmtShort(sp.est_price_usd);
  };
  // items already known to have no photo are left out; the rest wait on a neutral tile
  const simShown = (d.similar_products || []).map((sp, i) => [sp, i]).filter(([sp]) => simImages.get(simKey(sp)) !== null);
  const sentence = str => String(str).charAt(0).toUpperCase() + String(str).slice(1);

  $('resultScroll').innerHTML = `
    ${rec.sample ? `<div class="sample-note r-full"><p>${esc(t('sample_note').replace('{date}', fmtDate(rec.ts)).replace('{note}', rec.note ? t('sample_told').replace('{n}', rec.note) : ''))}</p>
      <div class="cat-chips" role="radiogroup" aria-label="${esc(t('sample_card'))}">${window.VALUATER_SAMPLES.map(x => `<button class="cat-chip" type="button" data-sample="${x.id}" role="radio" aria-checked="${x.id === rec.sample}">${t('sample_' + x.id)}</button>`).join('')}</div></div>` : ''}
    ${rec.shared ? `<p class="sample-note r-full">${esc(t('shared_note').replace('{date}', fmtDate(rec.ts)))}</p>` : ''}
    <div class="r-col">
    <div class="card value-card${redo ? ' is-busy' : ''}">
      <div class="answer">
        ${rec.thumb ? `<img class="answer-thumb" src="${rec.thumb}" alt="Scanned photo">` : `<span class="answer-thumb no-photo" aria-hidden="true">${esc((d.name || '?')[0])}</span>`}
        <div class="answer-body">
          <div class="val-label"><span>${redo ? t('reanalysing') : headVal != null ? headLabel : t('no_estimate')}</span></div>
          ${headVal != null ? `<div class="money">${rec.customValueUsd != null || (d.ai && d.ai.from) ? fmtMoney(headVal) : fmtEst(headVal)}</div>` : ''}
          ${rec.customValueUsd != null && d.est_value_usd != null
            ? `<div class="value-range">${t(d.ai ? 'ev_estimate' : 'ai_estimate')} ${fmtEst(d.est_value_usd)}</div>` : ''}
          ${rec.customValueUsd == null && !condSel && d.value_low_usd != null && d.value_high_usd != null
            ? `<div class="value-range">${t('typical_range')} ${fmtEstShort(d.value_low_usd)} – ${fmtEstShort(d.value_high_usd)}</div>` : ''}
          ${rec.customValueUsd == null && priceBasis(rec) ? `<div class="value-basis">${priceBasis(rec)}</div>` : ''}
        </div>
      </div>
      ${evKind(d) === 'artwork' && !rec.readOnly ? `
      <div class="cond-row">
        <span class="cond-label" id="formLabel">${t('form_label')}</span>
        <div class="segmented" id="formSeg" role="radiogroup" aria-labelledby="formLabel">
          ${FORMS.map(([form, label]) => `<button type="button" data-form="${form}" role="radio" aria-checked="${((redo && redo.form) || d.art_form) === form}"${redo ? ' disabled' : ''}>${t(label)}</button>`).join('')}
        </div>
      </div>` : ''}
      ${hasCond ? `
      <div class="cond-row">
        <span class="cond-label">${t('by_condition')}</span>
        <div class="segmented" id="condSeg" role="radiogroup" aria-label="Condition">
          <button type="button" data-cond="" role="radio" aria-checked="${!condSel}">${t('as_shown')}</button>
          ${CONDS.filter(c => cv[c[0] + '_usd'] != null).map(c =>
            `<button type="button" data-cond="${c[0]}" role="radio" aria-checked="${condSel === c[0]}">${c[1]}</button>`).join('')}
        </div>
      </div>` : ''}
      ${rec.asset ? `
      <div class="own-value">
        <label>${t('your_valuation')}
          <input id="ownValueInput" inputmode="decimal" autocomplete="off"
            placeholder="${settings.currency === 'INR' ? '₹' : '$'} amount"
            value="${rec.customValueUsd != null ? Math.round(settings.currency === 'INR' ? rec.customValueUsd * fx.rate : rec.customValueUsd) : ''}">
        </label>
        <small>${t('own_value_hint').replace('{cur}', settings.currency)}</small>
      </div>` : ''}
    </div>

    ${evidenceHtml(rec)}

    <div class="card identity">
      <h2>${esc(d.name)}</h2>
      <p class="hero-brand">${esc(d.brand || '')}${d.brand && origin ? ' · ' : ''}${esc(origin)}</p>
      <div class="chip-row">
        ${rec.verified && rec.verified.source ? `<span class="chip chip-verified">${t('verified_chip')}</span>` : ''}
        ${d.category ? `<span class="chip chip-accent">${esc(normCat(d.category))}</span>` : ''}
        ${d.variant ? `<span class="chip">${esc(d.variant)}</span>` : ''}
        ${d.origin_country ? `<span class="chip">${t('from')} ${esc(d.origin_country)}</span>` : ''}
      </div>
      <div class="confidence">
        <div class="bar"><i style="width:${conf}%"></i></div>
        <small>${conf}${t('match_conf')}${rec.verified && rec.verified.source ? ` · ${t('identity_via')} ${esc(rec.verified.source)}` : ''}</small>
      </div>
    </div>

    ${statTiles.length ? `
    <div class="stat-grid">
      ${statTiles.map(t => `<div class="stat-tile"><span>${t[0]}</span><strong>${t[1]}</strong></div>`).join('')}
    </div>` : ''}

    ${showTrend || enriching.has(rec) ? `
    <div class="card">
      <div class="trend-head"><h3>${t('trend_title')}</h3>${showTrend ? deltaBadge : ''}</div>
      <p class="trend-note">${t('trend_note')}</p>
      ${enriching.has(rec) ? `<p class="muted p-hint" style="margin:12px 0 0">${t('loading_extras')}</p>` : ''}
      ${showTrend ? `
      ${flatTrend ? `<p class="trend-flat">${t('trend_flat')}</p>`
        : `<div class="chart-wrap"><canvas id="trendCanvas" aria-label="Modelled price trend chart" role="img"></canvas></div>`}
      ${(monthlyLen || yearlyAll > 5) ? `
      <div class="trend-ranges">
        <div class="segmented" id="trendRanges" role="radiogroup" aria-label="Chart range">
          ${monthlyLen ? `<button type="button" data-tr="1y" role="radio" aria-checked="${range === '1y'}">1Y</button>` : ''}
          <button type="button" data-tr="5y" role="radio" aria-checked="${range === '5y'}">5Y</button>
          ${yearlyAll > 5 ? `<button type="button" data-tr="all" role="radio" aria-checked="${range === 'all'}">10Y</button>` : ''}
        </div>
      </div>` : ''}` : ''}
    </div>` : ''}
    </div>

    <div class="r-col">
    <div class="card">
      <h3>${t('about_product')}</h3>
      <p class="desc-text">${esc(d.description)}</p>
      ${(d.alternates && d.alternates.length) ? `
        <div style="margin-top:12px">
          <h3 style="margin-bottom:8px">${t('could_also_be')}</h3>
          <div class="chip-row">${d.alternates.map(a => rec.readOnly ? `<span class="chip">${esc(a.name)}</span>` : `<button class="chip chip-btn${redo && redo.alt === a.name ? ' is-busy' : ''}" type="button" data-alt="${esc(a.name)}"${redo ? ' disabled' : ''}>${esc(a.name)}</button>`).join('')}</div>
          ${rec.readOnly ? '' : `<p class="alt-hint">${t('alt_hint')}</p>`}
        </div>` : ''}
    </div>

    ${(() => {
      const rows = [];
      if (d.model_number) rows.push({ label: t('model_number'), value: d.model_number });
      if (rec.verified && rec.verified.code) rows.push({ label: t('barcode'), value: rec.verified.code + (rec.verified.source ? ' · ' + rec.verified.source : '') });
      if (d.condition_estimate) rows.push({ label: t('condition_photo'), value: d.condition_estimate });
      rows.push(...(d.specs || []));
      return rows.length ? `
    <div class="card">
      <h3>${t('details')}</h3>
      <div class="kv">
        ${rows.map(s => `<div class="k">${esc(s.label)}</div><div class="v">${esc(s.value)}</div>`).join('')}
      </div>
    </div>` : '';
    })()}

    ${rec.readOnly ? '' : `
    <div class="card">
      <h3>${t('photos_corrections')}</h3>
      <div class="photo-strip" id="photoStrip">
        <span class="p-item"><img src="${rec.img || rec.thumb}" alt="Product photo 1"></span>
        ${(rec.photos || []).map((p, i) => `
          <span class="p-item"><img src="${p}" alt="Product photo ${i + 2}"><button data-rmphoto="${i}" type="button" aria-label="Remove photo ${i + 2}">✕</button></span>`).join('')}
        ${(rec.photos || []).length < 4 ? `<button id="photoAddBtn" class="p-add" type="button" aria-label="Add more photos">+</button>` : ''}
      </div>
      <p class="muted p-hint">${t('photos_hint')}</p>
      <label class="field"><span>${t('feedback_label')}</span>
        <input id="feedbackInput" type="text" autocomplete="off" placeholder="${esc(t('feedback_ph'))}" value="${esc(said)}">
      </label>
      <button id="reanalyzeBtn" class="btn btn-ghost btn-sm" type="button"${redo ? ' disabled' : ''}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v4h4"/><path d="M21 16v-4h-4"/><path d="M3.5 12a8.5 8.5 0 0 1 14.9-4.5L21 10"/><path d="M20.5 12a8.5 8.5 0 0 1-14.9 4.5L3 14"/></svg>
        ${t(redo ? 'reanalysing' : 'reanalyse')}
      </button>
      ${rec.reanalyzedAt ? `<p class="muted p-hint" style="margin:9px 0 0">${t('last_reanalysed')} ${fmtDate(rec.reanalyzedAt)}</p>` : ''}
    </div>

    <div class="card">
      <h3>${t('notes_fields')}</h3>
      <label class="field"><span>${t('notes')}</span>
        <textarea id="notesInput" class="notes-input" placeholder="${esc(t('notes_ph'))}">${esc(rec.notes || '')}</textarea>
      </label>
      <div class="kv" id="customFields">
        ${(rec.fields || []).map((f, i) => `
          <div class="k"><input data-fk="${i}" value="${esc(f.label)}" placeholder="Field" aria-label="Custom field name"></div>
          <div class="v"><input data-fv="${i}" value="${esc(f.value)}" placeholder="Value" aria-label="Custom field value"></div>`).join('')}
      </div>
      <button id="addFieldBtn" class="add-field-btn" type="button">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        ${t('add_field')}
      </button>
    </div>
    ${rec.asset ? insuranceCard(rec) : ''}`}

    </div>

    ${simShown.length ? `
    <div class="r-full sim-block">
      <div class="carousel-head"><h3>${t('similar')}</h3><span>${t('ai_estimates')}</span></div>
      <div class="carousel" id="simCarousel">
        ${simShown.map(([sp, i]) => `
          <article class="sim-card" data-sim="${i}" data-name="${esc(sp.name)}">
            <div class="sim-img"${simImages.get(simKey(sp)) ? ` style="background-image:url(&quot;${esc(simImages.get(simKey(sp)))}&quot;)"` : ''}></div>
            <div class="sim-body">
              <strong>${esc(sp.name)}</strong>
              <span class="sim-brand">${esc(sp.brand || '')}</span>
              <span class="sim-price">${simPrice(sp)}</span>
              ${sp.relation ? `<span class="sim-rel">${esc(sentence(sp.relation))}</span>` : ''}
            </div>
          </article>`).join('')}
      </div>
    </div>` : ''}

    <p class="about-note r-full">${t('identified_on')} ${fmtDate(rec.ts)} · ${t('footer_note')}</p>
  `;

  if (showTrend && !flatTrend) renderTrendChart(d, range);
  else if (trendChart) { trendChart.destroy(); trendChart = null; }
  const trEl = $('trendRanges');
  if (trEl) trEl.addEventListener('click', e => {
    const b = e.target.closest('[data-tr]');
    if (b) { rec.chartRange = b.dataset.tr; renderResult(rec, { keepScroll: true }); }
  });
  loadSimilarImages(d.similar_products || []);
  updateAssetBtn();

  // original, edition or reproduction: the AI guesses it from the photo, the person holding the work knows
  const formSeg = $('formSeg');
  if (formSeg) formSeg.addEventListener('click', e => {
    const b = e.target.closest('[data-form]'), f = b && FORMS.find(x => x[0] === b.dataset.form);
    if (f && f[0] !== d.art_form) reanalyze(rec, f[2], { form: f[0] });
  });

  // condition selector
  const condSeg = $('condSeg');
  if (condSeg) condSeg.addEventListener('click', e => {
    const b = e.target.closest('[data-cond]');
    if (!b) return;
    rec.conditionSel = b.dataset.cond || null;
    persistHistory();
    renderResult(rec, { keepScroll: true });
  });

  // photos + re-analyse
  if (!rec.readOnly) bindOwnerCards(rec);
  if (keepScroll) $('resultScroll').scrollTop = scroll;
}
/* The cards only an owner sees: photos and corrections, notes, insurance. */
function bindOwnerCards(rec) {
  $('photoStrip').addEventListener('click', e => {
    const rm = e.target.closest('[data-rmphoto]');
    if (rm) {
      rec.photos.splice(+rm.dataset.rmphoto, 1);
      persistHistory();
      renderResult(rec, { keepScroll: true });
      return;
    }
    if (e.target.closest('#photoAddBtn')) $('photoAddInput').click();
  });
  $('reanalyzeBtn').addEventListener('click', () => reanalyze(rec, $('feedbackInput').value.trim()));
  $('resultScroll').querySelectorAll('[data-alt]').forEach(b => b.addEventListener('click', () =>
    reanalyze(rec, `This item is "${b.dataset.alt}", not "${rec.data.name}". Identify and value it as "${b.dataset.alt}".`, { alt: b.dataset.alt })));

  const ownInput = $('ownValueInput');
  if (ownInput) ownInput.addEventListener('change', () => {
    const raw = ownInput.value.replace(/[^\d.]/g, '');
    const v = raw === '' ? null : parseFloat(raw);
    if (v == null || isNaN(v) || v < 0) rec.customValueUsd = null;
    else rec.customValueUsd = settings.currency === 'INR' ? v / fx.rate : v;
    persistHistory();
    renderResult(rec, { keepScroll: true });
  });

  // notes + custom fields persistence
  const notesEl = $('notesInput');
  notesEl.addEventListener('input', debounce(() => { rec.notes = notesEl.value; persistHistory(); }, 400));
  $('addFieldBtn').addEventListener('click', () => {
    rec.fields = rec.fields || [];
    rec.fields.push({ label: '', value: '' });
    persistHistory();
    renderResult(rec, { keepScroll: true });
    const inputs = $('customFields').querySelectorAll('input[data-fk]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  $('customFields').addEventListener('input', debounce(e => {
    const t = e.target;
    if (t.dataset.fk != null) rec.fields[+t.dataset.fk].label = t.value;
    if (t.dataset.fv != null) rec.fields[+t.dataset.fv].value = t.value;
    persistHistory();
  }, 400));

  if (rec.asset) bindInsuranceCard(rec);
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* trend chart */
function renderTrendChart(d, range) {
  const canvas = $('trendCanvas');
  if (!canvas) return;
  if (!window.Chart) { // the chart library loads on first use
    loadScript('chart.umd.js').then(() => { if ($('trendCanvas') === canvas) renderTrendChart(d, range); }, () => {});
    return;
  }
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim();
  const line = css.getPropertyValue('--line').trim();
  const muted = css.getPropertyValue('--muted').trim();
  const pts = trendSeries(d, range || '5y');
  const values = pts.map(p => p.v == null ? null : (settings.currency === 'INR' ? p.v * fx.rate : p.v));
  if (trendChart) trendChart.destroy();
  trendChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: pts.map(p => p.label),
      datasets: [{
        data: values,
        borderColor: accent,
        backgroundColor: hexToRgba(accent, 0.12),
        fill: true, tension: 0.35, spanGaps: true,
        pointRadius: pts.length > 8 ? 2 : 3.5, pointBackgroundColor: accent, borderWidth: 2.5,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          callbacks: { label: ctx => fmtMoneyAxis(ctx.parsed.y, false) },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted, font: { size: 12 } } },
        y: { grid: { color: line }, border: { display: false },
             ticks: { color: muted, font: { size: 12 }, maxTicksLimit: 5, callback: axisTick } },
      },
    },
  });
}
/* Axis label for one tick. Short form (₹1.4K) only while neighbouring ticks stay distinct;
   a label equal to the one below it is left blank instead of repeated. */
function axisTick(v, i, ticks) {
  const step = ticks.length > 1 ? Math.abs(ticks[1].value - ticks[0].value) : 0;
  const label = fmtMoneyAxis(v, true, step);
  return i > 0 && fmtMoneyAxis(ticks[i - 1].value, true, step) === label ? '' : label;
}
function fmtMoneyAxis(v, compactAlways, step = 0) {
  if (v == null) return '';
  const inINR = settings.currency === 'INR';
  const fine = step > 0 && step < 100; // ticks closer than 100 apart need the full number
  if (inINR) {
    const a = Math.abs(v);
    const r = (n, d) => (Math.round(n * 10 ** d) / 10 ** d).toString();
    if (a >= 1e7) return '₹' + r(v / 1e7, 2) + ' Cr';
    if (a >= 1e5) return '₹' + r(v / 1e5, 2) + ' L';
    if (compactAlways && a >= 1e3 && !fine) return '₹' + r(v / 1e3, 1) + 'K';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v);
  }
  const compact = (compactAlways && !fine && Math.abs(v) >= 1000) || v >= 100000;
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 0,
  }).format(v);
}
function hexToRgba(hex, a) {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
  const n = parseInt(full, 16);
  if (isNaN(n)) return `rgba(11,107,203,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* Similar items show a real photo or are not shown at all.
   Sources, in order: the Wikipedia article, Wikimedia Commons files, then Openverse (open-licence
   photos, mostly Flickr). Each is asked for the model's suggested title, the item's name, and the
   name without its variant suffix (A158WA -> A158W). Answers are kept for the session. */
const simImages = new Map(); // item name -> image URL, or null when none exists
const simKey = sp => String(sp.name || '').toLowerCase();
const wikiPages = j => Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
const PHOTO_SOURCES = [
  { url: q => 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=480&gsrsearch=' + encodeURIComponent(q),
    hits: j => wikiPages(j).map(p => [p.title, p.thumbnail && p.thumbnail.source]) },
  { url: q => 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=3&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&gsrsearch=' + encodeURIComponent(q + ' filetype:bitmap'),
    hits: j => wikiPages(j).map(p => [p.title, p.imageinfo && p.imageinfo[0] && /^image\/(jpeg|png|webp)$/.test(p.imageinfo[0].mime || '') && p.imageinfo[0].thumburl]) },
  { url: q => 'https://api.openverse.org/v1/images/?page_size=3&q=' + encodeURIComponent(q),
    hits: j => (j.results || []).map(p => [p.title, p.thumbnail || p.url]) },
];
/* A real photo of the wrong thing is worse than no photo, so a hit must be about this item:
   - a name with a model number (F-91W, AE-1200W) needs that number in the page title;
   - any other name needs two matching words there, at least one from the name itself
     (one, for a one-word name), so a general article such as "Vitreous enamel" does not stand in for a mug;
   - drawn logos (SVG) do not count as photos. */
const words = str => String(str || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !['the', 'and', 'for', 'with', 'from', 'file', 'jpg', 'jpeg', 'png'].includes(w));
const compact = str => String(str || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const nameStem = name => String(name || '').replace(/([A-Za-z]*-?\d+[A-Za-z]?)[A-Za-z-]*$/, '$1'); // A158WA -> A158W
function isPhotoOf(src, title, sp) {
  if (/\.svg/i.test(src)) return false;
  const models = words(nameStem(sp.name).replace(/-/g, '')).filter(w => /\p{L}/u.test(w) && /\d/.test(w));
  if (models.length) return models.every(m => compact(title).includes(m));
  const like = (a, b) => a.startsWith(b) || b.startsWith(a);
  const name = words(sp.name), all = name.concat(words(sp.wiki_image_query));
  const matched = [...new Set(words(title))].filter(g => all.some(w => like(g, w)));
  return matched.length >= Math.min(2, new Set(name).size) && matched.some(g => name.some(w => like(g, w)));
}
const imageLoads = url => new Promise(resolve => {
  const im = new Image();
  im.onload = () => resolve(im.naturalWidth > 1);
  im.onerror = () => resolve(false);
  im.src = url;
});
async function findSimImage(sp) {
  const queries = [...new Set([sp.wiki_image_query, sp.name, nameStem(sp.name)].filter(Boolean))];
  for (const source of PHOTO_SOURCES) {
    for (const q of queries) {
      try {
        const hits = source.hits(await (await fetch(source.url(q))).json());
        for (const [title, src] of hits) {
          if (src && isPhotoOf(src, title, sp) && await imageLoads(src)) return src;
        }
      } catch { /* this source is unreachable: try the next */ }
    }
  }
  return null;
}
async function loadSimilarImages(items) {
  await Promise.allSettled(items.map(async (sp, i) => {
    const key = simKey(sp);
    if (!simImages.has(key)) simImages.set(key, await findSimImage(sp));
    const card = document.querySelector(`.sim-card[data-sim="${i}"]`);
    if (!card || simKey({ name: card.dataset.name }) !== key) return; // another result is on screen now
    const src = simImages.get(key);
    if (src) card.querySelector('.sim-img').style.backgroundImage = `url("${src}")`;
    else card.remove();
  }));
  // one photo, one item: a second tile with the same picture says nothing new
  const used = new Set();
  document.querySelectorAll('#simCarousel .sim-card').forEach(card => {
    const src = card.querySelector('.sim-img').style.backgroundImage;
    if (used.has(src)) card.remove(); else used.add(src);
  });
  const row = $('simCarousel');
  if (row && !row.querySelector('.sim-card')) row.closest('.sim-block').remove(); // nothing with a photo: no section
}

/* ---------- re-analysis & extra photos ---------- */
function fileToScaled(file, max, q) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('not an image'));
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => { const d = scaleToDataUrl(im, im.naturalWidth, im.naturalHeight, max, q); URL.revokeObjectURL(url); resolve(d); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    im.src = url;
  });
}
async function addRecordPhotos(rec, files) {
  rec.photos = rec.photos || [];
  const room = 4 - rec.photos.length;
  const batch = Array.from(files).slice(0, room);
  if (!batch.length) { toast('Photo limit reached (4 extra)'); return; }
  let added = 0;
  for (const f of batch) {
    try { rec.photos.push(await fileToScaled(f, 640, 0.78)); added++; }
    catch { /* skip unreadable file */ }
  }
  if (!added) { toast('Could not read those images'); return; }
  persistHistory();
  renderResult(rec, { keepScroll: true });
  toast(added === 1 ? t('toast_photo_added') : `${added} ${t('toast_photos_added')}`);
}
/* What an artwork can be, its label, and what the AI is told when the user picks it. */
const FORMS = [
  ['original', 'form_original', 'This is an original work made by the artist. It is not a print, a poster or a copy. Identify and value it as the original.'],
  ['limited_edition_print', 'form_edition', 'This is a limited edition by the artist, signed or numbered. It is not a poster or a later copy. Identify and value it as that edition.'],
  ['reproduction', 'form_copy', 'This is a reproduction: a poster, a copy or a later print. It is not an original or a limited edition. Identify and value it as a reproduction.'],
];
/* Reads the photos again with what the user said. picked: { form } or { alt } when that was one tap, which can be undone. */
async function reanalyze(rec, feedback, picked = {}) {
  if (redoing.has(rec) || aiGate()) return; // one at a time
  redoing.set(rec, picked);
  renderResult(rec, { keepScroll: true });
  try {
    const prev = rec.data;
    const prompt = ANALYZE_PROMPT + `

This is a RE-ANALYSIS requested by the user. Previous identification: "${prev.name}"${prev.brand ? ' by ' + prev.brand : ''}${prev.est_value_usd != null ? ', estimated at ' + Math.round(prev.est_value_usd) + ' USD' : ''}.
${feedback ? `User feedback — authoritative, trust it over the previous result: "${feedback}".` : 'The user added more photos of the same item; use every photo.'}
All photos show the same single item from different angles. Correct and refine the identification, specs, description and valuation accordingly.`;
    const imgs = [rec.img || rec.thumb, ...(rec.photos || [])].slice(0, 5);
    const parts = [
      { type: 'text', text: prompt },
      ...imgs.map(u => ({ type: 'image', mime_type: 'image/jpeg', data: u.split(',')[1] })),
    ];
    let data;
    try { data = extractJson(await aiText(effApiKey(), parts, CORE_SCHEMA)); }
    catch (e) {
      if (e.message === 'empty' || e.message === 'no json' || e instanceof SyntaxError)
        throw new Error('Could not read the re-analysis result. Please retry.');
      throw e;
    }
    if (!data.identified) throw new Error('Could not identify from these photos. Try clearer shots or more detail in the feedback.');
    if (picked.form) Object.assign(data, { kind: 'artwork', art_form: picked.form, artist: data.artist || prev.artist }); // the user's word, whatever the AI answered
    const before = { data: rec.data, enriched: rec.enriched, evidence: rec.evidence, customValueUsd: rec.customValueUsd };
    dropLookups(rec);
    rec.data = data;
    rec.reanalyzedAt = Date.now();
    rec.enriched = false;
    rec.evidence = null; // the item may now be something else
    await Promise.race([priceRecord(rec, true), wait(2500)]);
    redoing.delete(rec);
    const show = () => { persistHistory(); renderHistory(); if (currentRecord === rec) { renderResult(rec); $('resultScroll').scrollTop = 0; } enrichRecord(rec); gatherEvidence(rec); };
    show();
    // picking another identity is one tap, so it can be taken back
    if (picked.form || picked.alt) toast(`${t('alt_changed')} ${data.name}`, { label: t('undo'), run: () => { dropLookups(rec); Object.assign(rec, before); show(); } });
    else toast(t('toast_updated'));
  } catch (e) {
    redoing.delete(rec);
    toast(e.message || 'Re-analysis failed');
    if (currentRecord === rec) renderResult(rec, { keepScroll: true });
  }
}

/* ---------- chat ---------- */
const CHAT_SYSTEM = () => `You are Valuater's assistant: an item identification and valuation expert, like Google Lens in chat form. Help users identify products from descriptions, estimate current market and resale values, explain price trends over recent years, and compare similar products. Give amounts in USD and INR when helpful (1 USD is about ₹${fx.rate.toFixed(1)}). Be concise and friendly: short paragraphs, no markdown syntax, no headers. If a photo would improve identification, ask for one; the user can attach photos in this chat.` + langDirective();

function persistChat() { chatMsgs = chatMsgs.slice(-60); save(LS.chat, chatMsgs); }
function scrollChatToEnd() { window.scrollTo(0, document.body.scrollHeight); }
function chatMsgHtml(m) {
  if (m.role === 'user') {
    return `<div class="msg user">${m.img ? `<img class="msg-photo" src="${m.img}" alt="Attached photo">` : ''}${esc(m.text)}</div>`;
  }
  let card = '';
  if (m.cardId) {
    const rec = historyItems.find(r => r.id === m.cardId);
    if (rec) card = `
      <button class="msg-card" data-card="${rec.id}" type="button">
        <img src="${rec.thumb}" alt="">
        <span class="mc-body"><strong>${esc(rec.data.name)}</strong><span>${esc(rec.data.brand || rec.data.category || '')}</span></span>
        <span class="mc-val">${listValue(rec)}</span>
      </button>`;
  }
  return `<div class="msg bot">${esc(m.text)}${card}</div>`;
}
function renderChat() {
  const box = $('chatMessages');
  if (!box) return;
  box.innerHTML =
    `<div class="msg bot">${t('chat_welcome')}</div>`
    + chatMsgs.map(chatMsgHtml).join('')
    + (chatBusy ? `<div class="msg bot"><span class="typing"><i></i><i></i><i></i></span></div>` : '');
  $('newChatBtn').hidden = !chatMsgs.length || chatBusy;
}
function updateSendBtn() { $('chatSendBtn').disabled = chatBusy; }
function clearChatAttachment() {
  chatAttachFull = chatAttachMid = chatAttachThumb = null;
  $('attachPreview').hidden = true;
  $('chatFileInput').value = '';
}
function handleChatFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => {
    chatAttachFull = scaleToDataUrl(im, im.naturalWidth, im.naturalHeight, 768, 0.8);
    chatAttachMid = scaleToDataUrl(im, im.naturalWidth, im.naturalHeight, 640, 0.78);
    chatAttachThumb = scaleToDataUrl(im, im.naturalWidth, im.naturalHeight, 256, 0.75);
    URL.revokeObjectURL(url);
    $('attachThumb').src = chatAttachThumb;
    $('attachPreview').hidden = false;
    $('chatInput').focus();
  };
  im.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that image'); };
  im.src = url;
}
async function sendChat() {
  if (chatBusy) return;
  const text = $('chatInput').value.trim();
  if (!text && !chatAttachFull) return;
  if (aiGate()) return;
  const attFull = chatAttachFull, attMid = chatAttachMid, attThumb = chatAttachThumb;
  chatMsgs.push({ role: 'user', text: text || 'What is this product?', img: attThumb });
  $('chatInput').value = '';
  clearChatAttachment();
  chatBusy = true;
  persistChat(); renderChat(); scrollChatToEnd(); updateSendBtn();
  try {
    if (attFull) {
      const data = await recognize(effApiKey(), ANALYZE_PROMPT, attFull.split(',')[1], text);
      if (!data.identified) throw new Error('I could not identify anything in that photo. Try a clearer, closer shot.');
      const rec = { id: newId(), ts: Date.now(), thumb: attThumb, img: attMid, photos: [], data, notes: '', fields: [], asset: false, customValueUsd: null, fromChat: true };
      await Promise.race([priceRecord(rec, true), wait(2500)]);
      addToHistory(rec);
      enrichRecord(rec);
      const val = rec.data.est_value_usd != null
        ? `Estimated market value: ${fmtEst(rec.data.est_value_usd)}.`
        : 'I could not put a reliable market value on it.';
      chatMsgs.push({
        role: 'assistant',
        text: `${data.name}${data.brand ? ' by ' + data.brand : ''} — ${confPct(data.confidence)}% match. ${val} Tap the card for the full breakdown; it is saved to your history.`,
        cardId: rec.id,
      });
    } else {
      const transcript = chatMsgs.slice(-9).map(m => (m.role === 'user' ? 'User: ' : 'Valuater: ') + m.text).join('\n');
      const reply = await aiText(effApiKey(), [{ type: 'text', text: CHAT_SYSTEM() + '\n\nConversation so far:\n' + transcript + '\nValuater:' }], null);
      chatMsgs.push({ role: 'assistant', text: (reply || '').trim() || 'Sorry, I could not come up with a reply. Please try again.' });
    }
  } catch (e) {
    chatMsgs.push({ role: 'assistant', text: e.message || 'Something went wrong. Please try again.' });
  } finally {
    chatBusy = false;
    persistChat(); renderChat(); scrollChatToEnd(); updateSendBtn();
  }
}

/* ---------- settings bindings ---------- */
function updateRecordsRow() { $('recordsCount').textContent = priceRecords.length ? String(priceRecords.length) : ''; $('removeRecordsBtn').hidden = !priceRecords.length; }
function persistSettings() { save(LS.settings, settings); }

function bindEvents() {
  // tabs
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => showView(t.dataset.view)));
  $('avatarBtn').addEventListener('click', () => showView('settingsView'));

  // currency
  document.querySelectorAll('[data-set-currency]').forEach(b =>
    b.addEventListener('click', () => { settings.currency = b.dataset.setCurrency; persistSettings(); applyCurrency(); }));

  // theme
  document.querySelectorAll('[data-set-theme]').forEach(b =>
    b.addEventListener('click', () => { settings.theme = b.dataset.setTheme; persistSettings(); applyTheme(); }));

  // camera
  $('startCamBtn').addEventListener('click', startCamera);
  $('retryCamBtn').addEventListener('click', () => { $('vpError').hidden = true; $('vpIdle').hidden = false; startCamera(); });
  $('shutterBtn').addEventListener('click', capturePhoto);
  $('flipBtn').addEventListener('click', flipCamera);
  $('retakeBtn').addEventListener('click', retake);
  $('identifyBtn').addEventListener('click', analyze); // only shown after a failed scan, as Try again
  const pickFile = () => $('fileInput').click();
  $('uploadBtn').addEventListener('click', pickFile);
  $('uploadBtn2').addEventListener('click', pickFile);
  $('galleryBtn').addEventListener('click', pickFile);
  $('fileInput').addEventListener('change', e => { handleFile(e.target.files[0]); e.target.value = ''; });
  // later than the 400 ms after which notes are saved
  $('resultScroll').addEventListener('focusout', () => setTimeout(() => { if (redrawLater && currentRecord) refreshResult(currentRecord); }, 500));

  // guest mode
  $('skipBtn1').addEventListener('click', enterAsGuest);
  $('skipBtn2').addEventListener('click', enterAsGuest);
  $('signInBtn').addEventListener('click', () => { user = null; localStorage.removeItem(LS.user); showAuth(); });

  // assets
  $('saveAssetBtn').addEventListener('click', () => { if (currentRecord) toggleAsset(currentRecord); });
  $('assetsList').addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    const un = e.target.closest('[data-unasset]');
    if (open) {
      if (selMode) {
        const id = open.dataset.open;
        if (selIds.has(id)) selIds.delete(id); else selIds.add(id);
        renderAssets();
        return;
      }
      const rec = historyItems.find(x => x.id === open.dataset.open);
      if (rec) openResult(rec);
    } else if (un) {
      unsaveAssets([un.dataset.unasset], t('toast_removed_asset'));
    }
  });

  // home launchers + back buttons
  $('openScanBtn').addEventListener('click', () => showView('scanView'));
  $('openSampleBtn').addEventListener('click', openSample);
  $('openChatBtn').addEventListener('click', () => showView('chatView'));
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => showView('homeView')));
  document.querySelectorAll('[data-go-scan]').forEach(b => b.addEventListener('click', () => showView('scanView')));
  document.querySelectorAll('[data-view-link]').forEach(b => b.addEventListener('click', () => showView(b.dataset.viewLink)));
  $('recentList').addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    const rec = open && historyItems.find(x => x.id === open.dataset.open);
    if (rec) openResult(rec);
  });
  $('scanAnotherBtn').addEventListener('click', () => leaveResult(() => (user ? showView('scanView') : toast(t('sign_in_ai')))));
  $('newChatBtn').addEventListener('click', () => {
    const old = chatMsgs;
    chatMsgs = []; persistChat(); renderChat();
    toast(t('chat_cleared'), { label: t('undo'), run: () => { chatMsgs = old; persistChat(); renderChat(); scrollChatToEnd(); } });
  });

  // language
  $('langSelect').addEventListener('change', e => {
    settings.lang = e.target.value === 'hi' ? 'hi' : 'en';
    persistSettings();
    applyI18n();
  });

  // chat
  $('chatAttachBtn').addEventListener('click', () => $('chatFileInput').click());
  $('chatFileInput').addEventListener('change', e => handleChatFile(e.target.files[0]));
  $('attachRemove').addEventListener('click', clearChatAttachment);
  $('chatSendBtn').addEventListener('click', sendChat);
  $('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
  $('chatMessages').addEventListener('click', e => {
    const card = e.target.closest('[data-card]');
    if (card) {
      const rec = historyItems.find(r => r.id === card.dataset.card);
      if (rec) openResult(rec);
    }
  });

  // assets: portfolios, select mode, bulk actions
  $('selToggle').addEventListener('click', () => { selMode = !selMode; selIds.clear(); renderAssets(); });
  $('assetsSearch').addEventListener('input', renderAssets);
  $('pfChips').addEventListener('click', e => {
    const np = e.target.closest('[data-newpf]');
    const pc = e.target.closest('[data-pf]');
    if (np) {
      askSheet({ title: t('portfolio_name_prompt'), input: true, ok: t('create') }).then(name => {
        if (!name) return;
        const p = { id: newId(), name };
        portfolios.push(p); savePortfolios();
        curPortfolio = p.id;
        exitSelMode();
      });
      return;
    }
    if (pc) { curPortfolio = pc.dataset.pf; exitSelMode(); }
  });
  $('bulkMove').addEventListener('click', () => openPfPicker('move'));
  $('bulkCopy').addEventListener('click', () => openPfPicker('copy'));
  $('bulkDelete').addEventListener('click', () => {
    const ids = [...selIds];
    exitSelMode();
    unsaveAssets(ids, `${ids.length} ${t('removed_bulk')}`);
  });
  $('pfPickerCancel').addEventListener('click', () => { pendingBulk = null; $('pfPicker').hidden = true; });
  $('pfPickerNew').addEventListener('click', () => {
    askSheet({ title: t('portfolio_name_prompt'), input: true, ok: t('create') }).then(name => {
      if (!name) return;
      const p = { id: newId(), name };
      portfolios.push(p); savePortfolios();
      applyBulk(p.id);
    });
  });
  $('pfPickerList').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (b) applyBulk(b.dataset.pick);
  });
  $('pfRanges').addEventListener('click', e => {
    const b = e.target.closest('[data-range]');
    if (b) { pfRange = +b.dataset.range; renderPfChart(); }
  });

  // history smart filters
  $('histSort').addEventListener('change', e => { histFilter.sort = e.target.value; renderHistory(); });
  $('catChips').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (b) { histFilter.cat = b.dataset.cat; renderHistory(); }
  });

  // history
  $('historySearch').addEventListener('input', renderHistory);
  $('historyList').addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    const del = e.target.closest('[data-del]');
    if (open) {
      const rec = historyItems.find(x => x.id === open.dataset.open);
      if (rec) openResult(rec);
    } else if (del) {
      removeRecords([del.dataset.del], t('toast_removed'));
    }
  });

  // result: extra photos picker
  document.addEventListener('click', e => { const b = e.target.closest('[data-sample]'); if (b) openSample(b.dataset.sample); });
  $('authSampleBtn').addEventListener('click', () => openSample());
  $('shareBtn').addEventListener('click', () => { const rec = currentRecord; loadScript('share.js').then(() => shareResult(rec), () => toast(t('err_offline_sample'))); });
  $('recordAllBtn').addEventListener('click', () => openRecord());
  $('photoAddInput').addEventListener('change', e => {
    if (currentRecord && e.target.files.length) addRecordPhotos(currentRecord, e.target.files);
    e.target.value = '';
  });

  // result
  $('resultBackBtn').addEventListener('click', () => leaveResult());

  // settings: API key
  $('apiKeyToggle').addEventListener('click', () => {
    const inp = $('apiKeyInput');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('apiKeyToggle').textContent = show ? 'Hide' : 'Show';
  });
  $('saveApiKeyBtn').addEventListener('click', () => {
    settings.apiKey = $('apiKeyInput').value.trim();
    persistSettings(); updateApiKeyStatus();
    toast(settings.apiKey ? 'API key saved' : 'API key cleared');
  });

  // settings: client id
  $('settingsSaveClientId').addEventListener('click', () => {
    settings.clientId = $('settingsClientId').value.trim();
    persistSettings(); gsiReady = false;
    toast('Client ID saved. It is used on the sign-in screen.');
  });
  $('saveClientIdBtn').addEventListener('click', () => {
    const v = $('clientIdInput').value.trim();
    if (!v.endsWith('.apps.googleusercontent.com')) { toast('That does not look like a Google OAuth Client ID'); return; }
    settings.clientId = v; persistSettings(); gsiReady = false;
    $('settingsClientId').value = v;
    showAuth();
  });

  // settings: data
  $('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(historyItems, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'valuater-history.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  $('importRecordsBtn').addEventListener('click', () => $('recordsInput').click());
  $('recordsInput').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const res = await importPriceRecords(await f.text());
    updateRecordsRow();
    toast(res.badHeader || !res.added ? t('records_bad') : [`${res.added} ${t('records_added')}`, res.skipped ? `${res.skipped} ${t('records_skipped')}` : '', res.noRate.length ? `${t('records_norate')} ${res.noRate.join(', ')}` : ''].filter(Boolean).join(' · '));
  });
  $('removeRecordsBtn').addEventListener('click', () => {
    if (!priceRecords.length) return toast(t('records_none'));
    const old = priceRecords;
    priceRecords = []; save(MK.records, priceRecords); updateRecordsRow();
    toast(t('records_removed'), { label: t('undo'), run: () => { priceRecords = old; save(MK.records, old); updateRecordsRow(); } });
  });
  loadPriceRecords(); updateRecordsRow();
  $('exportCsvBtn').addEventListener('click', () => {
    const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['Name', 'Brand', 'Category', 'Variant', 'Model', 'Year', 'Collection', 'In assets', 'Estimate (USD)', 'Your value (USD)', `Value (${settings.currency})`, 'Condition', 'Date', 'Paid', 'Paid currency', 'Bought on', 'Notes']];
    historyItems.forEach(r => {
      const d = r.data, dv = displayValueUsd(r);
      rows.push([
        d.name, d.brand, normCat(d.category), d.variant, d.model_number, d.release_year,
        r.asset ? pfName(portfolios.find(p => p.id === recPf(r)) || portfolios[0]) : '',
        r.asset ? 'yes' : 'no',
        d.est_value_usd ?? '', r.customValueUsd != null ? Math.round(r.customValueUsd) : '',
        dv != null ? Math.round(settings.currency === 'INR' ? dv * fx.rate : dv) : '',
        d.condition_estimate ?? '', new Date(r.ts).toISOString().slice(0, 10), r.paid ? r.paid.amount : '', r.paid ? r.paid.cur : '', r.paidOn, r.notes,
      ]);
    });
    const csv = '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'valuater-assets.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  $('clearHistoryBtn').addEventListener('click', () => {
    if (!historyItems.length) { toast('History is already empty'); return; }
    askSheet({ title: t('clear_title'), message: t('clear_msg'), ok: t('clear_ok'), danger: true }).then(yes => {
      if (yes) removeRecords(historyItems.filter(r => !r.asset).map(r => r.id), t('toast_cleared'));
    });
  });

  $('signOutBtn').addEventListener('click', signOut);

  // free the camera when the tab hides
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
}
function updateApiKeyStatus() {
  const s = $('apiKeyStatus');
  if (settings.apiKey) { s.textContent = t('key_active'); s.className = 'pill pill-ok'; }
  else { s.textContent = t('optional'); s.className = 'pill pill-neutral'; } // no key is the normal state, not a fault
}

/* ---------- init ---------- */
async function init() {
  settings = Object.assign(settings, load(LS.settings, {}));
  user = load(LS.user, null);
  chatMsgs = load(LS.chat, []);
  portfolios = load(LS_EXTRA.portfolios, null) || portfolios;
  if (!portfolios.find(p => p.id === curPortfolio)) curPortfolio = portfolios[0].id;
  await initStorage();
  updateSeries();
  const cachedFx = load(LS.fx, null);
  if (cachedFx) fx = cachedFx;

  applyTheme();
  bindEvents();
  applyI18n();
  applyCurrency();
  updateApiKeyStatus();
  $('apiKeyInput').value = settings.apiKey || '';
  $('settingsClientId').value = settings.clientId || '';
  refreshFx();

  if (GATED) {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    document.head.appendChild(s);
  }
  if (GATED && user && user.guest && !user.chose) user = null; // made a guest before the choice existed: ask once
  if (!user && !GATED) { user = { guest: true, name: 'Guest', email: '', picture: '', sub: 'guest' }; save(LS.user, user); }
  if (user) enterApp(); else showAuth();
  openShared();
}
/* A shared result travels inside the link, after #s=. The part after # is never sent to a server. */
function openShared() {
  if (location.hash.startsWith('#s=')) loadScript('share.js').then(() => readShared(location.hash.slice(3)), () => toast(t('err_offline_sample')));
}
window.addEventListener('hashchange', openShared);
/* The insurance record: what the owner paid, a receipt, and the page made from them (record.js). */
const openRecord = rec => loadScript('record.js').then(() => showRecord(rec), () => toast(t('err_offline_sample')));
const moneyIn = (amount, cur) => new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(amount);
function insuranceCard(rec) {
  const paid = rec.paid || {}, cur = paid.cur || settings.currency;
  return `<div class="card" id="insCard">
      <h3>${t('ins_title')}</h3>
      <div class="ins-row">
        <label class="field"><span>${t('ins_paid')} (${cur})</span><input id="paidInput" inputmode="decimal" autocomplete="off" value="${paid.amount != null ? paid.amount : ''}"></label>
        <label class="field"><span>${t('ins_when')}</span><input id="paidDate" type="date" value="${esc(rec.paidOn || '')}"></label>
      </div>
      <div class="ins-receipt">
        ${rec.receipt ? `<span class="p-item"><img src="${rec.receipt}" alt="${esc(t('ins_receipt'))}"><button id="receiptDel" type="button" aria-label="${esc(t('remove'))}">✕</button></span>` : ''}
        <button id="receiptBtn" class="btn btn-ghost btn-sm" type="button">${t(rec.receipt ? 'ins_replace' : 'ins_add')}</button>
        <input id="receiptInput" type="file" accept="image/*" hidden>
      </div>
      <button id="recordBtn" class="btn btn-ghost btn-sm" type="button">${t('ins_make')}</button>
    </div>`;
}
function bindInsuranceCard(rec) {
  $('paidInput').addEventListener('change', e => {
    const v = parseFloat(e.target.value.replace(/[^\d.]/g, ''));
    rec.paid = v >= 0 ? { amount: v, cur: (rec.paid && rec.paid.cur) || settings.currency } : null;
    e.target.value = rec.paid ? v : '';
    persistHistory();
  });
  $('paidDate').addEventListener('change', e => { rec.paidOn = e.target.value; persistHistory(); });
  $('receiptBtn').addEventListener('click', () => $('receiptInput').click());
  $('receiptInput').addEventListener('change', async e => {
    try { rec.receipt = await fileToScaled(e.target.files[0], 1400, 0.8); } catch { return toast(t('ins_unread')); }
    persistHistory(); renderResult(rec, { keepScroll: true });
  });
  if (rec.receipt) $('receiptDel').addEventListener('click', () => { rec.receipt = null; persistHistory(); renderResult(rec, { keepScroll: true }); });
  $('recordBtn').addEventListener('click', () => openRecord(rec));
}
document.addEventListener('DOMContentLoaded', init);
// Once the page is up and the browser is idle, fetch the chart library so the first result opens with its chart ready.
window.addEventListener('load', () => (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => loadScript('chart.umd.js').catch(() => {}), { timeout: 4000 }));
// The sample is fetched as soon as a finger or pointer lands on its row.
document.addEventListener('pointerdown', e => { if (e.target.closest('#openSampleBtn, #authSampleBtn')) loadScript('sample.js').catch(() => {}); }, { passive: true });
