/* Nawa Shop बिल डेस्क – screens. This file is public and holds no data or keys; everything comes from the server after login. */
'use strict';
const API = 'https://script.google.com/macros/s/AKfycbzyFe0KFm7IigHxOzPuWAbr4C13WZqdO5Yw62KZIAO-r6yvLr1IdbGcgz7JQBaGm8Xd/exec';
const FIRMS = { AKJ: 'M/s Anil Kumar Jain', JA: 'Jinendra Agency', PB: 'Patwari Brothers', UNKNOWN: 'जाँचना है' };
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }

let TOKEN = ls('nsb_tok'), bills = [], market = {}, editing = null, filter = '', ask = null, view = 'bills';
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
  const p = '';
  const r = rows.map(b => `<div class="bill" data-id="${esc(b.id)}">
  <div class="thumb">${esc(b.src || '')}</div>
  <div>
   <div><span class="tag ${esc(b.firm)}">${esc(b.firm === 'UNKNOWN' ? '?' : b.firm)}</span><span class="party">${esc(b.party || 'पार्टी का नाम नहीं मिला')}</span></div>
   <div class="meta">${esc(b.kind || '')}${b.billNo ? ' · बिल ' + esc(b.billNo) : ''}${b.date ? ' · ' + esc(b.date) : ''}${b.gst ? ' · GST ' + esc(inr(b.gst)) : ''}</div>
   <div class="meta">${(b.items || []).length} आइटम${(b.items || []).length ? ': ' + esc(b.items.slice(0, 3).map(i => i.std || i.name).join(', ')) + (b.items.length > 3 ? '…' : '') : ''}</div>
   ${b.note ? `<div class="why err">ध्यान दें: ${esc(b.note)}</div>` : ''}<div class="why">${esc(b.reason || '')}${b.checked ? ' · ✓ आपने पक्का किया' : ''}</div>
  </div>
  <div class="act">
   <span class="amt">${esc(inr(b.amount))}</span>
   <select data-set="${esc(b.id)}" aria-label="फर्म बदलें">${Object.keys(FIRMS).map(f => `<option value="${f}" ${f === b.firm ? 'selected' : ''}>${f === 'UNKNOWN' ? '? पता नहीं' : f + ' · ' + FIRMS[f]}</option>`).join('')}</select>
   <button class="btn" data-edit="${esc(b.id)}">बदलें</button>
   ${ask === b.id ? `<button class="btn" data-del="${esc(b.id)}" style="color:var(--warn)">हाँ, हटाएँ</button><button class="btn" data-no="1">नहीं</button>` : `<button class="btn" data-ask="${esc(b.id)}">हटाएँ</button>`}
  </div></div>`).join('');
  $('list').innerHTML = p + r || `<div class="empty">${bills.length ? 'इस फ़िल्टर में कोई बिल नहीं।' : 'अभी कोई बिल नहीं है। ऊपर से पहला बिल डालिए।'}</div>`;
  renderRates();
}

$('tiles').addEventListener('click', e => { const t = e.target.closest('.tile'); if (!t) return; filter = filter === t.dataset.f ? '' : t.dataset.f; render(); });
$('all').addEventListener('click', () => { filter = ''; $('q').value = ''; render(); });
$('q').addEventListener('input', render);
$('list').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.edit) { openForm(bills.find(x => x.id === t.dataset.edit)); return; }
  if (t.dataset.ask) { ask = t.dataset.ask; render(); return; }
  if (t.dataset.no) { ask = null; render(); return; }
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
const csvOf = rows => rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
$('copy').addEventListener('click', async () => {
  const rows = bills.filter(b => !filter || b.firm === filter);
  const csv = csvOf([['फर्म', 'खरीद/बिक्री', 'पार्टी', 'बिल नंबर', 'तारीख', 'रकम', 'GST', 'पेज/स्रोत', 'नोट'], ...rows.map(b => [b.firm, b.kind, b.party, b.billNo, b.date, b.amount, b.gst, b.src, b.note])]);
  try { await navigator.clipboard.writeText(csv); setNote(rows.length + ' बिल CSV में कॉपी हो गए। Excel या Google Sheet में पेस्ट करें।'); } catch (e) { setNote('कॉपी नहीं हो पाया।', 1); }
});


/* ---------- बिल हाथ से जोड़ना / बदलना ---------- */
const r2 = n => Math.round((+n || 0) * 100) / 100;
function fillLists() {
  const items = new Set(), parties = new Set();
  for (const b of bills) { if (b.party) parties.add(b.party); for (const i of b.items || []) if (i.std || i.name) items.add(i.std || i.name); }
  $('ditem').innerHTML = [...items].sort().map(x => `<option value="${esc(x)}">`).join('');
  $('dparty').innerHTML = [...parties].sort().map(x => `<option value="${esc(x)}">`).join('');
}
function rowHtml(i) {
  i = i || {};
  return `<tr data-raw="${esc(i.std && i.name !== i.std ? i.name : '')}" data-note="${esc(i.note || '')}"><td><input class="iname" list="ditem" value="${esc(i.std || i.name || '')}" aria-label="आइटम"></td><td><input class="iunit" list="dunit" value="${esc(i.unit || '')}" aria-label="यूनिट" style="width:80px"></td><td><input class="iqty" type="number" step="any" inputmode="decimal" value="${i.qty ?? ''}" aria-label="मात्रा"></td><td><input class="irate" type="number" step="any" inputmode="decimal" value="${i.rate ?? ''}" aria-label="रेट"></td><td><input class="igst" type="number" step="any" inputmode="decimal" value="${i.gstPct ?? ''}" aria-label="GST %" style="width:70px"></td><td><input class="iamt" type="number" step="any" inputmode="decimal" value="${i.amount ?? ''}" aria-label="रकम"></td><td><button class="btn" type="button" data-rm="1" aria-label="आइटम हटाएँ">✕</button></td></tr>`;
}
function openForm(b) {
  editing = b || null; fillLists();
  $('etitle').textContent = b ? 'बिल बदलें' + (b.src ? ' (' + b.src + ')' : '') : 'नया बिल';
  $('ffirm').value = b ? b.firm : (filter && filter !== 'UNKNOWN' ? filter : 'AKJ');
  $('fparty').value = b ? b.party : ''; $('fbill').value = b ? b.billNo : ''; $('fdate').value = b ? b.date : new Date().toISOString().slice(0, 10);
  $('fgst').value = b ? b.gst : ''; $('famt').value = b ? b.amount : ''; $('fnote').value = b ? b.note || '' : ''; $('ferr').textContent = '';
  $('frows').innerHTML = (b && b.items.length ? b.items : [null, null, null]).map(rowHtml).join('');
  $('famt').dataset.auto = b ? '' : '1'; $('fgst').dataset.auto = b ? '' : '1';
  $('ed').showModal(); $('fparty').focus();
}
function readRows() {
  return [...$('frows').querySelectorAll('tr')].map(tr => {
    const v = c => tr.querySelector(c).value.trim();
    const std = v('.iname'); if (!std) return null;
    const o = { std, name: tr.dataset.raw || std, unit: v('.iunit'), qty: +v('.iqty') || 0, rate: +v('.irate') || 0, gstPct: +v('.igst') || 0, amount: v('.iamt') === '' ? '' : +v('.iamt') };
    if (tr.dataset.note) o.note = tr.dataset.note;
    return o;
  }).filter(Boolean);
}
function recalc(e) {
  const tr = e && e.target.closest('tr');
  if (tr && e.target.matches('.iqty,.irate,.igst')) {
    const q = +tr.querySelector('.iqty').value || 0, r = +tr.querySelector('.irate').value || 0, g = +tr.querySelector('.igst').value || 0;
    if (q && r) tr.querySelector('.iamt').value = r2(q * r * (1 + g / 100));
  }
  const rows = readRows(); let tot = 0, gst = 0;
  for (const i of rows) { const a = i.amount === '' ? i.qty * i.rate * (1 + i.gstPct / 100) : i.amount; tot += a; gst += a - a / (1 + i.gstPct / 100); }
  if ($('famt').dataset.auto) $('famt').value = r2(tot) || '';
  if ($('fgst').dataset.auto) $('fgst').value = r2(gst) || '';
}
$('add').addEventListener('click', () => openForm(null));
$('addrow').addEventListener('click', () => { $('frows').insertAdjacentHTML('beforeend', rowHtml()); $('frows').lastElementChild.querySelector('input').focus(); });
$('frows').addEventListener('input', recalc);
$('frows').addEventListener('click', e => { if (e.target.dataset.rm) { e.target.closest('tr').remove(); recalc(); } });
$('famt').addEventListener('input', () => { $('famt').dataset.auto = ''; });
$('fgst').addEventListener('input', () => { $('fgst').dataset.auto = ''; });
$('fcancel').addEventListener('click', () => $('ed').close());
$('ef').addEventListener('submit', async e => {
  e.preventDefault();
  const args = { firm: $('ffirm').value, party: $('fparty').value.trim(), billNo: $('fbill').value.trim(), date: $('fdate').value, gst: +$('fgst').value || 0, amount: +$('famt').value || 0, note: $('fnote').value.trim(), items: readRows() };
  if (editing) { args.id = editing.id; args.kind = editing.kind; }
  if (!args.party) { $('ferr').textContent = 'पार्टी का नाम डालें।'; return; }
  if (!args.amount && !args.items.length) { $('ferr').textContent = 'कम से कम एक आइटम या कुल रकम डालें।'; return; }
  const btn = $('fsave'); btn.disabled = true; btn.textContent = 'सेव हो रहा है…';
  try {
    const doc = await api('saveBill', args);
    const k = bills.findIndex(x => x.id === doc.id);
    if (k >= 0) bills[k] = doc; else bills.unshift(doc);
    $('ed').close(); render(); toast(editing ? 'बिल बदल दिया।' : 'बिल जुड़ गया।');
  } catch (err) { $('ferr').textContent = err.message; }
  btn.disabled = false; btn.textContent = 'सेव करें';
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
