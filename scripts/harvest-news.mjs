// Collects news headlines that state what an artwork or collectible sold for, from the GDELT Project's
// open news index (https://www.gdeltproject.org/, free to use and redistribute with a citation).
// It keeps the headline, outlet, date and link only, never article text.
//   node scripts/harvest-news.mjs [fromYear] [toYear] [outFile]
// GDELT asks for at most one request every five seconds; this sends one every seven and backs off when told to.
import fs from 'node:fs';

const [from = 2017, to = new Date().getUTCFullYear(), out = 'data/news-raw.json'] = process.argv.slice(2);
const UA = 'Valuater-data/1.0 (+https://github.com/heysuryansh/valuater)';
const SOLD = '("sells for" OR "sold for" OR fetches OR fetched OR auctioned)';
const QUERIES = {
  art_in: '(auction OR auctioned OR sold) (crore OR lakh) (painting OR paintings OR artwork OR artist)',
  art_in2: '(saffronart OR astaguru OR pundole OR christies OR sothebys) (husain OR raza OR souza OR gaitonde OR "tyeb mehta" OR "ravi varma" OR "jamini roy" OR "amrita sher-gil")',
  art: `${SOLD} million (painting OR artwork OR sculpture) auction`,
  prints: `${SOLD} auction (print OR prints OR lithograph OR screenprint OR woodblock OR etching)`,
  cards: `${SOLD} auction ("pokemon card" OR "baseball card" OR "trading card" OR "rookie card" OR "basketball card")`,
  coins: `${SOLD} auction (coin OR banknote OR "rare stamp" OR "postage stamp")`,
  watches: `${SOLD} auction (rolex OR "patek philippe" OR omega OR wristwatch OR "pocket watch")`,
  media: `${SOLD} auction ("comic book" OR "first edition" OR "video game" OR manuscript OR "movie poster")`,
  things: `${SOLD} auction (sneakers OR jersey OR guitar OR toy OR lego OR handbag OR memorabilia)`,
  whisky: `${SOLD} auction (whisky OR whiskey OR "bottle of wine" OR cognac)`,
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { done: {}, items: {} };
fs.mkdirSync(out.replace(/[^/]*$/, '') || '.', { recursive: true });

const PRICE = /(?:US ?\$|HK ?\$|\$|£|€|₹|\brs\b\.?|\binr\b|\busd\b|\bgbp\b|\beur\b)\s?\d|\d[\d.,\s]*\s?(?:crore|lakh|million|billion|cr\b|mn\b|m\b)/i;
// GDELT puts spaces around punctuation: "Rs 3 . 23 cr" -> "Rs 3.23 cr"
export const tidy = t => t.replace(/(\d)\s([.,])\s(\d)/g, '$1$2$3').replace(/\s+([.,;:!?%)\]’”])/g, '$1').replace(/([(\[$£€₹“‘])\s+/g, '$1')
  .replace(/\s+['’]\s*s\b/g, "'s").replace(/\s+-\s+(?=\w)/g, (m, i, s) => (/\w$/.test(s.slice(0, i)) ? '-' : m)).replace(/\s+/g, ' ').trim();

async function call(query, a, b) {
  const u = 'https://api.gdeltproject.org/api/v2/doc/doc?' + new URLSearchParams({
    query: query + ' sourcelang:english', mode: 'artlist', format: 'json', maxrecords: '250', sort: 'hybridrel', startdatetime: a, enddatetime: b });
  for (let i = 0; i < 7; i++) {
    let why;
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(75000) });
      const t = await r.text();
      if (r.ok && t.trim().startsWith('{')) return JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' ')).articles || [];
      why = r.status + ' ' + t.slice(0, 60).replace(/\s+/g, ' ');
    } catch (e) { why = String(e.message || e); }
    console.log('   retry', i + 1, why);
    await sleep(12000 * (i + 1));
  }
  return null;
}

let calls = 0, failed = 0;
// Most useful queries first, newest first, so a run that is cut short still leaves the best part
const started = Date.now(), MAX_MS = (+process.env.MAX_MINUTES || 330) * 60000;
outer: for (const [k, query] of Object.entries(QUERIES)) for (let y = +to; y >= +from; y--) for (const q of [4, 3, 2, 1]) {
  if (Date.now() - started > MAX_MS) break outer;
  const key = `${k}:${y}Q${q}`;
  const a = `${y}${String(q * 3 - 2).padStart(2, '0')}01000000`, b = `${y}${String(q * 3).padStart(2, '0')}${q === 1 || q === 4 ? 31 : 30}235959`;
  if (store.done[key] != null || +a.slice(0, 8) > +new Date().toISOString().slice(0, 10).replace(/-/g, '')) continue;
  const list = await call(query, a, b);
  calls++;
  if (!list) { failed++; if (failed > 25) break outer; continue; }
  let kept = 0;
  for (const x of list) {
    const title = tidy(x.title || '');
    if (!PRICE.test(title) || store.items[x.url]) continue;
    store.items[x.url] = [k, x.seendate.slice(0, 8), x.domain, title];
    kept++;
  }
  store.done[key] = [list.length, kept];
  console.log(key, list.length, 'articles,', kept, 'new headlines with a price');
  fs.writeFileSync(out, JSON.stringify(store));
  await sleep(7000);
}
console.log('calls', calls, 'failed', failed, 'headlines', Object.keys(store.items).length);
