/* Sale prices from named public sources, matched to a scanned item. Loaded on the first scan, not with the page.

   1. Sold lots by maker.
   data/lots holds an excerpt of "Art and Collectibles Auction Results" by PandorLabs (pandorlabs.com), CC BY-NC-ND 4.0,
   with its values as published (scripts/build-lots.py). Sorting lots into kinds happens here, on the device. */
const LOT_SHARDS = 64;
const foldText = s => String(s ?? '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").toLowerCase();
const nameWords = s => foldText(s).replace(/'/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
const NAME_SUFFIX = new Set(['ii', 'iii', 'iv', 'jr', 'sr', 'elder', 'younger', 'ancien', 'jeune', 'fils', 'pere', 'aine']);
const lotShard = w => { let h = 5381; for (const ch of w) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return h % LOT_SHARDS; };

/* "Syed" and "Sayed": one letter apart, but not in the last letter, which is what tells Paul from Paula. */
function nearWord(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  if (a.length < 4 || b.length - a.length > 1 || a[a.length - 1] !== b[b.length - 1]) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + (a.length === b.length ? 1 : 0)) === b.slice(i + 1);
}
/* Two spellings of one name: the same last word, and first names that agree, are initials, or (loose) are a letter apart. */
function samePerson(a, b, loose) {
  if (a.join(' ') === b.join(' ')) return true;
  if (a.filter(x => NAME_SUFFIX.has(x)).join() !== b.filter(x => NAME_SUFFIX.has(x)).join()) return false;
  a = a.filter(x => !NAME_SUFFIX.has(x)); b = b.filter(x => !NAME_SUFFIX.has(x));
  if (a.length < 2 || b.length < 2 || a[a.length - 1] !== b[b.length - 1]) return false;
  const fit = (x, y) => x === y || (x.length === 1 && y[0] === x) || (y.length === 1 && x[0] === y) || (loose && nearWord(x, y));
  const [s, l] = [a.slice(0, -1), b.slice(0, -1)].sort((x, y) => x.length - y.length);
  return fit(s[0], l[0]) && s.slice(1).every(x => l.slice(1).some(y => fit(x, y)));
}
const lotFiles = new Map();
const lotFile = w => {
  const i = lotShard(w);
  if (!lotFiles.has(i)) lotFiles.set(i, mkJson('data/lots/' + i + '.json' + ASSET_V).catch(e => { lotFiles.delete(i); throw e; }));
  return lotFiles.get(i);
};
/* Houses of watches, bags, glass and whisky that data/lots files under their own name (BRANDS in scripts/build-lots.py) */
const HOUSES = /\b(?:patek philippe|audemars piguet|vacheron constantin|jaeger[- ]lecoultre|tag heuer|grand seiko|rolex|tudor|omega|breitling|longines|iwc|panerai|hublot|zenith|blancpain|breguet|richard mille|franck muller|chopard|piaget|seiko|universal geneve|swatch|hermes|louis vuitton|chanel|dior|gucci|goyard|prada|cartier|van cleef|boucheron|bulgari|tiffany|mikimoto|faberge|georg jensen|lalique|baccarat|daum|meissen|sevres|wedgwood|royal copenhagen|leica|montblanc|macallan|yamazaki|hibiki|karuizawa|hanyu|springbank|bowmore|dalmore|ardbeg|lagavulin|glenfiddich|glenlivet|highland park|port ellen|glenfarclas|balvenie)\b/;
const HOUSE_NAME = { dior: 'christian dior', tiffany: 'tiffany co', 'van cleef': 'van cleef arpels' };
/* The maker's entry, or null. "Husain", "M. F. Husain" and "Maqbool Fida Husain" all find the same one. */
async function findMaker(name, house) {
  const w = nameWords(name).filter((x, i) => i || x !== 'the');
  const core = w.filter(x => !NAME_SUFFIX.has(x));
  if (!core.length || /^(unknown|unidentified|anonymous|various|attributed)/.test(w[0])) return null;
  const from = (f, p) => p && { ...p, _: f._ };
  const last = core[core.length - 1], file = await lotFile(last);
  if (!file) return null;
  if (house) return from(file, file.a.find(p => p.b && p.k[0].startsWith(core.join(' '))));
  const count = p => Object.values(p.l).reduce((n, l) => n + l.length, 0);
  const most = list => list.sort((a, b) => count(b) - count(a))[0] || null;
  const some = test => file.a.filter(p => !p.b && p.k.some(k => test(k.split(' '))));
  let hit = most(file.a.filter(p => !p.b && p.k.includes(w.join(' '))));
  if (!hit && core.length === 1) { // a surname alone counts only when one maker clearly owns it
    const same = some(k => k[k.length - 1] === last && k.length > 1), top = most(same);
    if (top && same.every(p => p === top || count(p) * 5 <= count(top))) hit = top;
  }
  if (!hit) hit = most(some(k => samePerson(k, w)));
  if (!hit) { const near = some(k => samePerson(k, w, true)); if (near.length === 1) hit = near[0]; }
  if (hit && hit.see) { const f = await lotFile(hit.see.split(' ').pop()); return from(f, f.a.find(p => p.k.includes(hit.see))); }
  if (!hit && core.length > 1) { // artists listed by one name only, such as Zarina
    const f = await lotFile(core[0]);
    return from(f, f && f.a.find(p => !p.b && p.k.includes(core[0])));
  }
  return from(file, hit);
}

/* What an object is, from words in a medium, title or category. The first pattern that matches wins. */
const KINDS = [
  ['photo', /gelatin silver|chromogenic|c-print|cibachrome|polaroid|albumen|platinum print|carbon print|silver print|photograph|tirage|dye transfer|daguerreotype|dye destruction|argentique|cyanotype|salt print/],
  ['print', /lithograph|screen-?print|silkscreen|serigraph|etching|aquatint|drypoint|woodcut|wood-?block|linocut|engraving|offset|giclee|pochoir|mezzotint|carborundum|\bprint(?:s|ed in colou?rs)?\b|eau-forte|eaux-fortes|gravure|bois grave|estampe|pointe seche|heliogravure|archival pigment|monotype|affiche|\bposter\b|burin|collotype|radierung|holzschnitt|siebdruck/],
  ['sculpture', /\bbronze|marble|terracotta|terre cuite|ceramic|ceramique|earthenware|stoneware|porcelain|porcelaine|\bgres\b|faience|\bplaster|platre|fibreglass|fiberglass|\bresin|polyester|carved|sculpture|\bsteel|\bacier|\bbrass|\blaiton|\biron\b|\bfer\b|aluminium|aluminum|\bglass\b|\bverre\b|\bneon|cast vinyl|painted wood|marbre|patine|alabaster|\bstone\b|\bpierre\b|\bgold\b|\bsilver\b|\bargent\b|\bor\b|platinum|mobile|enamel(?:led)? (?:metal|on copper)|tapestr|tapisserie|\bwool\b|\blaine\b|\boak\b|\bchene\b|teak|rosewood|palissandre|walnut|noyer|mahogany|acajou|plywood|leather|\bcuir\b|travertin|cristal|crystal|lacquer|laque/],
  ['painting', /\boil\b|\bhuile\b|acrylic|acrylique|tempera|\bon canvas|sur toile|on panel|sur panneau|on board|on masonite|\benamel\b|household gloss|\bcanvas\b|\btoile\b|encaustic|\boel\b|\bol auf|spray ?paint|\bisorel\b|on wood|mixed media on (?:canvas|board|panel)|technique mixte sur (?:toile|panneau)/],
  ['paper', /watercolou?r|aquarelle|gouache|\bink\b|\bencre|\bpencil|crayon|charcoal|fusain|\bpastel|graphite|\bchalk|\bpen\b|ballpoint|felt-tip|feutre|drawing|dessin|sur papier|on paper|\bcollage|sanguine|lavis|\bwash\b|on card|marker|plume|mine de plomb/],
];
// "acrylic and silkscreen ink on canvas" is a Warhol painting, not a print
const INKED = /(?:silk-?screen ink|acrylic|\boil\b|spray paint|polymer paint)[^.;]*\b(?:canvas|linen|panel)\b/, PRINTED = /lithograph|giclee|print(?:ed)? in|digital print|offset|poster|linen-backed/;
const wordKind = s => (INKED.test(s) && !PRINTED.test(s) ? 'painting' : (KINDS.find(([, re]) => re.test(s)) || [''])[0]);
const PAPER = /\b(?:on|sur) (?:\w+ ){0,3}?(?:paper|papier|card)\b/, LAID = /laid (?:down )?on (?:canvas|board|panel)|maroufle/;
function mediumKind(m) { // paint on paper is a work on paper; oil on paper laid on canvas is a painting
  const k = wordKind(m);
  return PAPER.test(m) && k !== 'photo' && k !== 'print' && !LAID.test(m) ? 'paper' : k;
}
const AFTER = /\b(?:after|d.apres)\b/;
const UKIYOE = /\b(?:hiroshige|hokusai|utamaro|kuniyoshi|kunisada|toyokuni|yoshitoshi|sharaku|harunobu|eisen|kunichika|hasui|shinsui|koson)\b/;
function lotKind(raw, l, cats) {
  if (AFTER.test(foldText(raw))) return 'after';
  const m = foldText(l[1]), c = foldText(cats[l[2]]);
  return (m && mediumKind(m)) || (UKIYOE.test(foldText(raw)) && !/scroll/.test(m) ? 'print' : '')
    || (/print|estampe|multiple/.test(c) && !/photo/.test(c) ? 'print' : /photo/.test(c) && !/print/.test(c) ? 'photo' : '')
    || wordKind(foldText(l[0])) || (l[5] ? 'sculpture' : '');
}
function scanKind(d) {
  if (d.art_form === 'reproduction') return 'after';
  const k = mediumKind(foldText(d.medium));
  return d.art_form === 'limited_edition_print' && k !== 'photo' && k !== 'sculpture' ? 'print' : k;
}

const COMMON_WORDS = new Set('untitled the and with from pour dans avec sans titre les des une for signed print prints poster painting artwork watch watches wristwatch automatic stainless steel gold yellow rose white black blue brown green red bag handbag bottle year old edition limited series vintage model classic ref reference women men large small medium leather strap dial case 18k 14k single malt scotch whisky plate portfolio one two three four five'.split(' '));
const keyWords = s => [...new Set(foldText(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => (w.length > 2 || /^\d\d$/.test(w)) && !COMMON_WORDS.has(w)))];
/* The names inside a title, as lists of words: "Kanagawa oki nami ura (La Grande Vague de Kanagawa)" holds two,
   "Grevy's Zebra, from Endangered Species (F. & S. 300)" one: catalogue numbers, series and plates are not names. */
const titleNames = s => {
  const [main, ...inside] = foldText(s).split(/[()\[\]]/)
    .map((x, i) => (i && /\d|^\s*(?:planche|plate|pl\.|from|de la|recto|verso)\b/.test(x) ? [] : keyWords(x.replace(/,? (?:from|de la serie|plate|pl\.) .*/, ' ').replace(/\b\d{4}\b/g, ' '))));
  return [main, ...inside.filter(x => x.length > 1 || !main.length)].filter(x => x.length);
};
const quantile = (v, q) => { const p = (v.length - 1) * q, i = Math.floor(p); return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (p - i); };

// several things sold as one lot say nothing about the price of one
const SEVERAL = /\((?:[2-9]|\d\d) ?x ?\d|\((?:[2-9]|\d\d)\)\s*$|\b(?:set|group|lot|pair|suite|collection|ensemble|portfolio|album) (?:of|de)\b|\b(?:two|three|four|five|six|seven|eight|nine|ten|twelve|deux|trois|quatre|cinq)\b.{0,24}\b(?:works|prints|posters|pieces|watches|bottles|estampes|lithograph\w*|etchings|drawings|oeuvres|bowls|plates|vases|chairs|volumes)\b|\bcomplete (?:set|portfolio|book)\b/;
const NO_TITLE = /^(?:|.{0,14}\d{4}|.*\b(?:century|siecle|period|epoque)\b.*)$/; // the house gave a date where a title belongs

/* Sales to set beside the scan. Art: the same maker and the same kind of object, the same title first.
   Watches, bags, bottles: lots that name the same model. A word counts for more the fewer of the maker's lots use it,
   so "Submariner" finds the watch and "date" alone does not. */
function likeLots(maker, d) {
  const { fx, cats, houses, from, to } = maker._;
  const own = new Set(keyWords([maker.n, d.artist, d.brand].join(' ')));
  // every name the work goes by: catalogues give it in English, in French or in the original language
  const names = (maker.b ? [keyWords([d.name, d.variant, d.model_number].join(' '))] : [d.work_title || d.name, ...(d.other_titles || [])].flatMap(titleNames))
    .map(x => x.filter(w => !own.has(w))).filter(x => x.length);
  const all = Object.entries(maker.l).flatMap(([raw, ls]) => ls.map(l => {
    const rate = l[6] === 'USD' ? 1 : fx[l[6]],
      several = SEVERAL.test(foldText(l[0]).trim()) || SEVERAL.test(foldText(l[1]).trim());
    if (!rate || several) return null;
    return { l, usd: l[7] / rate, kind: maker.b ? '' : lotKind(raw, l, cats), words: new Set(keyWords(l[0])) };
  })).filter(Boolean);
  const weight = {};
  for (const w of new Set(names.flat())) { const n = all.filter(x => x.words.has(w)).length; if (n) weight[w] = Math.log(1 + all.length / n); }
  const RARE = Math.log(1 + 1 / .07), sum = ws => ws.reduce((n, w) => n + (weight[w] || 0), 0);
  // a title is the same when each holds most of the other's words, and one of them is rare for this maker
  const sameName = (name, title) => {
    const hits = name.filter(w => title.includes(w));
    return hits.length > title.length * .5 && hits.some(w => weight[w] >= RARE) && sum(hits) >= sum(name) * .5 && name.filter(w => weight[w]).length >= name.length * .5;
  };
  for (const x of all) {
    x.score = Math.max(0, ...names.map(name => sum(name.filter(w => x.words.has(w))) / (sum(name) || 1)));
    x.same = maker.b ? x.score >= .5 : names.length > 0 && titleNames(x.l[0]).some(title => names.some(name => sameName(name, title)));
  }
  let kind = maker.b ? '' : scanKind(d), other = false;
  let pool = all.filter(x => maker.b ? x.same : kind ? x.kind === kind : x.kind !== 'after');
  // an original with no sale of its own kind: the maker's other works are context, and do not move the estimate
  if (!pool.length && kind && d.art_form === 'original') { pool = all.filter(x => x.kind !== 'after'); kind = ''; other = true; }
  if (!pool.length) return null;
  pool.sort((a, b) => b.same - a.same || (a.same ? b.score - a.score : 0) || NO_TITLE.test(foldText(a.l[0])) - NO_TITLE.test(foldText(b.l[0])) || b.l[10].localeCompare(a.l[10]) || b.usd - a.usd);
  const sorted = list => list.map(x => x.usd).sort((a, b) => a - b), v = sorted(pool), same = maker.b ? [] : sorted(pool.filter(x => x.same));
  const cut = Math.floor(v.length * .15); // the odd very low and very high sale
  return {
    maker: maker.n, house: !!maker.b, kind, other, n: v.length, from, to, mid: Math.round(quantile(v, .5)),
    most: [v[cut], v[v.length - 1 - cut]].map(Math.round), inside: v.length - 2 * cut, // so many of the n sold between these two
    same: same.length ? Math.round(quantile(same, .5)) : null, sameN: same.length, // median of the same title, and how many
    prices: (v.length > 48 ? Array.from({ length: 48 }, (_, i) => quantile(v, i / 47)) : v).map(Math.round),
    rows: pool.slice(0, 6).map(({ l, usd, same }) => ({
      title: l[0], medium: l[1], size: l[3] && l[4] ? `${l[3]} × ${l[4]} cm` : '', cur: l[6], price: l[7], date: l[10], house: houses[l[11]][0], url: houses[l[11]][1] + l[12], usd: Math.round(usd), same: !maker.b && !!same,
    })),
  };
}
async function soldFor(d) {
  const art = evKind(d) === 'artwork';
  const name = art ? d.artist : (foldText([d.brand, d.name].join(' ')).match(HOUSES) || [])[0];
  const maker = name && await findMaker(art ? name : HOUSE_NAME[name] || name, !art);
  return maker ? likeLots(maker, d) : null;
}
/* The estimate, moved toward those prices. The weights and ranges come from a test on lots whose sale price was known
   and hidden from the estimate (README, "How good is the estimate"). The AI knows how a work ranks but not what an
   artist sells for, so the sold prices lead. The exception: a high figure far above them, with no sale of the same
   title to settle it. That is how the AI marks a famous or major work, and there it was closer more often than not. */
function priceFromSales(d, s) {
  const known = s.house || (s.kind && /^(original|limited_edition_print)$/.test(d.art_form || ''));
  if (!known || (s.n < 2 && !s.same)) return null;
  const sold = s.same || s.mid, ai = d.est_value_usd > 0 ? d.est_value_usd : 0;
  const major = !s.house && !s.same && ai >= 25000 && ai >= 5 * sold;
  const w = !ai ? 1 : s.house ? .5 : major ? .25 : .75, k = major ? 3 : 2;
  const est = Math.exp(w * Math.log(sold) + (1 - w) * Math.log(ai || 1));
  return { est, low: est / k, high: est * k, major };
}

/* 2. Sale sentences in the artist's own Wikipedia article (text CC BY-SA 4.0), shown as written and linked. */
const wiki = params => mkJson('https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&' + new URLSearchParams(params));
const MONEY = (() => {
  const num = '\\d[\\d,]*(?:\\.\\d+)?', many = '(?:million|billion|crores?|lakhs?|lacs?|thousand|mn|bn|m|k|cr)';
  const sign = '(?:US ?\\$|HK\\$|A\\$|AU\\$|CA\\$|C\\$|S\\$|\\$|£|€|₹|¥|(?:USD|HKD|GBP|EUR|INR|CHF|RMB)\\s?|Rs\\.?\\s?)';
  const word = '(?:US dollars|Hong Kong dollars|dollars|pounds sterling|pounds|euros|(?:Indian )?rupees|Swiss francs|HKD|USD|GBP|EUR|INR|CHF)';
  return `(?:${sign}\\s?${num}(?:\\s{0,2}${many}\\b)?|${num}\\s(?:${many}\\s)?${word}\\b)`;
})();
const SOLD_FOR = new RegExp('\\b(?:re-?sold|sold|auctioned|fetch(?:ed|ing)|reali[sz]ed|went for|bought|purchased|acquired|achieved|brought|changed hands|hammered|knocked down|sale (?:of|at)|auction record|record price|world record|highest price)\\b([^;]{0,150}?)(' + MONEY + ')', 'i');
const NOT_A_SALE = /\b(copies|box office|grossed|salary|damages|fined|lawsuit|sued|tickets|ransom|net worth|scholarship|worth of|expected to (?:sell|fetch|reach|bring)|house|mansion|apartment|penthouse|residence|villa|real estate|property|sq ?ft|square (?:feet|foot)|per year|annual(?:ly)?|commission(?:ed)?|works? (?:were|was) selling for)\b/i;
const NOT_PAID = /\b(estimate|estimated|expected|asking|to raise|insured|valued at|budget|prize|grant|debt|tax|rent|reserve)\b/i;
function saleSentences(text) {
  const out = []; let skip = false;
  for (const line of text.replace(/\b(Rs|No|St|Mr|Mrs|Dr|Jr|Sr|vs|c|ca|approx|[A-Z])\.\s/g, '$1\u2024 ').split('\n')) {
    const h = line.match(/^=+\s*(.+?)\s*=+$/);
    if (h) { skip = /^(references|notes|further reading|external links|bibliography|sources|see also)$/i.test(h[1]); continue; }
    if (skip) continue;
    let year = 0;
    for (let s of line.replace(/([.!?]["”’)]?)\s+(?=[A-Z"“‘([])/g, '$1\n').split('\n')) {
      s = s.replace(/\u2024/g, '.').trim();
      const years = [...s.matchAll(/\b(19[89]\d|20[0-3]\d)\b/g)].map(m => +m[1]), m = s.match(SOLD_FOR);
      if (m && s.length <= 420 && !NOT_A_SALE.test(s) && !NOT_PAID.test(m[1])) out.push({ text: s, amount: m[2].trim(), year: years.length ? Math.max(...years) : year });
      if (years.length) year = Math.max(...years);
    }
  }
  return out.filter(f => f.year >= 1995).sort((a, b) => b.year - a.year);
}
const IS_ARTIST = /artist|painter|sculptor|printmaker|photographer|illustrator|draughts|ceramic|polymath|architect|muralist/i;
async function wikiArtist(name) {
  const ask = titles => wiki({ action: 'query', prop: 'extracts|description', explaintext: 1, redirects: 1, titles }).then(j => j && j.query && j.query.pages && j.query.pages[0]);
  const fits = p => p && !p.missing && IS_ARTIST.test(p.description || '');
  let p = await ask(name);
  if (!fits(p)) {
    const found = await wiki({ action: 'query', list: 'search', srlimit: 4, srprop: '', srsearch: `"${name}" artist` });
    const near = ((found && found.query && found.query.search) || []).map(x => x.title).find(x => samePerson(nameWords(x.replace(/\(.*\)/, '')), nameWords(name), true));
    p = near ? await ask(near) : null;
  }
  return fits(p) ? { url: 'https://en.wikipedia.org/wiki/' + enc(p.title.replace(/ /g, '_')), sales: saleSentences(p.extract || '') } : null;
}

/* 3. What to list beside the lots: sales reported in the press (data/reported.json) and on Wikipedia. */
async function reportedFor(d, most) {
  const print = d.art_form === 'limited_edition_print', name = nameWords(d.artist);
  const [press, wp] = await Promise.all([mkJson('data/reported.json' + ASSET_V).catch(() => null), wikiArtist(d.artist).catch(() => 'failed')]);
  const rows = [];
  // a record for a painting says nothing about a print
  if (press && !print) for (const [artist, other, work, kind, price, date, house, source, url] of press.sales) {
    if ([artist, ...other].some(n => samePerson(nameWords(n), name, true)))
      rows.push({ source, title: work, sub: [kind, house, date && shortMonth(date)].filter(Boolean).join(', '), amountText: price, url });
  }
  if (wp && wp !== 'failed') {
    // not a sale that the press rows already give: the same work, or the same figure
    const figure = s => (s.match(/\d[\d,.]*/) || [''])[0];
    const listed = rows.map(r => [keyWords(r.title).filter(w => !/^\d+$/.test(w)), figure(r.amountText)]);
    const again = x => { const has = keyWords(x.text); return listed.some(([ws, n]) => n === figure(x.amount) || (ws.length && ws.every(w => has.includes(w)))); };
    const told = wp.sales.filter(x => !again(x) && (!print || /\b(print|edition|lithograph|etching|screen ?print|serigraph|woodblock|poster)s?\b/i.test(x.text)));
    for (const x of told.slice(0, rows.length ? 1 : 2)) rows.push({ source: 'Wikipedia', title: x.text, quote: true, amountText: x.amount, url: wp.url });
  }
  return { rows: rows.slice(0, most), failed: wp === 'failed' ? ['Wikipedia'] : [] };
}
const shortMonth = s => (s.length === 4 ? s : new Date(s.slice(0, 7) + '-15').toLocaleDateString(undefined, { month: 'short', year: 'numeric' }));

/* 4. Rolex: the median asking price by reference number. */
async function rolexRows(d) {
  if (!/rolex/i.test(d.brand || d.name || '')) return [];
  const j = await mkJson('data/rolex.json' + ASSET_V);
  const words = String([d.model_number, d.variant, d.name].join(' ')).toUpperCase().split(/[^A-Z0-9]+/);
  const ref = j && words.find(w => j.refs[w]);
  return ref ? [{ source: 'Timepiece Hunter', title: `Rolex ${j.refs[ref][0]} ${ref}`, sub: `${t('ev_asking')}, ${j.refs[ref][2]} ${t('ev_listings')}, ${shortMonth(j.date)}`, usd: j.refs[ref][1], url: 'https://timepiecehunter.com' }] : [];
}
