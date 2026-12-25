#!/usr/bin/env python3
"""Builds public/data/lots/*.json: recent sold lots by maker, for the Market evidence card.

Source: "Art and Collectibles Auction Results" by PandorLabs (pandorlabs.com), CC BY-NC-ND 4.0
https://huggingface.co/datasets/pandorlabs/art-auction-results
The licence allows sharing part of the data, not changed data. So rows and columns are left out, and long texts end
in "…", but every value that is kept is as published. The names in "n" and "k" are this app's own index to the rows;
sorting lots into prints, paintings and so on happens in the app (public/sales.js), not in these files.

  pip install pyarrow && python3 scripts/build-lots.py auction_results_2026h1.parquet public/data/lots
"""
import collections, json, os, re, sys, unicodedata, urllib.request
import pyarrow.parquet as pq

SHARDS = 64
COMMON_FIRST = {'jean', 'pierre', 'paul', 'marc', 'andre', 'max', 'john', 'david', 'robert', 'henri', 'louis', 'charles', 'george', 'georges', 'jacques', 'william', 'jan', 'karl', 'alexander', 'andy', 'pablo', 'joan', 'roy', 'francis', 'gerhard', 'bernard', 'victor', 'ben', 'jim', 'frank', 'keith', 'claude', 'maurice', 'raymond', 'alberto', 'emile', 'edvard', 'daum'}
fold = lambda s: unicodedata.normalize('NFKD', str(s or '').replace('ø', 'o').replace('Ø', 'O').replace('ł', 'l').replace('Ł', 'L').replace('ß', 'ss')).encode('ascii', 'ignore').decode().lower()
words = lambda s: re.sub(r'[^a-z]+', ' ', fold(s).replace("'", '')).split()
SUFFIX = {'ii', 'iii', 'iv', 'jr', 'sr', 'elder', 'younger', 'ancien', 'jeune', 'fils', 'pere', 'aine'}

def shard(token):
    h = 5381
    for ch in token: h = (h * 33 + ord(ch)) & 0xffffffff
    return h % SHARDS

# ---- names: "PICASSO Pablo", "Cocteau, Jean", "Pablo PICASSO (d'après)" and "After Pablo Picasso" are all handled
AFTER = re.compile(r"\b(?:after|d.apres)\b")
NOT_BY = re.compile(r"\b(?:attribu\w*|circle|cercle|follower|suiveur|manner|maniere|studio|atelier|workshop|entourage|school|ecole|travail|gout d\w*|style of|anonym\w*|various|unknown|inconnu\w*|signed|collecti[fv]\w*|manufacture|dynasty|century|siecle|lot de|ensemble)\b")
HONOR = re.compile(r"(?<![A-Za-z])(?:P?R\.?A\.?|O\.?M\.?|C\.?B\.?E\.?|O\.?B\.?E\.?|R\.?S\.?A\.?|R\.?H\.?A\.?|R\.?W\.?S\.?|R\.?O\.?I\.?|A\.?R\.?A\.?|Sir|Dame)(?![A-Za-z])")

def parse(raw):
    """-> (display name, 'by' | 'after') or None when the lot is not clearly one maker's"""
    s = re.sub(r'\s+', ' ', raw.replace('’', "'")).strip()
    low = fold(s)
    kind = 'by'
    if AFTER.search(low):
        kind = 'after'
        t = re.sub(r"(?i)^\s*(?:after|d.apr[eè]s)\s+|\s*[,(]?\s*(?:after|d.apr[eè]s)\s*\)?\s*$", '', s).strip()
        if AFTER.search(fold(t)): return None            # one maker after another
        s, low = t, fold(t)
    if NOT_BY.search(low): return None
    s = re.sub(r'\([^)]*\)?', ' ', s)                     # dates, birthplaces
    s = re.sub(r'(?i),?\s*\bdit\b.*$', '', s)
    s = HONOR.sub(' ', s)
    s = re.sub(r'\s+', ' ', s).strip(' ,;.-')
    if s not in ('Gilbert & George', 'Christo and Jeanne-Claude') and re.search(r"(?i)\s(?:et|and|with|avec|x|und|e)\s|[|;/+&\[\]—]|\bby\b", s): return None
    if ',' in s:
        a, b = [x.strip() for x in s.split(',', 1)]
        if ',' in b: b = b.split(',')[0].strip()
        s = f'{b} {a}' if b and len(b.split()) <= 4 else a
    parts = s.split()
    up = [len(re.sub(r'[^A-Za-zÀ-ÿ]', '', p)) > 1 and p == p.upper() for p in parts]
    if any(up) and not all(up):
        if up[0] and not up[-1]:                          # PICASSO Pablo
            i = next(k for k, u in enumerate(up) if not u); parts = parts[i:] + parts[:i]
        parts = [p.title() if p == p.upper() and len(p) > 2 else p for p in parts]
    elif all(up): parts = [p.title() for p in parts]
    name = re.sub(r"'S\b", "'s", ' '.join(parts)).strip(' ,;.-')
    w = words(name)
    return (name, kind) if w and len(w) <= 6 and len(name) <= 48 else None

# ---- links are stored without the house's fixed prefix
HOUSES = [
    ("Christie's", 'https://www.christies.com/en/lot/lot-'), ("Sotheby's", 'https://www.sothebys.com/en/buy/auction/'), ('Phillips', 'https://www.phillips.com/detail/'),
    ('Bonhams', 'https://www.bonhams.com/auction/'), ('Artcurial', 'https://www.artcurial.com/ventes/'), ('Millon', 'https://www.millon.com/catalogue/'),
    ('Piasa', 'https://www.piasa.fr/en/products/'), ('Drouot', 'https://drouot.com/fr/l/'),
]
def short_url(house, url):
    for i, (n, p) in enumerate(HOUSES):
        if url.startswith(p):
            rest = url[len(p):].rstrip('/')
            if n in ('Drouot',): rest = rest.split('-')[0]                       # the id alone resolves
            return i, rest
    return None, None

# ---- houses of watches, bags, glass, porcelain and whisky: the maker is in the title, not in the artist column
BRANDS = ['Patek Philippe', 'Audemars Piguet', 'Vacheron Constantin', 'Jaeger-LeCoultre', 'TAG Heuer', 'Heuer', 'Grand Seiko', 'Rolex', 'Tudor', 'Omega', 'Breitling', 'Longines', 'IWC', 'Panerai', 'Hublot', 'Zenith', 'Blancpain', 'Breguet', 'Richard Mille', 'Franck Muller', 'Chopard', 'Piaget', 'Seiko', 'Universal Genève', 'Swatch',
    'Hermès', 'Louis Vuitton', 'Chanel', 'Christian Dior', 'Gucci', 'Goyard', 'Prada', 'Cartier', 'Van Cleef & Arpels', 'Boucheron', 'Bulgari', 'Tiffany & Co', 'Mikimoto', 'Fabergé', 'Georg Jensen', 'Lalique', 'Baccarat', 'Daum', 'Meissen', 'Sèvres', 'Wedgwood', 'Royal Copenhagen', 'Leica', 'Montblanc',
    'Macallan', 'Yamazaki', 'Hibiki', 'Karuizawa', 'Hanyu', 'Springbank', 'Bowmore', 'Dalmore', 'Ardbeg', 'Lagavulin', 'Glenfiddich', 'Glenlivet', 'Highland Park', 'Port Ellen', 'Glenfarclas', 'Balvenie']
BRAND_RE = [(b, re.compile(r'(?<![a-z])' + re.escape(fold(b)).replace(r'\&\ ', r'(?:&|and|et) ').replace(r'\-', '[- ]') + r'(?![a-z])')) for b in BRANDS]
BRAND_NOT = re.compile(r"\b(?:style|gout|attribu\w*|empty|box only|ecrin|boite vide|lot de|a lot of|accessor\w*|parts?|movement only|bracelet links?|parfum|catalogue|books?|livres?)\b")

num = lambda v: None if v is None or v != v else (int(v) if v == int(v) else v)
def text(v, n):
    v = re.sub(r'\s+', ' ', v or '').strip()
    return v if len(v) <= n else v[:n].rsplit(' ', 1)[0] + '…'
def lot_row(r, cat, house, link):
    return [text(r['title'], 120), text(r['medium'], 90), cat, num(r['height_cm']), num(r['width_cm']), num(r['depth_cm']), r['currency'], num(r['price_with_premium']), num(r['estimate_low']), num(r['estimate_high']), r['sale_date'], house, link]

def same_person(a, b):
    """Two spellings of one name: same last word, and the first names agree or are initials of each other"""
    if a == b: return True
    if [x for x in a if x in SUFFIX] != [x for x in b if x in SUFFIX]: return False
    a, b = [x for x in a if x not in SUFFIX], [x for x in b if x not in SUFFIX]
    if not a or not b or a[-1] != b[-1] or len(a) == 1 or len(b) == 1: return False
    s, l = sorted((a[:-1], b[:-1]), key=len)
    fit = lambda x, y: x == y or (len(x) == 1 and y[0] == x) or (len(y) == 1 and x[0] == y)
    return fit(s[0], l[0]) and all(any(fit(x, y) for y in l[1:]) for x in s[1:])

def main(src, out):
    cols = ['auction_house', 'sale_date', 'title', 'artist_name', 'artist_birth_year', 'object_category', 'medium', 'height_cm', 'width_cm', 'depth_cm', 'currency', 'estimate_low', 'estimate_high', 'price_with_premium', 'lot_url']
    rows = pq.read_table(src, columns=cols).to_pylist()
    ppl, brands, seen, skipped = {}, {}, set(), 0
    new = lambda: {'names': collections.Counter(), 'born': collections.Counter(), 'lots': []}
    for r in rows:
        if not r['price_with_premium'] or r['price_with_premium'] <= 0 or r['lot_url'] in seen: continue
        house, link = short_url(r['auction_house'], r['lot_url'])
        if house is None: skipped += 1; continue
        raw = (r['artist_name'] or '').strip()
        t = fold(raw or r['title'])
        brand = next((b for b, x in BRAND_RE if (t == fold(b) if raw else x.search(t))), None)
        if brand:
            # a title that only says "OMEGA" cannot be matched to a model, so it is left out
            if BRAND_NOT.search(fold(r['title'])) or len(set(words(r['title'])) - set(words(brand))) < 2: continue
            p, name = brands.setdefault(brand, new()), brand
        else:
            got = parse(raw) if raw else None
            if not got: skipped += bool(raw); continue
            name = got[0]
            p = ppl.setdefault(tuple(words(name)), new())
            if r['artist_birth_year']: p['born'][int(r['artist_birth_year'])] += 1
        seen.add(r['lot_url'])
        p['names'][name] += 1
        p['lots'].append((raw, r, house, link))

    # one entry per person: spellings are joined unless their birth years disagree
    by_last, entries = collections.defaultdict(list), []
    for key in ppl: by_last[([w for w in key if w not in SUFFIX] or key)[-1]].append(key)
    for last, keys in by_last.items():
        keys.sort(key=lambda k: (-len(ppl[k]['lots']), k)); groups = []
        for k in keys:
            y = ppl[k]['born'].most_common(1)[0][0] if ppl[k]['born'] else None
            fits = [g for g in groups if all(same_person(k, x) for x in g['keys']) and (y is None or g['y'] is None or abs(y - g['y']) <= 1)]
            if len(fits) == 1: fits[0]['keys'].append(k); fits[0]['y'] = fits[0]['y'] or y
            else: groups.append({'keys': [k], 'y': y})
        for g in groups:
            names = collections.Counter()
            for k in g['keys']: names.update(ppl[k]['names'])
            entries.append({'last': last, 'n': max(names, key=lambda n: (names[n], len(n))), 'k': [' '.join(k) for k in g['keys']], 'l': [x for k in g['keys'] for x in ppl[k]['lots']]})
    # "Rembrandt" alone is filed under another letter than "Rembrandt van Rijn": join them and leave a pointer
    first = collections.defaultdict(list)
    for e in entries:
        w = e['k'][0].split()
        if len(w) > 1: first[w[0]].append(e)
    for e in entries:
        w = e['k'][0].split()
        big = [q for q in first[w[0]] if len(q['l']) >= 10 and len(q['l']) > 3 * len(e['l'])] if len(w) == 1 and w[0] not in COMMON_FIRST else []
        if len(big) == 1: big[0]['l'] += e['l']; e['l'] = []; e['see'] = big[0]['k'][0]
    for b, p in brands.items(): entries.append({'last': words(b)[-1], 'n': b, 'k': [' '.join(words(b))], 'b': 1, 'l': p['lots']})

    rates = json.load(urllib.request.urlopen(urllib.request.Request('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,HKD,AUD', headers={'User-Agent': 'Valuater-data/1.0'}), timeout=20))
    dates = [r['sale_date'] for r in rows if r['sale_date']]
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.json'): os.remove(os.path.join(out, f))
    total = 0
    for i in range(SHARDS):
        cats, people = {}, []
        for e in sorted((e for e in entries if shard(e['last']) == i), key=lambda e: e['n']):
            by_raw = {}
            for raw, r, house, link in sorted(e['l'], key=lambda x: (x[1]['sale_date'], x[1]['price_with_premium']), reverse=True):
                by_raw.setdefault(raw, []).append(lot_row(r, cats.setdefault(r['object_category'] or '', len(cats)), house, link)); total += 1
            people.append({**{k: e[k] for k in ('n', 'k', 'b', 'see') if k in e}, 'l': by_raw})
        head = {'credit': 'Excerpt of "Art and Collectibles Auction Results" by PandorLabs (pandorlabs.com), CC BY-NC-ND 4.0. Values as published.',
                'cols': 'title, medium, category, height_cm, width_cm, depth_cm, currency, price_with_premium, estimate_low, estimate_high, sale_date, house, lot_url (after the house prefix)',
                'houses': HOUSES, 'cats': list(cats), 'from': min(dates), 'to': max(dates), 'fx': rates['rates'], 'fxDate': rates['date']}
        with open(os.path.join(out, f'{i}.json'), 'w', encoding='utf-8') as f: json.dump({'_': head, 'a': people}, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{total} lots, {len(entries)} makers, {skipped} lots skipped as not clearly one maker; sales {min(dates)} to {max(dates)}')

if __name__ == '__main__': main(*sys.argv[1:3])
