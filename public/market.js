/* Market evidence: named public sources, and the user's own price records, behind an estimate.
   Loaded before app.js; everything here runs later and uses app.js helpers ($, esc, t, fmtMoney, fx, load, save).
   The sold lots and the artist lookups are in sales.js, which loads on the first scan that needs them. */
const MK = { cards: 'pl_mk_cards', records: 'pl_records', eur: 'pl_eur' };
const MK_TTL = 12 * 60 * 60 * 1000;
const enc = encodeURIComponent;

async function mkJson(url, ms = 9000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (r.status === 404) return null;            // the source answered: nothing by that name
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
const mkWords = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const mkNum = s => String(s || '').split('/')[0].replace(/^0+(?=\d)/, '').trim().toLowerCase();

/* Items whose set name is the one asked for: the same name first ("Base Set" is not "Base Set 2"), else one containing it. */
function inSetName(items, setName, get) {
  const want = mkWords(setName);
  if (!want.length) return [];
  const same = items.filter(it => mkWords(get(it)).join(' ') === want.join(' '));
  return same.length ? same : items.filter(it => want.every(w => mkWords(get(it)).includes(w)));
}
async function usdPerEur() {
  const c = load(MK.eur, null);
  if (c && Date.now() - c.ts < MK_TTL) return c.rate;
  try {
    const j = await mkJson('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD');
    const rate = j && j.rates && j.rates.USD;
    if (rate) { save(MK.eur, { rate, ts: Date.now() }); return rate; }
  } catch {}
  return c ? c.rate : null;
}

/* ---------- trading cards ---------- */
const TCG_VARIANTS = ['holofoil', 'normal', 'reverse-holofoil', '1st-edition-holofoil', '1st-edition', 'unlimited-holofoil', 'unlimited'];
async function pokemonPrice(card) {
  const p = card.pricing || {};
  const tp = p.tcgplayer || {};
  const key = TCG_VARIANTS.find(k => tp[k] && tp[k].marketPrice) || Object.keys(tp).find(k => tp[k] && tp[k].marketPrice);
  if (key) return { usd: tp[key].marketPrice, via: 'TCGplayer', variant: key.replace(/-/g, ' '),
    url: tp[key].productId ? 'https://www.tcgplayer.com/product/' + tp[key].productId : null };
  const cm = p.cardmarket || {};
  const eur = cm.trend || cm.avg30 || cm.avg;
  const rate = eur ? await usdPerEur() : null;
  return eur && rate ? { usd: eur * rate, via: 'Cardmarket', variant: '', url: null } : null;
}
async function pokemonRow(id, exact) {
  const c = await mkJson('https://api.tcgdex.net/v2/en/cards/' + enc(id));
  const pr = c && await pokemonPrice(c);
  if (!pr) return null;
  return { source: 'TCGdex', title: c.name, sub: [c.set && c.set.name, '#' + c.localId, pr.variant, pr.via + ' market'].filter(Boolean).join(' · '),
    usd: pr.usd, url: pr.url || 'https://www.tcgdex.net', img: c.image ? c.image + '/low.webp' : null, comparable: exact, setName: c.set && c.set.name };
}
async function pokemonRows(d) {
  const asked = d.card_name || d.name;
  let list = await mkJson('https://api.tcgdex.net/v2/en/cards?name=' + enc(asked));
  if (!Array.isArray(list) || !list.length) return [];
  const sameName = list.filter(c => mkWords(c.name).join(' ') === mkWords(asked).join(' ')); // the search also returns names that only contain it
  if (sameName.length) list = sameName;
  const want = mkNum(d.card_number);
  const byNum = want ? list.filter(c => mkNum(c.localId) === want) : [];
  const pool = (byNum.length ? byNum : list).slice(0, byNum.length ? 6 : 3);
  let rows = (await Promise.all(pool.map(c => pokemonRow(c.id, false).catch(() => null)))).filter(Boolean);
  const inSet = inSetName(rows, d.card_set, r => r.setName);
  if (inSet.length) rows = inSet;
  // One card left after matching its printed number or set: that is this card, not a namesake
  if (rows.length === 1 && (byNum.length || inSet.length)) rows[0].comparable = true;
  return rows.slice(0, 3);
}
async function magicRows(d) {
  const j = await mkJson('https://api.scryfall.com/cards/search?unique=prints&order=released&dir=desc&q=' + enc('!"' + (d.card_name || d.name) + '"'));
  let cards = ((j && j.data) || []).filter(c => c.prices && (c.prices.usd || c.prices.usd_foil));
  const want = mkNum(d.card_number), inSet = inSetName(cards, d.card_set, c => c.set_name);
  const narrow = inSet.length ? inSet : cards.filter(c => want && mkNum(c.collector_number) === want);
  const exact = narrow.length === 1;
  if (narrow.length) cards = narrow;
  return cards.slice(0, 3).map(c => ({
    source: 'Scryfall', title: c.name, sub: [c.set_name, '#' + c.collector_number, c.prices.usd ? '' : 'foil', 'TCGplayer market'].filter(Boolean).join(' · '),
    usd: parseFloat(c.prices.usd || c.prices.usd_foil), url: c.scryfall_uri,
    img: (c.image_uris || (c.card_faces && c.card_faces[0].image_uris) || {}).small || null, comparable: exact,
  }));
}
async function yugiohRows(d) {
  const base = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?';
  const j = await mkJson(base + 'name=' + enc(d.card_name || d.name)).catch(() => null);
  return ((j && j.data) || []).slice(0, 1).map(c => {
    const usd = parseFloat(c.card_prices && c.card_prices[0] && c.card_prices[0].tcgplayer_price);
    return usd > 0 ? { source: 'YGOPRODeck', title: c.name, sub: 'Lowest TCGplayer price across printings', usd,
      url: 'https://ygoprodeck.com/card/?search=' + c.id, img: null, comparable: false } : null;
  }).filter(Boolean);
}
async function lorcanaRows(d) {
  const asked = String(d.card_name || d.name).replace(/\s+[-–]\s+/, ' ');
  const j = await mkJson('https://api.lorcast.com/v0/cards/search?unique=prints&q=' + enc(asked));
  const full = c => [c.name, c.version].filter(Boolean).join(' ');
  let cards = ((j && j.results) || []).filter(c => c.prices && (c.prices.usd || c.prices.usd_foil));
  const same = cards.filter(c => mkWords(full(c)).join(' ') === mkWords(asked).join(' '));
  if (same.length) cards = same;
  const want = mkNum(d.card_number), inSet = inSetName(cards, d.card_set, c => c.set && c.set.name);
  if (inSet.length) cards = inSet;
  const byNum = want ? cards.filter(c => mkNum(c.collector_number) === want) : [];
  if (byNum.length) cards = byNum;
  const exact = cards.length === 1 && !!(byNum.length || inSet.length); // a lone result in another set is not this card
  return cards.slice(0, 3).map(c => ({
    source: 'Lorcast', title: full(c), sub: [c.set && c.set.name, '#' + c.collector_number, c.prices.usd ? '' : 'foil', 'TCGplayer market'].filter(Boolean).join(' · '),
    usd: parseFloat(c.prices.usd || c.prices.usd_foil), url: c.tcgplayer_id ? 'https://www.tcgplayer.com/product/' + c.tcgplayer_id : 'https://lorcast.com',
    img: (c.image_uris && c.image_uris.digital && c.image_uris.digital.small) || null, comparable: exact,
  }));
}
/* One Piece cards print their full id ("OP01-001"), so the lookup is exact. */
async function onePieceRows(d) {
  const id = (String(d.card_number || '').toUpperCase().match(/[A-Z]{1,4}\d{0,2}-\d{3}/) || [])[0];
  if (!id) return [];
  const list = await mkJson(`https://optcgapi.com/api/${/^ST/.test(id) ? 'decks' : /^P-/.test(id) ? 'promos' : 'sets'}/card/${id}/`);
  const cards = (Array.isArray(list) ? list : []).filter(c => c.market_price > 0);
  return cards.slice(0, 3).map(c => ({
    source: 'OPTCG API', title: c.card_name, sub: [c.set_name, id, 'TCGplayer market'].filter(Boolean).join(' · '),
    usd: +c.market_price, url: 'https://optcgapi.com', img: c.card_image || null, comparable: cards.length === 1,
  }));
}
const CARD_SOURCES = {
  pokemon: ['TCGdex', pokemonRows], magic: ['Scryfall', magicRows], yugioh: ['YGOPRODeck', yugiohRows],
  lorcana: ['Lorcast', lorcanaRows], onepiece: ['OPTCG API', onePieceRows],
};
const cardGame = d => { const g = String(d.card_game || '').toLowerCase().replace(/[^a-zé]/g, ''); return ({ pokémon: 'pokemon', mtg: 'magic', magicthegathering: 'magic', disneylorcana: 'lorcana' })[g] || g; };

/* ---------- the user's own price records (gallery price list, past sales) ---------- */
let priceRecords = [];
function loadPriceRecords() { priceRecords = load(MK.records, []); }
function parseCsv(text) {
  // one delimiter per file: the commonest of comma, semicolon and tab in the first lines, so "12,000" survives in a semicolon file
  const headText = text.split(/\r?\n/).slice(0, 5).join('\n').replace(/"[^"]*"/g, '');
  const delim = [',', ';', '\t'].sort((x, y) => headText.split(y).length - headText.split(x).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(c => c.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}
/* Column names as gallery and collection tools export them. For price, the first pattern that matches a header wins:
   a sale price beats an asking price, which beats a valuation. Purchase cost is never read. */
const COLS = {
  title: [/^(title|artwork|work|object|item|name|description)/i],
  maker: [/^(artist|maker|creator|author|brand)/i],
  price: [/(sold|sale|hammer|realis|realiz)/i, /(retail|asking|list|price)/i, /(valu|insur|amount)/i],
  currency: [/^(currency|cur|ccy)/i],
  year: [/^(year|date|sold on|sale date|sold date)/i],
};
const CUR_SIGNS = [[/₹|\brs\.?|\binr\b/i, 'INR'], [/€|\beur\b/i, 'EUR'], [/£|\bgbp\b/i, 'GBP'], [/\$|\busd\b/i, 'USD']];
const findCols = head => {
  const col = {};
  for (const [k, res] of Object.entries(COLS)) {
    col[k] = -1;
    for (const re of res) {
      const i = head.findIndex(h => re.test(h) && !(k === 'price' && /cost|purchase|bought/i.test(h)));
      if (i >= 0) { col[k] = i; break; }
    }
  }
  return col;
};
/* "12,50,000", "1,250.00" and "1.250,00" all read as plain numbers. */
function readAmount(raw) {
  let v = String(raw || '').replace(/[^\d.,]/g, '');
  if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
  return parseFloat(v.replace(/,/g, ''));
}
/* Units of each currency per 1 USD, for converting imported prices. */
async function usdRates() {
  const c = load(MK.eur + '_all', null);
  if (c && Date.now() - c.ts < MK_TTL) return c.rates;
  try {
    const j = await mkJson('https://api.frankfurter.dev/v1/latest?base=USD');
    if (j && j.rates) { save(MK.eur + '_all', { rates: j.rates, ts: Date.now() }); return j.rates; }
  } catch {}
  return c ? c.rates : {};
}
/* Returns { added, skipped, noRate }. A price with no currency is read in the app's display currency. */
async function importPriceRecords(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  // exports often open with a title or date line: the header is the first row with a price and a title or artist
  let at = -1, col = null;
  for (let i = 0; i < Math.min(rows.length, 10) && at < 0; i++) {
    const c = findCols(rows[i].map(h => h.trim()));
    if (c.price >= 0 && (c.title >= 0 || c.maker >= 0)) { at = i; col = c; }
  }
  if (at < 0) return { added: 0, skipped: Math.max(rows.length - 1, 0), badHeader: true };
  const headCur = (CUR_SIGNS.find(([re]) => re.test(rows[at][col.price])) || [])[1];
  const rates = await usdRates();
  let skipped = 0; const out = [], noRate = new Set();
  for (const r of rows.slice(at + 1)) {
    const get = k => (col[k] >= 0 ? String(r[col[k]] || '').trim() : '');
    const amount = readAmount(get('price'));
    if (!(amount > 0) || !(get('title') || get('maker'))) { skipped++; continue; }
    const cur = (get('currency') || (CUR_SIGNS.find(([re]) => re.test(get('price'))) || [])[1] || headCur || settings.currency).toUpperCase().slice(0, 3);
    const usd = cur === 'USD' ? amount : cur === 'INR' ? amount / fx.rate : rates[cur] ? amount / rates[cur] : null;
    if (usd == null) noRate.add(cur);
    out.push({ title: get('title'), maker: get('maker'), amount, cur, usd, year: (get('year').match(/(19|20)\d{2}/) || [''])[0] });
  }
  priceRecords = out.slice(0, 5000);
  save(MK.records, priceRecords);
  return { added: priceRecords.length, skipped, noRate: [...noRate] };
}
function ownRecordRows(d) {
  if (!priceRecords.length) return [];
  const maker = mkWords(d.artist || d.brand), name = mkWords(d.work_title || d.card_name || d.name).filter(w => w.length > 2);
  const hits = priceRecords.filter(r => {
    const rm = mkWords(r.maker), rt = mkWords(r.title);
    const makerHit = maker.length && rm.length && (maker.every(w => rm.includes(w)) || rm.every(w => maker.includes(w)));
    const shared = name.filter(w => rt.includes(w)).length;
    return makerHit || shared >= Math.min(2, name.length || 9);
  });
  return hits.slice(0, 5).map(r => ({
    source: t('ev_own'), title: r.title || r.maker, sub: [r.title ? r.maker : '', r.year].filter(Boolean).join(' · '),
    usd: r.usd, amountText: r.usd == null ? `${new Intl.NumberFormat('en').format(r.amount)} ${r.cur}` : '', url: null, img: null, comparable: r.usd != null,
  }));
}

/* ---------- gather ---------- */
const evKind = d => d.kind || (d.card_game ? 'trading_card' : d.artist ? 'artwork' : 'other');
/* First the prices that can move the estimate: sold lots, or the market price of the exact card.
   One run per scan; a second caller gets the same promise. */
let pricing = new WeakMap(), gathering = new WeakSet();
function priceRecord(rec, setEstimate) {
  if (!pricing.has(rec)) pricing.set(rec, findPrices(rec, setEstimate));
  return pricing.get(rec);
}
/* The item is now something else (scanned again, or that was undone): lookups still running are ignored. */
function dropLookups(rec) { rec.scanNo = (rec.scanNo || 0) + 1; pricing.delete(rec); gathering.delete(rec); enriching.delete(rec); }
async function findPrices(rec, setEstimate) {
  const d = rec.data, scan = rec.scanNo, kind = evKind(d), ev = { rows: ownRecordRows(d), failed: [], ts: Date.now() };
  const card = kind === 'trading_card' && CARD_SOURCES[cardGame(d)];
  if (card) {
    try { ev.rows.push(...await card[1](d)); } catch { ev.failed.push(card[0]); }
  } else if (kind !== 'trading_card') {
    try { await loadScript('sales.js'); ev.sold = await soldFor(d); } catch { ev.failed.push(t('ev_lots')); }
  }
  if (rec.scanNo !== scan) return;
  rec.evidence = ev;
  if (setEstimate) useMarketPrice(rec);
}
/* What the estimate becomes with those prices, or null when they cannot move it. */
function marketPrice(rec) {
  const d = rec.data, ev = rec.evidence;
  if (!ev || d.ai) return null;
  const cards = evKind(d) === 'trading_card' ? (ev.rows || []).filter(r => r.comparable && r.url) : [];
  if (cards.length === 1) return { est: cards[0].usd, low: null, high: null, from: cards[0].source };
  return ev.sold && typeof priceFromSales === 'function' ? priceFromSales(d, ev.sold) : null;
}
/* Moves the estimate there, and keeps what the AI said on its own. */
function useMarketPrice(rec) {
  const p = marketPrice(rec), d = rec.data;
  if (p) rec.data = { ...d, est_value_usd: p.est, value_low_usd: p.low, value_high_usd: p.high, ai: { est: d.est_value_usd, from: p.from || '', major: !!p.major } };
  // the AI's own range for art held the real price about 1 time in 4, so on its own it gets a wider one
  else if (!d.ai && evKind(d) === 'artwork' && d.art_form !== 'reproduction' && d.est_value_usd > 0)
    rec.data = { ...d, value_low_usd: Math.min(d.value_low_usd || Infinity, d.est_value_usd / 2), value_high_usd: Math.max(d.value_high_usd || 0, d.est_value_usd * 2) };
  return !!p;
}
/* Then the context: reported sales, and asking prices. */
async function gatherEvidence(rec) {
  if (rec.sample || gathering.has(rec) || (rec.evidence && rec.evidence.done)) return;
  const scan = rec.scanNo, stale = () => rec.scanNo !== scan;
  gathering.add(rec);
  refreshResult(rec);
  await priceRecord(rec);
  if (stale()) return;
  refreshResult(rec);
  const d = rec.data, ev = rec.evidence;
  try {
    if (evKind(d) === 'artwork' && d.artist && d.art_form !== 'reproduction') {
      const r = await reportedFor(d, ev.sold ? 2 : 3);
      ev.reported = r.rows; ev.failed.push(...r.failed);
    } else if (evKind(d) === 'other' && typeof rolexRows === 'function') ev.rows.push(...await rolexRows(d));
  } catch { ev.failed.push(t('ev_reported')); }
  if (stale()) return;
  ev.done = !ev.failed.length;
  if (!ev.done) pricing.delete(rec); // asked again the next time this scan is opened
  gathering.delete(rec);
  persistHistory();
  refreshResult(rec);
}

/* ---------- render ---------- */
const evMedian = rows => {
  const v = rows.filter(r => r.comparable && r.usd > 0).map(r => r.usd).sort((a, b) => a - b);
  return v.length ? { n: v.length, low: v[0], high: v[v.length - 1], mid: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2 } : null;
};
const evRow = r => {
  const inner = `${r.img ? `<img class="ev-img" src="${esc(r.img)}" alt="" loading="lazy">` : ''}
    <span class="ev-body"><span class="ev-src">${esc(r.source)}${r.tag ? `<em>${esc(r.tag)}</em>` : ''}</span><strong${r.quote ? ' class="ev-quote"' : ''}>${esc(r.title)}</strong>${r.sub ? `<span class="ev-sub">${esc(r.sub)}</span>` : ''}</span>
    <span class="ev-price">${r.usd != null ? fmtShort(r.usd) : esc(r.amountText || '')}</span>`;
  return r.url ? `<a class="ev-row" href="${esc(r.url)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="ev-row">${inner}</div>`;
};
const evList = rows => (rows.length ? `<div class="ev-list">${rows.map(evRow).join('')}</div>` : '');
const evDay = s => new Date(s + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const evMonth = (s, y) => new Date(s + 'T12:00').toLocaleDateString(undefined, { month: 'short', ...(y && { year: 'numeric' }) });
/* Every sold price as a dot on a log scale, with the estimate marked. The rows under it are the same data in words. */
function priceStrip(s, est) {
  const lo = Math.log(Math.min(s.prices[0], est || Infinity)), hi = Math.log(Math.max(s.prices[s.prices.length - 1], est || 0));
  if (s.n < 4 || hi - lo < .2) return '';
  const x = v => (3 + 94 * (Math.log(v) - lo) / (hi - lo)).toFixed(1);
  const m = fmtShort, at = est && +x(est);
  return `<div class="ev-strip" role="img" aria-label="${esc(`${m(s.prices[0])} – ${m(s.prices[s.prices.length - 1])}${est ? `. ${t('ev_estimate')} ${m(est)}` : ''}`)}">
    ${s.inside < s.n ? `<span class="ev-band" style="left:${x(s.most[0])}%;right:${(100 - x(s.most[1])).toFixed(1)}%"></span>` : ''}
    ${s.prices.map(v => `<i style="left:${x(v)}%" title="${m(v)}"></i>`).join('')}
    ${est ? `<b style="left:${at}%"><span class="${at > 70 ? 'to-left' : at < 30 ? 'to-right' : ''}">${t('ev_estimate')}</span></b>` : ''}
  </div>
  <div class="ev-scale"><span>${m(s.prices[0])}</span><span>${m(s.prices[s.prices.length - 1])}</span></div>`;
}
function soldHtml(rec) {
  const s = rec.evidence.sold, d = rec.data, m = fmtShort;
  const what = t('ev_kinds')[s.house ? 'lot' : s.kind || 'work'][s.n === 1 ? 0 : 1].replace('{maker}', esc(s.maker));
  const rows = s.rows.map(r => ({ source: `${r.house}, ${evDay(r.date)}`, title: r.title || r.medium || s.maker, url: r.url, usd: r.usd, tag: r.same ? t('ev_same') : '',
    sub: [r.medium, r.size, new Intl.NumberFormat('en', { style: 'currency', currency: r.cur, maximumFractionDigits: 0 }).format(r.price)].filter(Boolean).join(', ') }));
  const why = d.ai ? `${t(!d.ai.est ? 'ev_mix_none' : s.house ? 'ev_mix_half' : d.ai.major ? 'ev_mix_major' : s.same ? 'ev_mix_same' : 'ev_mix')}${d.ai.est ? ` ${t('ev_ai_said')} ${m(d.ai.est)}.` : ''}`
    : s.kind === 'after' ? t('ev_after') : s.other ? t('ev_other') : !s.house && !/^(original|limited_edition_print)$/.test(d.art_form || '') ? t('ev_unsure') : s.n < 2 ? t('ev_few') : '';
  return `<p class="ev-lead">${t('ev_lead').replace('{n}', s.n).replace('{what}', what).replace('{when}', evMonth(s.from) + ' – ' + evMonth(s.to, true))}
      ${s.n > 1 ? `${t(s.inside < s.n ? 'ev_most' : 'ev_from_to').replace('{k}', s.inside).replace('{n}', s.n)} <strong>${m(s.most[0])} – ${m(s.most[1])}</strong>${t('ev_stop')}` : ''}</p>
    ${priceStrip(s, d.est_value_usd)}
    ${evList(rows.slice(0, 3))}
    ${rows.length > 3 ? `<details class="ev-more"><summary>${t('ev_more').replace('{n}', rows.length - 3)}</summary>${evList(rows.slice(3))}</details>` : ''}
    <p class="ev-note">${why ? why + ' ' : ''}${t('ev_credit')} <a href="https://www.pandorlabs.com" target="_blank" rel="noopener">PandorLabs</a>, <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/" target="_blank" rel="noopener">CC BY-NC-ND 4.0</a>.</p>`;
}
/* One line under the estimate: what stands behind it. */
function priceBasis(rec) {
  const d = rec.data, ev = rec.evidence, sold = ev && ev.sold;
  if (d.ai && d.ai.from) return t('ev_basis_card').replace('{s}', esc(d.ai.from));
  if (d.ai && d.ai.major) return t('ev_basis_major');
  if (d.ai && sold) { // the same title, when it has sold, stands in for all the others; the first saved scans hold no count of it
    const same = sold.same ? sold.sameN || sold.rows.filter(r => r.same).length : 0, n = same || sold.n;
    return t(same ? 'ev_basis_same' : 'ev_basis')[n === 1 ? 0 : 1].replace('{n}', n);
  }
  return ev && !gathering.has(rec) && evKind(d) === 'artwork' && !sold && d.est_value_usd != null ? t('ev_basis_ai') : '';
}
const keyTitle = s => mkWords(s).some(w => !/^(untitled|sans|titre|\d+)$/.test(w)); // "Untitled, 1971" is nothing to search for
const artLinks = ({ artist, work_title }) => [
  ...(keyTitle(work_title) ? [[t('ev_this_work'), 'https://www.google.com/search?q=' + enc(`${artist} "${work_title}" auction sold price`)]] : []),
  ["Christie's", 'https://www.christies.com/en/search?entry=' + enc(artist) + '&page=1&sortby=relevance&tab=sold_lots'],
  ['HENI News', 'https://heni.com/news?artist=' + enc(artist)],
  ['Artsy', 'https://www.artsy.net/search?term=' + enc(artist)],
  ['Wikipedia', 'https://en.wikipedia.org/w/index.php?search=' + enc(artist)],
];
function evidenceHtml(rec) {
  const ev = rec.evidence, d = rec.data, kind = evKind(d), art = kind === 'artwork' && d.artist && d.art_form !== 'reproduction', busy = gathering.has(rec);
  const head = `<div class="carousel-head"><h3>${t('ev_title')}</h3>${busy ? `<span>${t('ev_checking')}</span>` : ''}</div>`;
  if (!ev) return busy ? `<div class="card ev-card">${head}<div class="ev-skel"></div></div>` : '';
  const rows = ev.rows || [], told = ev.reported || [], own = rows.filter(r => !r.url), found = rows.filter(r => r.url), m = evMedian(own);
  const priced = ev.sold || told.length || rows.some(r => r.usd != null || r.amountText), failed = ev.failed || [];
  if (!priced && !failed.length && kind !== 'trading_card' && !(kind === 'artwork' && d.artist)) return '';
  return `<div class="card ev-card">
    ${head}
    ${evList(own)}
    ${m ? `<div class="ev-sum"><span>${t('ev_range')} <b>${m.n === 1 ? fmtMoney(m.mid) : fmtMoney(m.low) + ' – ' + fmtMoney(m.high)}</b></span>
      <button class="btn-ghost ev-use" type="button" data-ev-use="${m.mid}">${t('ev_use')}</button></div>` : ''}
    ${ev.sold ? soldHtml(rec) : ''}
    ${evList(found)}
    ${marketPrice(rec) && rec.customValueUsd == null ? `<button class="btn-ghost ev-use" type="button" data-ev-price>${t('ev_apply')}</button>` : ''}
    ${told.length ? `<h4 class="ev-h">${t('ev_reported')}</h4>${evList(told)}<p class="ev-note">${t('ev_reported_note')}</p>` : ''}
    ${!priced && !busy && !failed.length ? `<p class="ev-note">${t(d.art_form === 'reproduction' ? 'ev_repro' : 'ev_none')}</p>` : ''}
    ${kind === 'trading_card' && found.length && !found.some(r => r.comparable) ? `<p class="ev-note">${t('ev_ambiguous')}</p>` : ''}
    ${failed.length ? `<p class="ev-note">${t('ev_failed')} ${esc(failed.join(', '))}</p>` : ''}
    ${art ? `<div class="ev-links"><span>${t('ev_lookup')}</span>${artLinks(d).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>` : ''}
  </div>`;
}
document.addEventListener('click', e => {
  if (!currentRecord || !e.target.closest('[data-ev-price]') || !useMarketPrice(currentRecord)) return;
  persistHistory();
  renderResult(currentRecord, { keepScroll: true });
  renderHome();
  toast(t('ev_updated'));
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ev-use]');
  if (!b || !currentRecord) return;
  currentRecord.customValueUsd = parseFloat(b.dataset.evUse);
  persistHistory();
  renderResult(currentRecord, { keepScroll: true });
  renderHome();
  toast(t('ev_used'));
});

/* ---------- Home: well-known cards with live market prices ---------- */
const MARKET_POKEMON = ['base1-4', 'base1-2', 'base1-15', 'base1-10', 'base1-58'];
const MARKET_MAGIC = '(!"Black Lotus" or !"Underground Sea" or !"Gaea\'s Cradle" or !"The One Ring" or !"Mana Crypt") usd>0';
let marketLoading = false;
async function fetchMarket() {
  const [poke, magic] = await Promise.all([
    Promise.all(MARKET_POKEMON.map(id => pokemonRow(id, true).catch(() => null))),
    mkJson('https://api.scryfall.com/cards/search?order=usd&dir=desc&q=' + enc(MARKET_MAGIC)).catch(() => null),
  ]);
  const p = poke.filter(Boolean).map(r => ({ name: r.title, sub: 'Pokémon · ' + r.setName, usd: r.usd, img: r.img, url: r.url }));
  const m = ((magic && magic.data) || []).filter(c => c.image_uris).map(c => ({ name: c.name, sub: 'Magic · ' + c.set_name, usd: parseFloat(c.prices.usd), img: c.image_uris.small, url: c.scryfall_uri }));
  const out = [];
  for (let i = 0; i < Math.max(p.length, m.length); i++) { if (p[i]) out.push(p[i]); if (m[i]) out.push(m[i]); }
  return out;
}
function renderMarket() {
  const block = $('marketBlock');
  if (!block) return;
  const c = load(MK.cards, null);
  if (c && c.items && c.items.length) {
    block.hidden = false;
    $('marketRow').innerHTML = c.items.map(it => `
      <a class="sim-card mk-card" href="${esc(it.url)}" target="_blank" rel="noopener">
        <div class="sim-img" style="background-image:url(&quot;${esc(it.img)}&quot;)"></div>
        <div class="sim-body"><strong>${esc(it.name)}</strong><span class="sim-brand">${esc(it.sub)}</span><span class="sim-price">${fmtMoney(it.usd)}</span></div>
      </a>`).join('');
    $('marketWhen').textContent = t('mk_updated') + ' ' + new Date(c.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  if ((!c || Date.now() - c.ts > MK_TTL) && !marketLoading && navigator.onLine !== false) {
    marketLoading = true;
    fetchMarket().then(items => { if (items.length >= 4) { save(MK.cards, { ts: Date.now(), items }); renderMarket(); } })
      .catch(() => {}).finally(() => { setTimeout(() => { marketLoading = false; }, 60000); });
  }
}
