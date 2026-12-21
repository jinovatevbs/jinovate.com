/* Nawa Shop बिल डेस्क – screens. This file is public and holds no data or keys; everything comes from the server after login. */
'use strict';
const API = 'PASTE_APPS_SCRIPT_EXEC_URL_HERE';
const FIRMS = { AKJ: 'M/s Anil Kumar Jain', JA: 'Jinendra Agency', PB: 'Patwari Brothers', UNKNOWN: 'जाँचना है' };
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }

let TOKEN = ls('nsb_tok'), bills = [], market = {}, pending = [], filter = '', ask = null, view = 'bills';
const open = new Set();

function toast(m, bad) { const t = $('toast'); t.textContent = m; t.className = bad ? 'bad' : ''; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, bad ? 5000 : 2600); }
function setNote(t, err) { const n = $('note'); n.textContent = t; n.className = err ? 'err' : ''; }

async function api(fn, args) {
  let r;
  try { r = await (await fetch(API, { method: 'POST', body: JSON.stringify({ fn, args: args || {}, token: TOKEN }) })).json(); }
  catch (e) { throw new Error('इंटरनेट या सर्वर से जवाब नहीं आया, फिर कोशिश करें।'); }
  if (r.ok) return r.data;
  if (r.error === 'AUTH') { signOut(); throw new Error('फिर से लॉग इन करें।'); }
  throw new Error(r.error);
}

/* ---------- login (checked on the server) ---------- */
let mode = 'pin';
function gateMode(m) {
  mode = m;
  const setup = m !== 'pin';
  $('lcode').hidden = m !== 'code';
  $('gcode').required = m === 'code';
  $('gpin').closest('label').hidden = m === 'send';
  $('gpin').required = m !== 'send';
  $('lpin').textContent = setup ? 'नया PIN (4 से 6 अंक)' : 'PIN';
  $('gpin').autocomplete = setup ? 'new-password' : 'current-password';
  $('gsub').textContent = m === 'pin' ? 'लॉग इन करें' : m === 'send' ? 'PIN बनाने के लिए umang@jinovate.com पर कोड भेजेंगे' : 'ईमेल का कोड और नया PIN डालें';
  $('gbtn').textContent = m === 'pin' ? 'खोलें' : m === 'send' ? 'कोड भेजें' : 'PIN सेव करें';
  $('gswitch').textContent = m === 'pin' ? 'PIN बनाएँ / भूल गए' : 'वापस लॉग इन पर';
  $('gerr').textContent = '';
}
$('gswitch').addEventListener('click', () => gateMode(mode === 'pin' ? 'send' : 'pin'));
$('gform').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('gbtn'); btn.disabled = true; $('gerr').textContent = '';
  const id = $('gid').value.trim();
  try {
    if (mode === 'send') { const r = await api('requestCode', { id }); gateMode('code'); $('gsub').textContent = 'कोड ' + r.sentTo + ' पर भेजा है। कोड और नया PIN डालें।'; $('gcode').focus(); }
    else if (mode === 'code') { const r = await api('setPin', { code: $('gcode').value.trim(), pin: $('gpin').value.trim() }); signIn(r.token); }
    else { const r = await api('login', { id, pin: $('gpin').value.trim() }); signIn(r.token); }
  } catch (err) { $('gerr').textContent = err.message; $('gpin').select(); }
  btn.disabled = false;
});
function signIn(tok) { TOKEN = tok; ls('nsb_tok', tok); ls('nsb_id', $('gid').value.trim()); $('gpin').value = ''; $('gcode').value = ''; $('gate').hidden = true; load(); }
function signOut() { TOKEN = null; ls('nsb_tok', null); bills = []; market = {}; $('gate').hidden = false; gateMode('pin'); }
$('logout').addEventListener('click', async () => { try { await api('logout'); } catch (e) { } signOut(); });

async function load() {
  setNote('बिल लोड हो रहे हैं…');
  try {
    const d = await api('boot');
    bills = d.bills; market = d.market;
    setNote(bills.length + ' बिल सेव हैं। गलत फर्म हो तो ड्रॉपडाउन से बदल दें।');
    render();
  } catch (e) { setNote('बिल लोड नहीं हुए: ' + e.message, 1); }
}

/* ---------- bills ---------- */
function render() {
  const q = $('q').value.trim().toLowerCase();
  for (const f of Object.keys(FIRMS)) {
    const rows = bills.filter(b => b.firm === f);
    $('c-' + f).textContent = rows.length;
    $('t-' + f).textContent = inr(rows.reduce((a, b) => a + (+b.amount || 0), 0));
  }
  document.querySelectorAll('.tile').forEach(t => t.setAttribute('aria-pressed', t.dataset.f === filter));
  const rows = bills.filter(b => (!filter || b.firm === filter) && (!q || [b.party, b.billNo, b.amount, b.date, b.fileName, b.src].join(' ').toLowerCase().includes(q)));
  const p = pending.map(x => `<div class="bill busy"><div class="thumb"></div><div><div class="party">${esc(x.name)}</div><div class="meta ${x.err ? 'err' : ''}">${x.err ? esc(x.err) : '<span class="spin"></span>' + esc(x.step)}</div></div><div class="act">${x.err ? `<button class="btn" data-drop="${x.id}">हटाएँ</button>` : ''}</div></div>`).join('');
  const r = rows.map(b => `<div class="bill" data-id="${esc(b.id)}">
  ${b.scanId ? `<button class="thumb" data-big="${esc(b.id)}" aria-label="बिल की फोटो देखें">फोटो देखें</button>` : `<div class="thumb">${esc(b.src || 'स्कैन')}</div>`}
  <div>
   <div><span class="tag ${esc(b.firm)}">${esc(b.firm === 'UNKNOWN' ? '?' : b.firm)}</span><span class="party">${esc(b.party || 'पार्टी का नाम नहीं मिला')}</span></div>
   <div class="meta">${esc(b.kind || '')}${b.billNo ? ' · बिल ' + esc(b.billNo) : ''}${b.date ? ' · ' + esc(b.date) : ''}${b.gst ? ' · GST ' + esc(inr(b.gst)) : ''}</div>
   <div class="meta">${(b.items || []).length} आइटम${(b.items || []).length ? ': ' + esc(b.items.slice(0, 3).map(i => i.std || i.name).join(', ')) + (b.items.length > 3 ? '…' : '') : ''}</div>
   ${b.note ? `<div class="why err">ध्यान दें: ${esc(b.note)}</div>` : ''}<div class="why">${esc(b.reason || '')}${b.checked ? ' · ✓ आपने पक्का किया' : ''}</div>
  </div>
  <div class="act">
   <span class="amt">${esc(inr(b.amount))}</span>
   <select data-set="${esc(b.id)}" aria-label="फर्म बदलें">${Object.keys(FIRMS).map(f => `<option value="${f}" ${f === b.firm ? 'selected' : ''}>${f === 'UNKNOWN' ? '? पता नहीं' : f + ' · ' + FIRMS[f]}</option>`).join('')}</select>
   ${ask === b.id ? `<button class="btn" data-del="${esc(b.id)}" style="color:var(--warn)">हाँ, हटाएँ</button><button class="btn" data-no="1">नहीं</button>` : `<button class="btn" data-ask="${esc(b.id)}">हटाएँ</button>`}
  </div></div>`).join('');
  $('list').innerHTML = p + r || `<div class="empty">${bills.length ? 'इस फ़िल्टर में कोई बिल नहीं।' : 'अभी कोई बिल नहीं है। ऊपर से पहला बिल डालिए।'}</div>`;
  renderRates();
}

const b64 = blob => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = no; fr.readAsDataURL(blob); });
async function toImage(file) {
  if (file.type === 'application/pdf') {
    if (!window.pdfjsLib) throw new Error('PDF पढ़ने वाला हिस्सा लोड नहीं हुआ, पेज रीफ़्रेश करें।');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const v = page.getViewport({ scale: 1 }); const sc = Math.min(2.5, 1800 / Math.max(v.width, v.height));
    const vp = page.getViewport({ scale: sc }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  }
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}

async function processFile(file) {
  const item = { id: crypto.randomUUID(), name: file.name, step: 'फोटो तैयार कर रहे हैं…' };
  pending.unshift(item); render();
  try {
    const jpg = await toImage(file);
    const args = { fileName: file.name, image: await b64(jpg) };
    if (file.type === 'application/pdf' && file.size < 8e6) { args.original = await b64(file); args.originalMime = file.type; }
    item.step = 'बिल सेव कर रहे हैं, Claude पढ़ रहा है…'; render();
    const doc = await api('addBill', args);
    pending = pending.filter(x => x !== item);
    if (!bills.some(b => b.id === doc.id)) bills.unshift(doc);
    render();
  } catch (e) { item.err = 'नहीं पढ़ पाए: ' + (e.message || e); render(); }
}
let queue = Promise.resolve();
function addFiles(list) { for (const f of list) if (/^image\/|pdf$/.test(f.type)) queue = queue.then(() => processFile(f)); }

$('file').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
const drop = $('drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
$('tiles').addEventListener('click', e => { const t = e.target.closest('.tile'); if (!t) return; filter = filter === t.dataset.f ? '' : t.dataset.f; render(); });
$('all').addEventListener('click', () => { filter = ''; $('q').value = ''; render(); });
$('q').addEventListener('input', render);
$('list').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.big) {
    $('big').removeAttribute('src'); $('big').hidden = true; $('bigmsg').textContent = 'फोटो आ रही है…'; $('dlg').showModal();
    try { const r = await api('img', { id: t.dataset.big }); $('big').src = 'data:' + r.mime + ';base64,' + r.data; $('big').hidden = false; $('bigmsg').textContent = ''; }
    catch (err) { $('bigmsg').textContent = err.message; }
    return;
  }
  if (t.dataset.ask) { ask = t.dataset.ask; render(); return; }
  if (t.dataset.no) { ask = null; render(); return; }
  if (t.dataset.drop) { pending = pending.filter(x => x.id !== t.dataset.drop); render(); return; }
  if (t.dataset.del) {
    const id = t.dataset.del; ask = null; t.disabled = true;
    try { await api('deleteBill', { id }); bills = bills.filter(x => x.id !== id); render(); toast('बिल हटा दिया।'); }
    catch (err) { setNote('हटा नहीं पाए: ' + err.message, 1); render(); }
  }
});
$('list').addEventListener('change', async e => {
  const id = e.target.dataset.set; if (!id) return;
  const firm = e.target.value; const b = bills.find(x => x.id === id); if (!b) return;
  e.target.disabled = true;
  try { await api('setFirm', { id, firm }); b.firm = firm; b.checked = true; toast('फर्म बदल दी: ' + firm); }
  catch (err) { setNote('बदल नहीं पाए: ' + err.message, 1); }
  render();
});
$('dlg').addEventListener('click', () => $('dlg').close());
const csvOf = rows => rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
$('copy').addEventListener('click', async () => {
  const rows = bills.filter(b => !filter || b.firm === filter);
  const csv = csvOf([['फर्म', 'खरीद/बिक्री', 'पार्टी', 'बिल नंबर', 'तारीख', 'रकम', 'GST', 'फाइल/पेज'], ...rows.map(b => [b.firm, b.kind, b.party, b.billNo, b.date, b.amount, b.gst, b.fileName || b.src])]);
  try { await navigator.clipboard.writeText(csv); setNote(rows.length + ' बिल CSV में कॉपी हो गए। Excel या Google Sheet में पेस्ट करें।'); } catch (e) { setNote('कॉपी नहीं हो पाया।', 1); }
});

/* ---------- परचेज रेट लिस्ट ---------- */
const keyOf = i => ((i.std || i.name) + '|' + (i.unit || '')).toLowerCase().replace(/\s+/g, ' ').trim();
const hid = k => { let h = 2166136261; for (const c of k) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return 'm' + (h >>> 0).toString(36); };
function itemRows() {
  const m = new Map();
  for (const b of bills) {
    if (filter && b.firm !== filter) continue;
    for (const i of b.items || []) {
      if (!(i.rate > 0)) continue; const k = keyOf(i);
      if (!m.has(k)) m.set(k, { key: k, id: hid(k), name: i.std || i.name, unit: i.unit, buys: [] });
      m.get(k).buys.push({ date: b.date, party: b.party, firm: b.firm, billNo: b.billNo, at: b.createdAt || 0, qty: i.qty, rate: i.rate, gstPct: i.gstPct, raw: i.name });
    }
  }
  return [...m.values()].map(r => {
    r.buys.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at); const rs = r.buys.map(x => x.rate);
    r.last = r.buys[0]; r.prev = r.buys.find(x => x.rate !== r.last.rate); r.min = Math.min(...rs); r.max = Math.max(...rs); r.avg = rs.reduce((a, b) => a + b, 0) / rs.length;
    r.qty = r.buys.reduce((a, b) => a + (b.qty || 0), 0); r.spend = r.buys.reduce((a, b) => a + (b.qty || 0) * b.rate, 0);
    r.best = r.buys.reduce((a, b) => b.rate < a.rate ? b : a); r.mk = market[r.id]; return r;
  }).sort((a, b) => b.spend - a.spend);
}
function verdict(r) {
  const k = r.mk; if (!k || !(k.typical > 0)) return '';
  const d = (r.last.rate - k.typical) / k.typical * 100;
  const c = r.last.rate < (k.low || k.typical) * 0.98 ? 'lo' : r.last.rate > (k.high || k.typical) * 1.02 ? 'hi' : 'ok';
  const t = { lo: 'मार्केट से सस्ता', ok: 'मार्केट के बराबर', hi: 'मार्केट से महँगा' }[c];
  return `<span class="v ${c}">${t} ${d > 0 ? '+' : ''}${d.toFixed(0)}%</span>`;
}
function renderRates() {
  const q = $('rq').value.trim().toLowerCase();
  const rows = itemRows().filter(r => !q || (r.name + ' ' + r.buys.map(b => b.party + ' ' + b.raw).join(' ')).toLowerCase().includes(q));
  $('rnote').textContent = rows.length ? `${rows.length} आइटम${filter ? ' · सिर्फ़ ' + filter : ''}। करंट रेट = सबसे नए बिल की रेट। आइटम पर दबाएँ तो पहले किस-किस रेट में आया, सब खुलेगा। सबसे ज़्यादा खर्च वाले आइटम ऊपर हैं।` : 'अभी कोई आइटम नहीं। बिल टैब में बिल डालने पर यहाँ आइटम अपने आप आएँगे।';
  $('rt').innerHTML = rows.length ? `<thead><tr><th>आइटम</th><th>यूनिट</th><th class="n">करंट रेट</th><th class="n">सबसे कम</th><th class="n">सबसे ज़्यादा</th><th class="n">औसत</th><th class="n">कुल खरीद</th><th>सबसे सस्ता किससे</th><th>मार्केट भाव</th><th>तुलना</th></tr></thead><tbody>` + rows.map(r => {
    const k = r.mk; const mk = k ? (k.typical > 0 ? `${esc(inr(k.low))}–${esc(inr(k.high))}<div class="small meta">${esc(k.note || '')}</div><div class="src small">${(k.sources || []).filter(s => /^https:\/\//.test(s.url || '')).slice(0, 2).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc((s.title || 'स्रोत').slice(0, 30))}</a>`).join('')}</div><button class="btn small" data-mk="${r.id}">फिर देखें</button>` : `<span class="meta">${esc(k.note || 'नहीं मिला')}</span> <button class="btn small" data-mk="${r.id}">फिर देखें</button>`) : `<button class="btn" data-mk="${r.id}">देखें</button>`;
    const head = `<tr class="it" data-open="${r.id}"><td><b>${esc(r.name)}</b><div class="small meta">${r.buys.length} बार खरीदा · ${esc(r.last.date || '')}</div></td><td>${esc(r.unit)}</td><td class="n"><b>${esc(inr(r.last.rate))}</b>${r.prev && r.prev.rate !== r.last.rate ? `<div class="small ${r.last.rate > r.prev.rate ? 'err' : ''}">${r.last.rate > r.prev.rate ? '↑' : '↓'} पहले ${esc(inr(r.prev.rate))}</div>` : ''}</td><td class="n">${esc(inr(r.min))}</td><td class="n">${esc(inr(r.max))}</td><td class="n">${esc(inr(r.avg))}</td><td class="n">${esc(r.qty)} ${esc(r.unit)}<div class="small meta">${esc(inr(r.spend))}</div></td><td>${esc(r.best.party)}<div class="small meta">${esc(inr(r.best.rate))}</div></td><td>${mk}</td><td>${verdict(r)}</td></tr>`;
    const hist = open.has(r.id) ? r.buys.map(b => `<tr class="hist"><td colspan="2">${esc(b.date)} · ${esc(b.firm)}</td><td class="n">${esc(inr(b.rate))}</td><td colspan="3">${esc(b.party)}${b.billNo ? ' · बिल ' + esc(b.billNo) : ''}</td><td class="n">${esc(b.qty)}</td><td colspan="3" class="small">बिल पर: ${esc(b.raw)} · GST ${esc(b.gstPct)}%</td></tr>`).join('') : '';
    return head + hist;
  }).join('') + '</tbody>' : '';
}
async function checkMarket(r) {
  const btn = document.querySelector(`[data-mk="${r.id}"]`); if (btn) { btn.disabled = true; btn.textContent = 'ढूँढ़ रहे हैं…'; }
  try { market[r.id] = await api('market', { id: r.id, key: r.key, name: r.name, unit: r.unit }); renderRates(); }
  catch (e) { if (btn) { btn.disabled = false; btn.textContent = 'फिर देखें'; } $('rnote').textContent = 'मार्केट रेट नहीं मिला: ' + e.message; throw e; }
}
$('rt').addEventListener('click', e => {
  const b = e.target.closest('[data-mk]');
  if (b) { e.stopPropagation(); const r = itemRows().find(x => x.id === b.dataset.mk); if (r) checkMarket(r).catch(() => { }); return; }
  if (e.target.closest('a')) return;
  const t = e.target.closest('[data-open]'); if (!t) return;
  const id = t.dataset.open; open.has(id) ? open.delete(id) : open.add(id); renderRates();
});
$('rq').addEventListener('input', renderRates);
$('mkall').addEventListener('click', async () => {
  const todo = itemRows().filter(r => !r.mk); const btn = $('mkall'); btn.disabled = true;
  try { for (const [n, r] of todo.entries()) { btn.textContent = `देख रहे हैं ${n + 1}/${todo.length}`; await checkMarket(r); } } catch (e) { }
  btn.disabled = false; btn.textContent = 'सबका मार्केट रेट देखें';
});
$('rcopy').addEventListener('click', async () => {
  const rows = itemRows();
  const csv = csvOf([['आइटम', 'यूनिट', 'आखिरी रेट', 'सबसे कम', 'सबसे ज़्यादा', 'औसत', 'कितनी बार', 'कुल मात्रा', 'कुल खर्च', 'सबसे सस्ता सप्लायर', 'मार्केट कम', 'मार्केट ज़्यादा', 'मार्केट आम'], ...rows.map(r => [r.name, r.unit, r.last.rate, r.min, r.max, r.avg.toFixed(2), r.buys.length, r.qty, r.spend.toFixed(2), r.best.party, r.mk?.low ?? '', r.mk?.high ?? '', r.mk?.typical ?? ''])]);
  try { await navigator.clipboard.writeText(csv); $('rnote').textContent = rows.length + ' आइटम CSV में कॉपी हो गए।'; } catch (e) { $('rnote').textContent = 'कॉपी नहीं हो पाया।'; }
});

function route() {
  view = location.hash === '#rates' ? 'rates' : 'bills';
  $('v-bills').hidden = view !== 'bills'; $('v-rates').hidden = view !== 'rates';
  document.querySelectorAll('#tabs a').forEach(a => a.dataset.v === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
addEventListener('hashchange', route); route();

$('gid').value = ls('nsb_id') || '';
if (TOKEN) { $('gate').hidden = true; load(); }
else (async () => {
  gateMode('pin');
  try { const s = await api('pinStatus'); if (!s.hasPin) { gateMode('send'); $('gsub').textContent = 'पहली बार: अपना PIN बनाएँ। कोड umang@jinovate.com पर आएगा।'; } } catch (e) { }
  setTimeout(() => $(mode === 'pin' ? 'gpin' : 'gid').focus(), 0);
})();
