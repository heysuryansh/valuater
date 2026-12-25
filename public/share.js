/* Valuater: a link to one result. The details travel inside the link, after the #, which browsers never send to a server.
   The photo, notes, own valuation and purchase details stay out of it. */
Object.assign(I18N.en, { share_copied: 'Link copied. It holds the details, not the photo.', share_failed: 'Could not copy the link', share_bad: 'This shared link is damaged or incomplete.' });
Object.assign(I18N.hi, { share_copied: 'लिंक कॉपी हुआ। इसमें विवरण हैं, फ़ोटो नहीं।', share_failed: 'लिंक कॉपी नहीं हो सका', share_bad: 'यह साझा लिंक खराब या अधूरा है।' });

/* What a link may hold. Anyone can write a link, so everything read from one is forced to these types and sizes. */
const SHARE_TEXT = { name: 160, brand: 120, category: 60, origin_country: 60, manufacturer: 120, variant: 120, model_number: 80, rarity: 40, demand: 40, condition_estimate: 80, description: 700,
  kind: 20, card_game: 20, card_name: 120, card_number: 30, card_set: 80, artist: 120, work_title: 160, art_form: 40, medium: 120 };
const SHARE_NUM = ['release_year', 'msrp_usd', 'est_value_usd', 'value_low_usd', 'value_high_usd', 'confidence'];
const shText = (v, n) => (typeof v === 'string' && v ? v.slice(0, n) : null);
const shNum = v => (typeof v === 'number' && v >= 0 && v < 1e12 ? v : null);
function shareClean(d) {
  const out = {};
  for (const [k, n] of Object.entries(SHARE_TEXT)) if (shText(d[k], n)) out[k] = shText(d[k], n);
  for (const k of SHARE_NUM) if (shNum(d[k]) != null) out[k] = d[k];
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : []);
  const cv = d.condition_values && typeof d.condition_values === 'object' ? d.condition_values : null;
  if (cv) out.condition_values = { mint_usd: shNum(cv.mint_usd), good_usd: shNum(cv.good_usd), fair_usd: shNum(cv.fair_usd) };
  out.specs = list(d.specs, 8).map(x => ({ label: shText(x.label, 60), value: shText(x.value, 160) })).filter(x => x.label && x.value);
  out.alternates = list(d.alternates, 3).map(x => ({ name: shText(x.name, 120) })).filter(x => x.name);
  out.value_trend_5yr = list(d.value_trend_5yr, 6).map(x => ({ year: shNum(x.year), value_usd: shNum(x.value_usd) })).filter(x => x.year);
  if (d.ai && typeof d.ai === 'object') out.ai = { est: shNum(d.ai.est), from: shText(d.ai.from, 40) || '', major: d.ai.major === true };
  return out;
}
const b64url = b => btoa(Array.from(b, c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function squeeze(bytes, stream, max) {
  const out = [], r = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  for (let n = 0, c; !(c = await r.read()).done;) { n += c.value.length; if (n > max) { r.cancel(); throw new Error('too long'); } out.push(c.value); }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}
async function shareLink(rec) {
  const body = new TextEncoder().encode(JSON.stringify({ v: 1, ts: rec.ts, d: shareClean(rec.data) }));
  return location.origin + location.pathname + '#s=' + b64url(await squeeze(body, new CompressionStream('deflate-raw'), 1e5));
}
async function shareResult(rec) {
  let url;
  try { url = await shareLink(rec); } catch { return toast(t('share_failed')); }
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { return await navigator.share({ title: rec.data.name, url }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast(t('share_copied')); } catch { toast(t('share_failed')); }
}
async function readShared(code) {
  let o;
  try {
    if (code.length > 12000) throw new Error('too long');
    const raw = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    o = JSON.parse(new TextDecoder().decode(await squeeze(raw, new DecompressionStream('deflate-raw'), 60000)));
  } catch { o = null; }
  history.replaceState(null, '', location.pathname + location.search); // read once: Back and reload lead to the app
  const data = o && o.d && typeof o.d === 'object' ? shareClean(o.d) : {};
  if (!data.name) return toast(t('share_bad'));
  if (!$('resultView').hidden) closeResult();
  openResult({ id: 'shared', ts: o.ts > 1.6e12 && o.ts < 4e12 ? o.ts : Date.now(), thumb: '', data, notes: '', fields: [], enriched: true, shared: true, readOnly: true });
}
