/* Valuater: Explore, the row of categories on Home. Loaded after Home has painted.
   Uses market.js (mkJson, pokemonRow, evMonth) and app.js (t, esc, load, save, fmtShort, settings, fx, showView). */
Object.assign(I18N.en, {
  ex_updated: 'Updated', ex_ill: 'Illustration', ex_artist: 'Artist', ex_creator: 'Creator', ex_same: 'Same artist', ex_brand: 'Same brand', ex_est: 'AI estimate', ex_ask: 'Ask about {c}', ex_ask_q: 'I am looking at {c}. What should I check before buying or selling?',
  ex_failed: 'These prices did not load.', ex_offline: 'You are offline. These prices need a connection.', ex_retry: 'Try again', ex_credits: 'Picture credits',
  ex_note_live: 'Market prices from {s}. Tap a card for its source.', ex_note_sold: 'The highest prices paid at auction in this period. Tap one for its lot page. Data: {src}.',
  ex_note_est: 'AI estimates by {by} for the condition shown, not sale prices. Tap one to compare with sold listings on eBay.', ex_note_ill: 'No picture here shows the exact item priced; the label on each says what it does show. {credits}.',
  ex_pokemon: 'Pokémon', ex_magic: 'Magic', ex_yugioh: 'Yu-Gi-Oh!', ex_lorcana: 'Lorcana', ex_onepiece: 'One Piece', ex_paintings: 'Paintings', ex_prints: 'Prints', ex_photographs: 'Photographs', ex_sculpture: 'Sculpture',
  ex_watches: 'Watches', ex_handbags: 'Handbags', ex_jewellery: 'Jewellery', ex_whisky: 'Whisky', ex_sneakers: 'Sneakers', ex_coins: 'Coins', ex_comics: 'Comics', ex_lego: 'LEGO', ex_vinyl: 'Vinyl records',
});
Object.assign(I18N.hi, {
  ex_updated: 'अपडेट', ex_ill: 'उदाहरण चित्र', ex_artist: 'कलाकार', ex_creator: 'रचयिता', ex_same: 'वही कलाकार', ex_brand: 'वही ब्रांड', ex_est: 'AI अनुमान', ex_ask: '{c} के बारे में पूछें', ex_ask_q: 'मैं {c} देख रहा हूँ। खरीदने या बेचने से पहले क्या जाँचना चाहिए?',
  ex_failed: 'ये मूल्य लोड नहीं हुए।', ex_offline: 'आप ऑफ़लाइन हैं। इन मूल्यों के लिए कनेक्शन चाहिए।', ex_retry: 'फिर कोशिश करें', ex_credits: 'चित्रों का श्रेय',
  ex_note_live: '{s} से बाज़ार मूल्य। स्रोत के लिए कार्ड पर टैप करें।', ex_note_sold: 'इस अवधि में नीलामी में मिले सबसे ऊँचे मूल्य। लॉट का पेज देखने के लिए टैप करें। डेटा: {src}।',
  ex_note_est: '{by} के AI अनुमान, दिखाई गई हालत के लिए। ये बिक्री मूल्य नहीं हैं। eBay पर बिकी चीज़ों से मिलाने के लिए टैप करें।', ex_note_ill: 'कोई भी चित्र उसी चीज़ का नहीं है जिसका मूल्य दिया है। हर चित्र पर लिखा है कि वह क्या दिखाता है। {credits}।',
  ex_pokemon: 'पोकेमॉन', ex_magic: 'मैजिक', ex_yugioh: 'यू-गी-ओह!', ex_lorcana: 'लोरकाना', ex_onepiece: 'वन पीस', ex_paintings: 'चित्रकला', ex_prints: 'प्रिंट', ex_photographs: 'फ़ोटोग्राफ़', ex_sculpture: 'मूर्तिकला',
  ex_watches: 'घड़ियाँ', ex_handbags: 'हैंडबैग', ex_jewellery: 'आभूषण', ex_whisky: 'व्हिस्की', ex_sneakers: 'स्नीकर', ex_coins: 'सिक्के', ex_comics: 'कॉमिक्स', ex_lego: 'LEGO', ex_vinyl: 'विनाइल रिकॉर्ड',
});

/* Categories of collectibles, each with priced, sourced items.
   A category has one kind of source, and says which:
   live  card prices from a public API, fetched when the category is opened and kept for a day
   sold  the highest auction prices in data/lots/top.json (made by scripts/build-explore.mjs)
   est   AI estimates in data/explore.json, marked as estimates, each linked to sold listings to check it against */
const EX_POKEMON = ['base1-4', 'swsh7-215', 'neo1-9', 'neo3-65', 'base5-4', 'sv03.5-199', 'base1-2', 'base1-15', 'base1-10', 'base1-58'];
const EX_MAGIC = ['Black Lotus', 'Time Walk', 'Ancestral Recall', "Mishra's Workshop", 'The Tabernacle at Pendrell Vale', "Gaea's Cradle", 'Underground Sea', "Lion's Eye Diamond", 'The One Ring', 'Force of Will', 'Mana Crypt'];
const EX_YUGIOH = ['Blue-Eyes White Dragon', 'Dark Magician', 'Red-Eyes Black Dragon', 'Exodia the Forbidden One', 'Dark Magician Girl', 'Blue-Eyes Ultimate Dragon', 'The Winged Dragon of Ra', 'Slifer the Sky Dragon', 'Obelisk the Tormentor', 'Monster Reborn'];
const EX_ONEPIECE = ['OP09-118', 'OP05-119', 'OP07-051', 'OP09-119', 'OP09-004', 'OP01-120', 'OP05-069', 'OP01-001'];
const exItem = (name, sub, usd, url, img, label) => ({ name, sub, usd: +usd, url, img, label });
const EX_TTL = 24 * 60 * 60 * 1000; // these sources price once a day and ask to be called sparingly
const EX_LIVE = {
  pokemon: async () => (await Promise.all(EX_POKEMON.map(id => pokemonRow(id, true).catch(() => null)))).filter(Boolean)
    .map(r => exItem(r.title, r.setName, r.usd, r.url, r.img)),
  magic: async () => {
    const j = await mkJson('https://api.scryfall.com/cards/search?order=usd&dir=desc&q=' + enc('(' + EX_MAGIC.map(n => `!"${n}"`).join(' or ') + ') usd>0'));
    return ((j && j.data) || []).filter(c => c.image_uris && EX_MAGIC.includes(c.name)).map(c => exItem(c.name, c.set_name, c.prices.usd, c.scryfall_uri, c.image_uris.small));
  },
  yugioh: async () => { // a card has many printings: the dearest one is shown, with its set and rarity. No pictures: YGOPRODeck asks that its images are not linked to
    const j = await mkJson('https://db.ygoprodeck.com/api/v7/cardinfo.php?name=' + enc(EX_YUGIOH.join('|')));
    return ((j && j.data) || []).map(c => {
      const best = (c.card_sets || []).map(x => ({ ...x, usd: parseFloat(x.set_price) })).filter(x => x.usd >= 1).sort((a, b) => b.usd - a.usd)[0];
      return best && exItem(c.name, best.set_name, best.usd, 'https://ygoprodeck.com/card/?search=' + c.id, '', best.set_rarity);
    }).filter(Boolean);
  },
  lorcana: async () => {
    const j = await mkJson('https://api.lorcast.com/v0/cards/search?unique=prints&q=' + enc('rarity:enchanted set:1'));
    return ((j && j.results) || []).filter(c => c.prices && (c.prices.usd || c.prices.usd_foil)).map(c => exItem([c.name, c.version].filter(Boolean).join(', '), c.set && c.set.name,
      c.prices.usd || c.prices.usd_foil, c.tcgplayer_id ? 'https://www.tcgplayer.com/product/' + c.tcgplayer_id : 'https://lorcast.com', c.image_uris && c.image_uris.digital && c.image_uris.digital.small));
  },
  onepiece: async () => (await Promise.all(EX_ONEPIECE.map(id => mkJson(`https://optcgapi.com/api/sets/card/${id}/`).catch(() => null)))).map(list => {
    const c = (Array.isArray(list) ? list : []).filter(x => x.market_price > 0 && x.card_image).sort((a, b) => b.market_price - a.market_price)[0];
    return c && exItem(c.card_name, c.set_name, c.market_price, 'https://www.tcgplayer.com/search/one-piece-card-game/product?q=' + enc(c.card_name), c.card_image);
  }).filter(Boolean),
};
const EXPLORE = [
  { id: 'pokemon', src: 'TCGdex' }, { id: 'magic', src: 'Scryfall' }, { id: 'yugioh', src: 'YGOPRODeck' }, { id: 'lorcana', src: 'Lorcast' }, { id: 'onepiece', src: 'OPTCG API' },
  { id: 'paintings', sold: 'painting' }, { id: 'prints', sold: 'print' }, { id: 'photographs', sold: 'photo' }, { id: 'sculpture', sold: 'sculpture' },
  { id: 'watches', sold: 'watch' }, { id: 'handbags', sold: 'bag' }, { id: 'jewellery', sold: 'jewellery' }, { id: 'whisky', sold: 'whisky' },
  { id: 'sneakers', est: 1 }, { id: 'coins', est: 1 }, { id: 'comics', est: 1 }, { id: 'lego', est: 1 }, { id: 'vinyl', est: 1 },
];
const EX_LAST = 'pl_ex_cat', exKey = id => 'pl_ex_' + id;
let exCat = '', exTurn = 0, exDrawn = '', exFiles = null, exNoLots = false;

/* The two data files, read once. top is null when the sold lots were removed from this copy of the app. */
function exStatic() {
  return exFiles || (exFiles = Promise.all([mkJson('data/lots/top.json' + ASSET_V), mkJson('data/explore.json' + ASSET_V)])
    .then(([top, more]) => ({ top, more: more || {} }), e => { exFiles = null; throw e; }));
}
/* Some houses print a lot title in capitals. Shown in ordinary case; the lot page keeps the house's own. */
const exCase = s => /[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s("'-])([a-z\u00e0-\u00ff])/g, (m, a, b) => a + b.toUpperCase());
const EX_FIND = { vinyl: ' vinyl LP', comics: ' comic', coins: ' coin' }; // added to the sold-listings search
/* What a picture shows, by its k in explore.json. Without one it is the work or the model itself. */
const EX_SHOWS = { a: 'ex_artist', c: 'ex_creator', m: 'ex_same', b: 'ex_brand' };
const exPic = (more, name) => { const p = (more.pictures || {})[name]; return p ? { img: p.img, alt: name, pos: p.pos, tag: EX_SHOWS[p.k] || 'ex_ill' } : {}; };
/* The picture for a lot: the work or model named in its title, else the next picture kept for its maker. */
function exSold(kind, { top, more }) {
  const keys = Object.entries(more.lot_pictures || {}), makers = more.maker_pictures || {}, turn = {};
  return ((top && top.kinds[kind]) || []).map(r => {
    const [maker, title, , , , , , cur, price, , , date, house, url] = r, rate = cur === 'USD' ? 1 : top._.fx[cur];
    let pic = (keys.find(([k]) => title.includes(k)) || [])[1];
    if (!pic && makers[maker]) { turn[maker] = turn[maker] || 0; pic = makers[maker][turn[maker]++ % makers[maker].length]; }
    return { name: exCase(title), sub: `${house}, ${evMonth(date, true)}`, usd: price / rate, url, label: maker, ...exPic(more, pic) };
  }).filter(it => it.usd > 0);
}
function exEst(id, { more }) {
  return (((more.estimates || {}).kinds || {})[id] || []).map(([name, detail, cond, usd, pic]) => ({
    name, sub: cond, usd, label: detail.split(',')[0], est: true, ...exPic(more, pic),
    url: 'https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + enc(name + (EX_FIND[id] || '')),
  }));
}
function exCardHtml(it, cards) {
  const media = it.tag
    ? `<div class="sim-img"><img src="${esc(it.img)}" alt="${esc(it.alt)}" data-label="${esc(it.label || it.name)}" loading="lazy" decoding="async"${it.pos ? ` style="object-position:${esc(it.pos)}"` : ''}${it.tag === 'ex_artist' || it.tag === 'ex_creator' ? ' class="ex-face"' : ''}><span class="ex-tag">${t(it.tag)}</span></div>`
    : it.img ? `<div class="sim-img" style="background-image:url(&quot;${esc(it.img)}&quot;)"></div>`
    : `<div class="sim-img ex-label"><span>${esc(it.label || it.name)}</span></div>`;
  return `<a class="sim-card mk-card${cards ? '' : ' ex-item'}" href="${esc(it.url)}" target="_blank" rel="noopener">${media}
    <div class="sim-body"><strong>${esc(it.name)}</strong><span class="sim-brand">${esc(it.sub || '')}</span>
    <span class="sim-price">${fmtShort(it.usd)}</span>${it.est ? `<span class="ex-est">${t('ex_est')}</span>` : ''}</div></a>`;
}
/* items: a list, null while loading, or false when they could not be had */
function exPaint(cat, items, info = {}) {
  const row = $('exRow'), name = t('ex_' + cat.id);
  row.classList.toggle('ex-cards', !!cat.src);
  row.scrollLeft = 0;
  row.innerHTML = items ? items.slice(0, 12).map(it => exCardHtml(it, !!cat.src)).join('')
    : items === null ? '<div class="sim-card ex-skel" aria-hidden="true"><div class="sim-img"></div></div>'.repeat(4)
    : `<div class="ex-fail"><p>${t(navigator.onLine === false ? 'ex_offline' : 'ex_failed')}</p><button class="btn btn-ghost btn-sm" type="button" data-ex-retry>${t('ex_retry')}</button></div>`;
  const link = (text, url) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  $('exWhen').textContent = !items ? '' : cat.src ? `${t('ex_updated')} ${new Date(info.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : cat.sold ? `${evMonth(info.from)} – ${evMonth(info.to, true)}` : evMonth(info.when + '-01', true);
  $('exNote').innerHTML = !items ? '' : (cat.src ? t('ex_note_live').replace('{s}', esc(cat.src))
    : cat.sold ? t('ex_note_sold').replace('{src}', link('PandorLabs', 'https://huggingface.co/datasets/pandorlabs/art-auction-results') + ', ' + link('CC BY-NC-ND 4.0', 'https://creativecommons.org/licenses/by-nc-nd/4.0/'))
    : t('ex_note_est').replace('{by}', esc(info.by)))
    + (items.some(it => it.tag) ? ' ' + t('ex_note_ill').replace('{credits}', link(t('ex_credits'), 'https://github.com/heysuryansh/valuater/blob/main/public/data/README.md#pictures')) : '');
  $('exAskBtn').textContent = t('ex_ask').replace('{c}', name);
}
async function exShow() {
  const cat = EXPLORE.find(c => c.id === exCat), turn = ++exTurn;
  let items = null, info = {};
  try {
    if (cat.src) {
      const kept = load(exKey(cat.id), null);
      if (kept && kept.items && kept.items.length) { items = kept.items; info.ts = kept.ts; }
      if ((!kept || Date.now() - kept.ts > EX_TTL) && navigator.onLine !== false) {
        if (!items) exPaint(cat, null);
        const got = (await EX_LIVE[cat.id]().catch(() => [])).filter(it => it.usd > 0 && (it.img || it.label)).sort((a, b) => b.usd - a.usd);
        if (got.length >= 4) { items = got; info.ts = Date.now(); save(exKey(cat.id), { ts: info.ts, items }); }
      }
    } else {
      if (!exFiles) exPaint(cat, null);
      const files = await exStatic();
      if (cat.sold && !files.top) { // this copy of the app carries no sold lots: those categories go
        if (turn !== exTurn) return;
        exNoLots = true; exDrawn = '';
        return drawExplore();
      }
      items = cat.sold ? exSold(cat.sold, files) : exEst(cat.id, files);
      info = cat.sold ? files.top._ : (files.more.estimates || {});
    }
  } catch { items = null; }
  if (turn === exTurn) exPaint(cat, items && items.length ? items : false, info);
}
function drawExplore() {
  const cats = EXPLORE.filter(c => !(exNoLots && c.sold));
  if (!exCat) exCat = load(EX_LAST, '');
  if (!cats.some(c => c.id === exCat)) exCat = cats[0].id;
  const now = [exCat, settings.lang, settings.currency, fx.rate, exNoLots].join('|');
  if (now === exDrawn) return; // Home is drawn again after every scan: leave the row and its scroll position alone
  exDrawn = now;
  const chips = $('exChips'), at = chips.scrollLeft;
  chips.innerHTML = cats.map((c, i) => `<button class="cat-chip${i && (!!c.sold !== !!cats[i - 1].sold || !!c.est !== !!cats[i - 1].est) ? ' ex-gap' : ''}" data-ex="${c.id}" role="radio" aria-checked="${c.id === exCat}" type="button">${t('ex_' + c.id)}</button>`).join('');
  chips.scrollLeft = at;
  exShow();
}
document.addEventListener('click', e => {
  const chip = e.target.closest('[data-ex]');
  if (chip) { exCat = chip.dataset.ex; save(EX_LAST, exCat); drawExplore(); chip.scrollIntoView && $('exChips').querySelector('[aria-checked="true"]').scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
  if (e.target.closest('[data-ex-retry]')) return exShow();
  if (e.target.closest('#exScanBtn')) return showView('scanView');
  if (e.target.closest('#exAskBtn')) { // the question is put in the box, not sent: asking is the user's step
    showView('chatView');
    const box = $('chatInput');
    box.value = t('ex_ask_q').replace('{c}', t('ex_' + exCat));
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
  }
});
/* A picture that does not load is asked for once more, then gives way to a card with the maker's name. */
document.addEventListener('error', e => {
  const img = e.target;
  if (!img.matches || !img.matches('#exRow img')) return;
  if (!img.dataset.again) { img.dataset.again = 1; return void setTimeout(() => { img.src = img.src; }, 1500); }
  const box = img.parentElement;
  box.classList.add('ex-label');
  box.innerHTML = `<span>${esc(img.dataset.label)}</span>`;
}, true);
