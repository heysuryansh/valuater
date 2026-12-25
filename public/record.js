/* Valuater: the insurance record. A page for each item and, for a collection, a first page with the total.
   Made on this device from saved scans; the browser prints it or saves it as a PDF. Nothing is sent anywhere. */
Object.assign(I18N.en, {
  rec_title: 'Insurance record', rec_print: 'Print or save as PDF', rec_close: 'Close', rec_owner: 'Owner’s name', rec_address: 'Address', rec_local: 'Printed on the record. Kept in this browser only.',
  rec_made: 'Made on {date}', rec_items: 'Items', rec_total: 'Total value', rec_novalue: '{n} without a value', rec_item: 'Item', rec_value: 'Value', rec_basis: 'Based on', rec_paid: 'Paid', rec_own: 'Owner’s value', rec_est: 'Estimate',
  rec_range: 'range', rec_scanned: 'Photo valued on', rec_bought: 'Bought on', rec_receipt: 'Receipt', rec_sources: 'Prices behind the estimate', rec_nosources: 'No sold prices were found for this item. The estimate is the AI’s alone.', rec_notes: 'Notes',
  rec_foot: 'The estimate was made by AI from a photo, with the prices listed where there are any. It is not a formal appraisal. An insurer may ask for one.', rec_rate: 'Values in rupees use US$1 = ₹{r}, the rate on the day this was made.',
});
Object.assign(I18N.hi, {
  rec_title: 'बीमा रिकॉर्ड', rec_print: 'प्रिंट करें या PDF सहेजें', rec_close: 'बंद करें', rec_owner: 'मालिक का नाम', rec_address: 'पता', rec_local: 'रिकॉर्ड पर छपता है। केवल इसी ब्राउज़र में रहता है।',
  rec_made: '{date} को बनाया गया', rec_items: 'चीज़ें', rec_total: 'कुल मूल्य', rec_novalue: '{n} का मूल्य नहीं है', rec_item: 'चीज़', rec_value: 'मूल्य', rec_basis: 'आधार', rec_paid: 'दिया गया', rec_own: 'मालिक का मूल्य', rec_est: 'अनुमान',
  rec_range: 'दायरा', rec_scanned: 'फ़ोटो से मूल्यांकन', rec_bought: 'कब खरीदा', rec_receipt: 'रसीद', rec_sources: 'अनुमान के पीछे के मूल्य', rec_nosources: 'इस चीज़ के बिक्री मूल्य नहीं मिले। अनुमान केवल AI का है।', rec_notes: 'नोट्स',
  rec_foot: 'यह अनुमान AI ने फ़ोटो से बनाया है, और जहाँ मूल्य मिले वे साथ में दिए हैं। यह आधिकारिक मूल्यांकन नहीं है। बीमा कंपनी वह माँग सकती है।', rec_rate: 'रुपये के मूल्य में US$1 = ₹{r}, रिकॉर्ड बनने के दिन की दर।',
});

/* The prices that were found, as plain rows: source, what sold, price, address */
function recSources(rec) {
  const ev = rec.evidence || {}, cash = r => (r.usd != null ? fmtMoney(r.usd) : r.amountText || '');
  return [
    ...((ev.sold && ev.sold.rows) || []).map(r => [`${r.house}, ${evDay(r.date)}`, r.title || r.medium || '', moneyIn(r.price, r.cur), r.url]),
    ...[...(ev.rows || []), ...(ev.reported || [])].map(r => [r.source, r.title, cash(r), r.url]),
  ].filter(r => r[2]).slice(0, 5);
}
const recPaid = rec => (rec.paid ? moneyIn(rec.paid.amount, rec.paid.cur) : '');
const recDay = s => (s ? fmtDate(s + 'T12:00') : '');
const recValue = rec => (rec.customValueUsd != null ? fmtMoney(rec.customValueUsd) : rec.data.est_value_usd != null ? fmtEst(rec.data.est_value_usd) : '—');
function recHead(sub) {
  const o = settings.owner || {};
  return `<header class="rec-head"><div><h1>${t('rec_title')}</h1><p>${esc(sub)}</p></div>
    <div class="rec-owner"><strong>${esc(o.name || '')}</strong><span>${esc(o.address || '')}</span></div></header>`;
}
const recFoot = () => `<footer>${t('rec_foot')}${settings.currency === 'INR' ? ' ' + t('rec_rate').replace('{r}', fx.rate.toFixed(2)) : ''} valuater.vercel.app</footer>`;
function recItemPage(rec) {
  const d = rec.data, own = rec.customValueUsd != null, src = recSources(rec), basis = priceBasis(rec);
  const facts = [[t('rec_paid'), recPaid(rec)], [t('rec_bought'), recDay(rec.paidOn)], [t('rec_scanned'), fmtDate(rec.ts)], [t('condition_photo'), d.condition_estimate], [t('model_number'), d.model_number],
    [t('barcode'), rec.verified && rec.verified.code], ...(rec.fields || []).map(f => [f.label, f.value]), ...(d.specs || []).slice(0, 8).map(x => [x.label, x.value])].filter(([k, v]) => k && v);
  return `<article class="rec-page">${recHead(t('rec_made').replace('{date}', fmtDate(Date.now())))}
    <div class="rec-top"><img src="${rec.img || rec.thumb}" alt="">
      <div><h2>${esc(d.name)}</h2><p>${esc([d.artist || d.brand, d.variant, d.release_year].filter(Boolean).join(', '))}</p>
        <div class="rec-value"><span>${t(own ? 'rec_own' : 'rec_est')}</span><strong>${recValue(rec)}</strong>
        ${own && d.est_value_usd != null ? `<span>${t('rec_est')} ${fmtEst(d.est_value_usd)}</span>` : ''}
        ${d.value_low_usd != null && d.value_high_usd != null ? `<span>${t('rec_range')} ${fmtEst(d.value_low_usd)} – ${fmtEst(d.value_high_usd)}</span>` : ''}
        ${basis ? `<span>${basis}</span>` : ''}</div></div></div>
    ${(rec.photos || []).length ? `<div class="rec-photos">${rec.photos.map(p => `<img src="${p}" alt="">`).join('')}</div>` : ''}
    <dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${rec.notes ? `<h3>${t('rec_notes')}</h3><p class="rec-notes">${esc(rec.notes)}</p>` : ''}
    <h3>${t('rec_sources')}</h3>
    ${src.length ? `<table><tbody>${src.map(([a, b, c, u]) => `<tr><td>${esc(a)}${u ? `<small>${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 90))}</small>` : ''}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table>` : `<p>${t('rec_nosources')}</p>`}
    ${rec.receipt ? `<div class="rec-receipt"><h3>${t('rec_receipt')}</h3><img src="${rec.receipt}" alt=""></div>` : ''}
    ${recFoot()}</article>`;
}
function recSummary(items, name) {
  const none = items.filter(r => displayValueUsd(r) == null).length;
  return `<article class="rec-page">${recHead(`${name}. ${t('rec_made').replace('{date}', fmtDate(Date.now()))}`)}
    <div class="rec-value rec-sum"><span>${t('rec_total')}</span><strong>${fmtMoney(items.reduce((n, r) => n + (displayValueUsd(r) || 0), 0))}</strong>
      <span>${t('rec_items')}: ${items.length}${none ? `, ${t('rec_novalue').replace('{n}', none)}` : ''}</span></div>
    <table class="rec-list"><thead><tr><th>${t('rec_item')}</th><th>${t('rec_paid')}</th><th>${t('rec_basis')}</th><th>${t('rec_value')}</th></tr></thead>
      <tbody>${items.map(r => `<tr><td>${esc(r.data.name)}</td><td>${esc(recPaid(r))}</td><td>${displayValueUsd(r) == null ? '' : t(r.customValueUsd != null ? 'rec_own' : 'rec_est')}</td><td>${recValue(r)}</td></tr>`).join('')}</tbody></table>
    ${recFoot()}</article>`;
}
/* One saved item, or every item of the collection in view */
async function showRecord(rec) {
  const items = rec ? [rec] : assetItems().filter(r => recPf(r) === curPortfolio);
  if (!items.length || $('recordView')) return;
  await Promise.race([Promise.all(items.filter(r => !r.evidence).map(r => priceRecord(r))), wait(4000)]);
  const o = settings.owner || {}, view = document.createElement('section'), back = document.activeElement;
  view.id = 'recordView';
  view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', t('rec_title'));
  view.innerHTML = `<div class="rec-bar"><button class="btn btn-ghost btn-sm" type="button" data-rec-close>${t('rec_close')}</button><button class="btn btn-primary btn-sm" type="button" data-rec-print>${t('rec_print')}</button></div>
    <div class="rec-form card"><label class="field"><span>${t('rec_owner')}</span><input data-owner="name" autocomplete="name" maxlength="80" value="${esc(o.name || '')}"></label>
      <label class="field"><span>${t('rec_address')}</span><textarea data-owner="address" rows="2" maxlength="240" autocomplete="street-address">${esc(o.address || '')}</textarea></label><p class="muted p-hint">${t('rec_local')}</p></div>
    <div class="rec-pages"></div>`;
  const draw = () => { view.querySelector('.rec-pages').innerHTML = (rec ? '' : recSummary(items, pfName(portfolios.find(p => p.id === curPortfolio) || portfolios[0]))) + items.map(recItemPage).join(''); };
  draw();
  view.addEventListener('input', e => {
    const k = e.target.dataset.owner;
    if (!k) return;
    settings.owner = { ...settings.owner, [k]: e.target.value }; persistSettings();
    view.querySelectorAll(k === 'name' ? '.rec-owner strong' : '.rec-owner span').forEach(el => { el.textContent = e.target.value; });
  });
  view.addEventListener('click', e => {
    if (e.target.closest('[data-rec-close]')) history.back();
    if (e.target.closest('[data-rec-print]')) window.print();
  });
  view.addEventListener('keydown', e => { if (e.key === 'Escape') history.back(); });
  document.body.append(view);
  document.body.classList.add('rec-open');
  history.pushState({ pl: 'record' }, '');
  view.querySelector('[data-rec-print]').focus();
  view.done = () => { view.remove(); document.body.classList.remove('rec-open'); if (back && back.isConnected) back.focus(); };
}
