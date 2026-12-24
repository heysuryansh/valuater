/* Market evidence: named public sources, and the user's own price records, behind an estimate.
   Loaded before app.js; everything here runs later and uses app.js helpers ($, esc, t, fmtMoney, fx, load, save). */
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
const CARD_SOURCES = { pokemon: ['TCGdex', pokemonRows], magic: ['Scryfall', magicRows], yugioh: ['YGOPRODeck', yugiohRows] };

/* ---------- art: the artist's public record ---------- */
const ARTIST_RE = /artist|painter|sculptor|printmaker|photographer|illustrator|draughts|ceramic/i;
async function wikidataArtRows(d) {
  const s = await mkJson('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=en&type=item&limit=6&search=' + enc(d.artist));
  const hit = ((s && s.search) || []).find(x => ARTIST_RE.test(x.description || ''));
  if (!hit) return [];
  const sparql = q => mkJson('https://query.wikidata.org/sparql?format=json&query=' + enc(q), 12000);
  const [sales, counts] = await Promise.all([
    sparql(`SELECT ?w ?wLabel ?price ?unitLabel ?date WHERE { ?w wdt:P170 wd:${hit.id} . ?w p:P2284 ?st . ?st ps:P2284 ?price . OPTIONAL { ?st pq:P585 ?date } OPTIONAL { ?st psv:P2284 ?v . ?v wikibase:quantityUnit ?unit } SERVICE wikibase:label { bd:serviceParam wikibase:language "en" } } ORDER BY DESC(?date) LIMIT 4`).catch(() => null),
    sparql(`SELECT (COUNT(DISTINCT ?w) AS ?works) (COUNT(DISTINCT ?col) AS ?cols) WHERE { ?w wdt:P170 wd:${hit.id} . OPTIONAL { ?w wdt:P195 ?col } }`).catch(() => null),
  ]);
  const cb = counts && counts.results.bindings[0];
  const rows = [{
    source: 'Wikidata', title: hit.label, url: 'https://www.wikidata.org/wiki/' + hit.id, img: null, usd: null, comparable: false,
    sub: [hit.description, cb && +cb.works.value ? `${cb.works.value} works on record, ${cb.cols.value} public collections` : ''].filter(Boolean).join(' · '),
  }];
  for (const b of (sales ? sales.results.bindings : [])) {
    const amount = parseFloat(b.price.value), unit = b.unitLabel ? b.unitLabel.value : '';
    const year = b.date ? b.date.value.slice(0, 4) : '';
    const isUsd = /united states dollar/i.test(unit);
    rows.push({
      source: 'Wikidata', title: b.wLabel.value, url: b.w.value, img: null, comparable: false,
      usd: isUsd ? amount : null, amountText: isUsd ? '' : `${new Intl.NumberFormat('en').format(amount)} ${unit}`.trim(),
      sub: ['Recorded sale of another work', year, isUsd && year ? 'price at the time' : ''].filter(Boolean).join(' · '),
    });
  }
  return rows;
}
const artLinks = artist => [
  ['Christie\'s sold lots', 'https://www.christies.com/en/search?entry=' + enc(artist) + '&page=1&sortby=relevance&tab=sold_lots'],
  ['Artsy', 'https://www.artsy.net/search?term=' + enc(artist)],
  ['Wikipedia', 'https://en.wikipedia.org/w/index.php?search=' + enc(artist)],
];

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

/* ---------- gather + render ---------- */
const evKind = d => d.kind || (d.card_game ? 'trading_card' : d.artist ? 'artwork' : 'other');
async function gatherEvidence(rec) {
  if (rec.evidence || rec.evLoading || rec.sample) return;
  const d = rec.data, kind = evKind(d);
  const jobs = [];
  if (kind === 'trading_card') {
    const picked = CARD_SOURCES[d.card_game] ? [CARD_SOURCES[d.card_game]] : Object.values(CARD_SOURCES);
    jobs.push(...picked);
  } else if (kind === 'artwork' && d.artist) jobs.push(['Wikidata', wikidataArtRows]);
  const own = ownRecordRows(d);
  if (!jobs.length && !own.length) return;
  rec.evLoading = true;
  if (currentRecord === rec) renderResult(rec, { keepScroll: true });
  const checked = [], failed = [], rows = [...own];
  if (priceRecords.length) checked.push(t('ev_own'));
  await Promise.all(jobs.map(async ([name, fn]) => {
    try { rows.push(...await fn(d)); checked.push(name); } catch { failed.push(name); }
  }));
  rec.evLoading = false;
  rec.evidence = { rows: rows.slice(0, 8), checked, failed, ts: Date.now() };
  persistHistory();
  if (currentRecord === rec) renderResult(rec, { keepScroll: true });
}
const evMedian = rows => {
  const v = rows.filter(r => r.comparable && r.usd > 0).map(r => r.usd).sort((a, b) => a - b);
  return v.length ? { n: v.length, low: v[0], high: v[v.length - 1], mid: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2 } : null;
};
function evidenceHtml(rec) {
  const ev = rec.evidence, d = rec.data;
  if (rec.evLoading) return `<div class="card ev-card"><div class="carousel-head"><h3>${t('ev_title')}</h3><span>${t('ev_checking')}</span></div><div class="ev-skel"></div></div>`;
  if (!ev) return '';
  const m = evMedian(ev.rows);
  const priced = ev.rows.some(r => r.usd != null || r.amountText);
  const row = r => {
    const inner = `${r.img ? `<img class="ev-img" src="${esc(r.img)}" alt="" loading="lazy">` : ''}
      <span class="ev-body"><span class="ev-src">${esc(r.source)}</span><strong>${esc(r.title)}</strong>${r.sub ? `<span class="ev-sub">${esc(r.sub)}</span>` : ''}</span>
      <span class="ev-price">${r.usd != null ? fmtMoney(r.usd) : esc(r.amountText || '')}</span>`;
    return r.url ? `<a class="ev-row" href="${esc(r.url)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="ev-row">${inner}</div>`;
  };
  return `<div class="card ev-card">
    <div class="carousel-head"><h3>${t('ev_title')}</h3><span>${ev.checked.length ? esc(ev.checked.join(', ')) : ''}</span></div>
    ${ev.rows.length ? `<div class="ev-list">${ev.rows.map(row).join('')}</div>` : ''}
    ${!priced ? `<p class="ev-note">${t('ev_none')}</p>` : ''}
    ${m ? `<div class="ev-sum"><span>${m.n === 1 ? t('ev_match') : t('ev_range')} <b>${m.n === 1 ? fmtMoney(m.mid) : fmtMoney(m.low) + ' – ' + fmtMoney(m.high)}</b></span>
      <button class="btn-ghost ev-use" type="button" data-ev-use="${m.mid}">${t('ev_use')}</button></div>` : ''}
    ${priced && !m ? `<p class="ev-note">${t(evKind(d) === 'trading_card' ? 'ev_ambiguous' : 'ev_context')}</p>` : ''}
    ${ev.failed && ev.failed.length ? `<p class="ev-note">${t('ev_failed')} ${esc(ev.failed.join(', '))}</p>` : ''}
    ${evKind(d) === 'artwork' && d.artist ? `<div class="ev-links"><span>${t('ev_lookup')}</span>${artLinks(d.artist).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>` : ''}
  </div>`;
}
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
