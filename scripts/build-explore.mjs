#!/usr/bin/env node
/* Builds public/data/lots/top.json: the highest sold lots of each kind, for the Explore section on Home.

   It reads the files that scripts/build-lots.py made (public/data/lots/0.json …), so the source, the licence and the
   rule are the same: PandorLabs, CC BY-NC-ND 4.0, rows left out but every value kept as published.
   Sorting lots into kinds uses the app's own code (public/sales.js).

     node scripts/build-explore.mjs
*/
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ctx = { console, URLSearchParams, Map, Set, Math, String, JSON, Promise, ASSET_V: '', enc: encodeURIComponent, mkJson: async () => null };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'sales.js'), 'utf8') + '\n;globalThis.API = { lotKind, SEVERAL, NO_TITLE, foldText };', ctx);
const { lotKind, SEVERAL, NO_TITLE, foldText } = ctx.API;

const PER_KIND = 12, PER_MAKER = { art: 1, goods: 3 };
const WATCH_HOUSES = /^(Rolex|Patek Philippe|Audemars Piguet|Omega|Vacheron Constantin|Jaeger-LeCoultre|Breitling|Longines|Blancpain|Breguet|Franck Muller|Grand Seiko|Seiko|Heuer|TAG Heuer|Hublot|IWC|Panerai|Richard Mille|Tudor|Universal Genève|Zenith|Swatch|Cartier|Piaget|Chopard|Bulgari)$/;
const WHISKY_HOUSES = /^(Macallan|Ardbeg|Balvenie|Bowmore|Dalmore|Glenfarclas|Glenfiddich|Glenlivet|Hanyu|Hibiki|Highland Park|Karuizawa|Lagavulin|Port Ellen|Springbank|Yamazaki)$/;
const WATCH = /\b(?:wrist)?watch\b|\bmontre\b|chronograph|\bref\. ?\w|pocket watch/, CLOCK = /\bclock\b|pendule|\batmos\b/, BAG = /\bbags?\b|\bsac\b|handbag|birkin|kelly|\bflap\b|minaudiere|\btote\b|clutch|pochette/;
// shown under a heading, so each lot should be a plain example of its kind
const MIXED = { photo: /collage|readymade|\boil\b|acrylic|bond/, print: /ektacolou?r|\boil\b|c-print|photograph/ };
const JEWEL = /jewel|joaill|\bring\b|necklace|bracelet|brooch|earring|\bbague\b|collier|broche|sautoir|pendant|pendentif|\bclip\b/;
function goodsKind(maker, lot, cat) {
  const text = foldText(lot[0] + ' ' + lot[1]), c = foldText(cat);
  if (CLOCK.test(text)) return '';
  if (WHISKY_HOUSES.test(maker)) return /whisky|wine_and_spirits/.test(c) ? 'whisky' : '';
  if (WATCH.test(text) || (/watch|horlog/.test(c) && WATCH_HOUSES.test(maker) && !JEWEL.test(text))) return WATCH_HOUSES.test(maker) ? 'watch' : '';
  if (BAG.test(text)) return /handbag|accessory|fashion/.test(c) ? 'bag' : '';
  if (JEWEL.test(text) || JEWEL.test(c)) return 'jewellery';
  return '';
}

const files = fs.readdirSync(path.join(root, 'data/lots')).filter(f => /^\d+\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(root, 'data/lots', f), 'utf8')));
const head = files[0]._, fx = head.fx, all = [];
for (const file of files) for (const maker of file.a) {
  if (maker.see) continue;
  for (const [raw, lots] of Object.entries(maker.l)) for (const lot of lots) {
    const rate = lot[6] === 'USD' ? 1 : fx[lot[6]], title = foldText(lot[0]).trim();
    if (!rate || !lot[0] || SEVERAL.test(title) || SEVERAL.test(foldText(lot[1]).trim())) continue; // one item, with a name
    const cat = file._.cats[lot[2]] || '';
    let kind = maker.b ? goodsKind(maker.n, lot, cat) : lotKind(raw, lot, file._.cats);
    if (MIXED[kind] && MIXED[kind].test(foldText(lot[1]))) kind = ''; // a painted photograph is not a plain example of either
    if (kind && kind !== 'after') all.push({ kind, maker: maker.n, brand: !!maker.b, usd: lot[7] / rate, lot: [...lot.slice(0, 11), file._.houses[lot[11]][0], file._.houses[lot[11]][1] + lot[12]] });
  }
}
const kinds = {};
for (const kind of ['painting', 'print', 'photo', 'sculpture', 'watch', 'bag', 'jewellery', 'whisky']) {
  const per = {}, seen = new Set();
  kinds[kind] = all.filter(x => x.kind === kind).sort((a, b) => b.usd - a.usd).filter(x => {
    const cap = PER_MAKER[x.brand ? 'goods' : 'art'], key = x.maker + '|' + foldText(x.lot[0]);
    if ((per[x.maker] || 0) >= cap || seen.has(key)) return false; // the same lot can be listed twice
    per[x.maker] = (per[x.maker] || 0) + 1; seen.add(key); return true;
  }).slice(0, PER_KIND).map(x => [x.maker, ...x.lot]);
}
const out = { _: { credit: head.credit, from: head.from, to: head.to, fx, fxDate: head.fxDate,
  cols: 'maker, then the lot as in the other files, with the house name and the full link written out' }, kinds };
fs.writeFileSync(path.join(root, 'data/lots/top.json'), JSON.stringify(out));
for (const [k, rows] of Object.entries(kinds)) { console.log('\n' + k, all.filter(x => x.kind === k).length); for (const r of rows) console.log('  ', String(Math.round(r[8] / (r[7] === 'USD' ? 1 : fx[r[7]]))).padStart(10), r[0].slice(0, 22).padEnd(22), '|', r[1].slice(0, 62), '|', r[2].slice(0, 30)); }
console.log('\nbytes', fs.statSync(path.join(root, 'data/lots/top.json')).size);
