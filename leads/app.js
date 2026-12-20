/* Jinovate Lead Desk – screens. This file is public and holds no data; everything comes from the API after login. */
'use strict';
const API = 'https://script.google.com/macros/s/AKfycbyY4E4qjZfkIbuJs80n_y4xpfZwcj0j02Phd0OkIkFu8_T0XMF95E8h0MD3oYxrbHl7jg/exec';
const COLOR = { 'New': '#B4BCCB', 'Contact details not found': '#A0764A', 'Not reachable': '#7B8499', 'Called': '#2F6FDE', 'Interested': '#D99000', 'Meeting': '#7B4BD1', 'Proposal sent': '#D9601A', 'Won': '#16875A', 'Not interested': '#BE2A2A' };
const CLOSED = ['Won', 'Not interested'];
const LF = ['cin', 'status', 'phone', 'contact_person', 'email', 'next_follow_up', 'remarks', 'assigned_to', 'updated_by', 'updated_at'];
const EDIT = ['status', 'phone', 'contact_person', 'email', 'next_follow_up', 'remarks'];
const PAGE = 25;

let TOKEN = ls('jld_tok'), B = null, COS = [], BY = new Map(), L = new Map(), LOADING = '';
const V = { tab: 'today', q: '', status: '', who: '', y1: '', y2: '', p1: '', p2: '', page: 0, period: 'week', filters: false, login: 'pin', email: ls('jld_email') || '' };
let STATS = null, USERS = null, IMPORT = null, CUR = null, syncing = false;

/* ---------- small helpers ---------- */
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n || 0).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = s => s ? +s.slice(8, 10) + ' ' + MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4) : '';
const ymd = d => d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const nameOf = e => e ? ((B.users.find(u => u.email === e) || {}).name || e) : '';
const isAdmin = () => B.me.role === 'ADMIN';
const pill = s => `<span class="pill" style="--c:${COLOR[s]}">${esc(s)}</span>`;
function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad' : ''; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, bad ? 5000 : 2600); }
/* First dialable number: "98450 12345 / 080-123" → 9845012345 */
function dial(p) { const a = String(p || '').split(/[,\/]/).map(x => (x.trim()[0] === '+' ? '+' : '') + x.replace(/\D/g, '')).find(x => x.replace('+', '').length >= 8); return a || ''; }
function wa(p) { const d = dial(p).replace('+', '').replace(/^0/, ''); return /^[6-9]\d{9}$/.test(d) ? '91' + d : /^91[6-9]\d{9}$/.test(d) ? d : ''; }

async function api(fn, args) {
  let r;
  try { r = await (await fetch(API, { method: 'POST', body: JSON.stringify({ fn, args: args || {}, token: TOKEN }) })).json(); }
  catch (e) { throw new Error('Internet ya server se jawab nahi aaya – dobara try karo'); }
  if (r.ok) return r.data;
  if (r.error === 'LOGIN') { signOut(); throw new Error('Dobara login karo'); }
  throw new Error(r.error);
}

/* ---------- company list kept on the device (public MCA data only; phones and notes are never stored) ---------- */
function idb(mode, f) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('jld', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onerror = () => no(o.error);
    o.onsuccess = () => { const t = o.result.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = () => no(t.error); };
  });
}
async function loadCompanies(fresh) {
  let rows = [];
  if (!fresh) try { rows = (await idb('readonly', s => s.get('cos'))) || []; } catch (e) { /* private mode: load from server */ }
  if (rows.length > B.companies) rows = [];
  const had = rows.length;
  if (had) setCompanies(rows);
  let total = B.companies;
  while (rows.length < total) {
    LOADING = `Company list aa rahi hai… ${num(rows.length)} / ${num(total)}`; if (!COS.length) render();
    const r = await api('companies', { from: rows.length, n: 5000 });
    if (!TOKEN) return;
    total = r.total; if (!r.rows.length) break;
    rows = rows.concat(r.rows);
  }
  LOADING = '';
  if (rows.length !== had || !had) { setCompanies(rows); idb('readwrite', s => s.put(rows, 'cos')).catch(() => {}); }
  render();
}
function setCompanies(rows) {
  COS = rows.map(r => ({ cin: r[0], name: r[1], date: r[2], cap: +r[3] || 0, area: r[4], pin: r[5], city: r[6], s: (r[0] + ' ' + r[1] + ' ' + r[4] + ' ' + r[5]).toLowerCase() }));
  COS.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.cin < b.cin ? -1 : 1);
  BY = new Map(COS.map(c => [c.cin, c]));
}
function setLead(r) { const o = {}; LF.forEach((k, i) => { o[k] = r[i]; }); L.set(o.cin, o); return o; }
const lead = cin => L.get(cin) || { cin, status: 'New', phone: '', contact_person: '', email: '', next_follow_up: '', remarks: '', assigned_to: '', updated_by: '', updated_at: '' };

/* ---------- start, login, sync ---------- */
async function start() {
  if (!TOKEN) return render();
  try { useBoot(await api('boot')); } catch (e) { if (TOKEN) { $('#app').innerHTML = `<div class="login"><p>${esc(e.message)}</p><div class="acts"><button class="btn" data-a="retry">Dobara try karo</button></div></div>`; } else { render(); toast(e.message, true); } }
}
function useBoot(d) {
  B = d; L = new Map(); d.leads.forEach(setLead); route(); render();
  loadCompanies().catch(e => { LOADING = e.message; render(); });
}
function signOut() {
  TOKEN = null; B = null; COS = []; L = new Map(); STATS = USERS = IMPORT = CUR = null; V.tab = 'today'; V.login = 'pin';
  ls('jld_tok', null); try { Object.keys(localStorage).filter(k => k.startsWith('jld_d_')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* storage blocked */ }
  $('#drawer').hidden = true; document.body.style.overflow = ''; history.replaceState(null, '', location.pathname); render();
}
async function sync(loud) {
  if (!B || syncing || document.hidden) return;
  syncing = true;
  try {
    const d = await api('sync', { since: B.at }); if (!B) return;
    const changed = d.leads.filter(r => lead(r[0]).updated_at !== r[9]), newDay = d.today !== B.today;
    const me = d.users.find(u => u.email === B.me.email); if (me) B.me.role = me.role;
    Object.assign(B, { at: d.at, today: d.today, users: d.users }); d.leads.forEach(setLead);
    if (d.companies !== B.companies) { B.companies = d.companies; await loadCompanies(); }
    else if ((changed.length || newDay || loud) && !typing()) render();
    if (loud) toast('Taaza ho gaya');
  } catch (e) { if (loud) toast(e.message, true); } finally { syncing = false; }
}
const typing = () => { const f = document.activeElement; return f && f.closest('main') && /INPUT|SELECT|TEXTAREA/.test(f.tagName); };
setInterval(sync, 90000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

/* ---------- address bar: #tab or #c=CIN, so the phone's Back button closes the company ---------- */
function route() {
  if (!B) return;
  const h = location.hash.slice(1), tabs = ['today', 'all', 'mine', 'pipe'].concat(isAdmin() ? ['admin'] : []);
  if (h.startsWith('c=')) { if (!CUR || CUR.cin !== h.slice(2)) openCo(h.slice(2)); return; }
  if (CUR) closeCo();
  const t = tabs.includes(h) ? h : 'today'; if (t !== V.tab) { V.tab = t; V.page = 0; scrollTo(0, 0); }
}
addEventListener('popstate', () => { if (B) { const was = V.tab, c = CUR; route(); if (was !== V.tab || (c && !CUR)) render(); } });

/* ---------- screens ---------- */
function render() {
  const a = $('#app');
  if (!TOKEN || !B) { a.innerHTML = loginHtml(); return; }
  const tabs = [['today', 'Today'], ['all', 'Companies'], ['mine', 'My leads'], ['pipe', 'Pipeline']].concat(isAdmin() ? [['admin', 'Admin']] : []);
  const body = !COS.length && V.tab !== 'admin' ? `<p class="empty">${esc(LOADING || 'Koi company nahi hai. Admin → CSV import se jodo.')}</p>`
    : { today: todayHtml, all: allHtml, mine: mineHtml, pipe: pipeHtml, admin: adminHtml }[V.tab]();
  a.innerHTML = `<header class="top"><div class="wrap"><img class="logo" src="logo.svg" alt=""><div class="brand">JINOVATE<span>Lead Desk</span></div>
    <nav aria-label="Screens">${tabs.map(t => `<button data-a="tab" data-v="${t[0]}"${V.tab === t[0] ? ' aria-current="page"' : ''}>${t[1]}</button>`).join('')}</nav>
    <div class="me"><span>${esc(B.me.name)}</span><button class="txt" data-a="refresh">Refresh</button><button class="txt" data-a="logout">Logout</button></div></div></header><main class="wrap">${body}</main>`;
}
function loginHtml() {
  const s = V.login, pin = (id, l, ac) => `<label>${l}<input id="${id}" type="password" inputmode="numeric" maxlength="6" autocomplete="${ac}"></label>`;
  return `<form class="login" data-f="login"><img class="logo" style="width:36px;height:54px" src="logo.svg" alt=""><h1 class="brand">JINOVATE<span>Lead Desk</span></h1>
    <label>Email<input id="em" type="email" autocomplete="username" value="${esc(V.email)}" ${s === 'code' ? 'readonly' : ''}></label>
    ${s === 'pin' ? pin('pin', '6 ank ka PIN', 'current-password') : s === 'code' ? `<label>Email par aaya code<input id="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>${pin('pin', 'Naya 6 ank ka PIN', 'new-password')}` : ''}
    <button class="btn">${s === 'pin' ? 'Login' : s === 'ask' ? 'Code bhejo' : 'PIN save karke login'}</button><p class="err" id="lerr" role="alert"></p>
    <button type="button" class="txt" data-a="loginmode">${s === 'pin' ? 'Pehli baar / PIN bhool gaye? Naya PIN banao' : 'Wapas login par'}</button></form>`;
}
function rowHtml(c) {
  const l = lead(c.cin), d = dial(l.phone), f = l.next_follow_up && !CLOSED.includes(l.status);
  const due = f ? ` · <span class="${l.next_follow_up < B.today ? 'late' : ''}">${l.next_follow_up < B.today ? 'Late: ' : l.next_follow_up === B.today ? 'Aaj' : 'Follow-up '}${l.next_follow_up === B.today ? '' : nice(l.next_follow_up)}</span>` : '';
  return `<li class="row"><button class="open" data-a="open" data-v="${esc(c.cin)}"><div class="nm">${esc(c.name)}</div>
    <div class="meta">${c.date.slice(0, 4)} · ${esc(c.area)}</div><div class="meta">${pill(l.status)}${l.contact_person ? ' · ' + esc(l.contact_person) : ''}${l.assigned_to ? ' · ' + esc(nameOf(l.assigned_to)) : ''}${due}</div></button>
    ${d ? `<a class="call" href="tel:${esc(d)}" aria-label="Call ${esc(c.name)}">Call</a>` : ''}</li>`;
}
const listHtml = (a, empty) => a.length ? `<ul class="list">${a.map(rowHtml).join('')}</ul>` : `<p class="empty">${esc(empty)}</p>`;
function paged(a, empty) {
  const n = Math.max(1, Math.ceil(a.length / PAGE)); V.page = Math.min(V.page, n - 1);
  return listHtml(a.slice(V.page * PAGE, (V.page + 1) * PAGE), empty) + (n > 1 ? `<div class="pager"><button class="btn alt" data-a="page" data-v="-1"${V.page ? '' : ' disabled'}>Pichla</button><span>Page ${V.page + 1} / ${num(n)}</span><button class="btn alt" data-a="page" data-v="1"${V.page < n - 1 ? '' : ' disabled'}>Agla</button></div>` : '');
}
const mineL = l => l.assigned_to === B.me.email || (!l.assigned_to && l.updated_by === B.me.email);
function todayHtml() {
  const due = [...L.values()].filter(l => mineL(l) && l.next_follow_up && l.next_follow_up <= B.today && !CLOSED.includes(l.status) && BY.has(l.cin)).sort((a, b) => a.next_follow_up < b.next_follow_up ? -1 : 1).map(l => BY.get(l.cin));
  const dueSet = new Set(due.map(c => c.cin)), mine = [], open = [];
  for (const c of COS) { const l = lead(c.cin); if (l.status !== 'New' || dueSet.has(c.cin) || l.next_follow_up > B.today) continue; if (l.assigned_to === B.me.email) mine.push(c); else if (!l.assigned_to) open.push(c); }
  const ph = c => lead(c.cin).phone ? 0 : 1, first = (x, y) => ph(x) - ph(y); mine.sort(first); open.sort(first);   // number saved → on top; order by date stays within each group
  const ready = mine.filter(c => !ph(c)).length;
  return `<h2>Aaj ke follow-up (${num(due.length)})</h2><p class="sub">Aaj ke aur late wale, sabse purana pehle.</p>${listHtml(due, 'Aaj koi follow-up baaki nahi.')}
    <h2>Agli 15 nayi companies</h2><p class="sub">${mine.length ? `Aapko di hui ${num(mine.length)} companies baaki hain${ready ? `, ${num(ready)} ka number save hai, wahi sabse upar` : ''}. Pehle wahi.` : 'Abhi aapko koi company assign nahi hai, isliye khuli list se.'}</p>${listHtml(mine.concat(open).slice(0, 15), 'Koi untouched company nahi bachi.')}`;
}
function filtered() {
  const q = V.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return COS.filter(c => {
    if (V.y1 && c.date.slice(0, 4) < V.y1) return false; if (V.y2 && c.date.slice(0, 4) > V.y2) return false;
    if (V.p1 !== '' && c.cap < +V.p1) return false; if (V.p2 !== '' && c.cap > +V.p2) return false;
    if (V.status || V.who) { const l = lead(c.cin); if (V.status && l.status !== V.status) return false; if (V.who && (V.who === '-' ? l.assigned_to : l.assigned_to !== V.who)) return false; }
    return q.every(w => c.s.includes(w));
  });
}
const opts = (list, v) => list.map(o => `<option value="${esc(o[0])}"${o[0] === v ? ' selected' : ''}>${esc(o[1])}</option>`).join('');
const people = all => B.users.filter(u => all || u.active).map(u => [u.email, u.name + (u.active ? '' : ' (band)')]);
function allHtml() {
  const a = filtered(), on = ['status', 'who', 'y1', 'y2', 'p1', 'p2'].filter(k => V[k] !== '').length;
  return `<label>Search<input id="q" type="search" placeholder="Naam, CIN, area ya pincode" value="${esc(V.q)}"></label>
    <details class="filters"${V.filters ? ' open' : ''}><summary>Filter${on ? ` (${on} lage hain)` : ''}</summary><div class="grid">
    <label>Status<select data-flt="status">${opts([['', 'Sab']].concat(B.statuses.map(s => [s, s])), V.status)}</select></label>
    <label>Assigned<select data-flt="who">${opts([['', 'Sab'], ['-', 'Kisi ko nahi']].concat(people(true)), V.who)}</select></label>
    <label>Registration saal, se<input data-flt="y1" inputmode="numeric" maxlength="4" value="${esc(V.y1)}"></label><label>Registration saal, tak<input data-flt="y2" inputmode="numeric" maxlength="4" value="${esc(V.y2)}"></label>
    <label>Paid-up ₹, kam se kam<input data-flt="p1" inputmode="numeric" value="${esc(V.p1)}"></label><label>Paid-up ₹, zyada se zyada<input data-flt="p2" inputmode="numeric" value="${esc(V.p2)}"></label></div>
    ${on ? '<button class="txt" data-a="clear">Filter hatao</button>' : ''}</details>
    <div id="res">${resHtml(a)}</div>`;
}
const resHtml = a => `<h2>${num(a.length)} companies</h2><p class="sub">Sabse purani registration pehle.</p>${paged(a, 'Is search mein kuch nahi mila.')}`;
function mineHtml() {
  const a = [...L.values()].filter(l => (l.assigned_to === B.me.email || l.updated_by === B.me.email) && BY.has(l.cin)).sort((x, y) => x.updated_at < y.updated_at ? 1 : x.updated_at > y.updated_at ? -1 : 0).map(l => BY.get(l.cin));
  return `<h2>My leads (${num(a.length)})</h2><p class="sub">Aapko assign ya aapki update ki hui, nayi pehle.</p>${paged(a, 'Abhi kuch nahi. Today se pehli company kholo.')}`;
}

/* ---------- pipeline ---------- */
function range(p) {
  const t = B.today, dow = (new Date(t + 'T12:00:00Z').getUTCDay() + 6) % 7, mon = addDays(t, -dow), m1 = t.slice(0, 8) + '01', pe = addDays(m1, -1);
  return { week: [mon, t], lastweek: [addDays(mon, -7), addDays(mon, -1)], month: [m1, t], lastmonth: [pe.slice(0, 8) + '01', pe], all: ['', ''] }[p];
}
function pipeHtml() {
  const n = {}; B.statuses.forEach(s => { n[s] = 0; }); COS.forEach(c => { n[lead(c.cin).status]++; });
  const st = B.statuses.slice(1), max = Math.max(1, ...st.map(s => n[s])), s = STATS && STATS.period === V.period ? STATS : null;
  if (!s) loadStats();
  const F = [['approached', 'Approached'], ['spoke', 'Baat hui'], ['interested', 'Interested'], ['meeting', 'Meeting'], ['proposal', 'Proposal'], ['won', 'Won']];
  return `<h2>Abhi kahan hai</h2><p class="sub">${num(COS.length - n.New - (n['Contact details not found'] || 0))} companies approach hui, ${num(n['Contact details not found'])} ka contact nahi mila, ${num(n.New)} baaki.</p>
    <div class="bars">${st.map(k => `<button class="bar" data-a="tostatus" data-v="${esc(k)}" style="--c:${COLOR[k]}"><span>${esc(k)}</span><i><b style="width:${n[k] / max * 100}%"></b></i><span class="n">${num(n[k])}</span></button>`).join('')}</div>
    <h2>Kaam ka hisaab</h2><div class="chips">${[['week', 'Is hafte'], ['lastweek', 'Pichla hafta'], ['month', 'Is mahine'], ['lastmonth', 'Pichla mahina'], ['all', 'Shuru se']].map(p => `<button class="chip" data-a="period" data-v="${p[0]}" aria-pressed="${V.period === p[0]}">${p[1]}</button>`).join('')}</div>
    ${!s ? '<p class="empty" style="margin-top:12px">Load ho raha hai…</p>' : s.error ? `<p class="err">${esc(s.error)}</p>` : `<h2>Conversion funnel</h2><p class="sub">Is samay mein kitni companies is stage tak pahunchi. % pichle stage se.</p>
    <div class="bars">${F.map((f, i) => { const v = s.funnel[f[0]], p = i ? s.funnel[F[i - 1][0]] : 0; return `<div class="bar"><span>${f[1]}${i && p ? ` (${Math.round(v / p * 100)}%)` : ''}</span><i><b style="width:${v / Math.max(1, s.funnel.approached) * 100}%"></b></i><span class="n">${num(v)}</span></div>`; }).join('')}</div>
    <h2>Person-wise</h2><div class="scroll"><table><thead><tr><th>Naam</th><th class="n">Updated</th><th class="n">Interested+</th><th class="n">Meetings</th><th class="n">Won</th></tr></thead><tbody>
    ${s.people.length ? s.people.map(p => `<tr><td>${esc(nameOf(p.email))}</td><td class="n">${num(p.updated)}</td><td class="n">${num(p.interested)}</td><td class="n">${num(p.meetings)}</td><td class="n">${num(p.won)}</td></tr>`).join('') : '<tr><td colspan="5">Is samay mein koi update nahi.</td></tr>'}</tbody></table></div>`}`;
}
let statsFor = '';
async function loadStats() {
  const p = V.period; if (statsFor === p) return; statsFor = p;
  const r = range(p); let s; try { s = await api('stats', { from: r[0], to: r[1] }); } catch (e) { s = { error: e.message }; }
  statsFor = ''; if (!B) return; s.period = p; if (V.period === p) { STATS = s; if (V.tab === 'pipe') render(); }
}

/* ---------- admin ---------- */
function adminHtml() {
  if (!USERS) { api('users').then(u => { USERS = u; if (B && V.tab === 'admin') render(); }).catch(e => toast(e.message, true)); }
  const act = people(false), free = COS.filter(c => { const l = lead(c.cin); return l.status === 'New' && !l.assigned_to; }).length;
  return `<h2>Admin</h2>
  <form class="card" data-f="assign"><h3>Companies assign karo</h3><p class="sub">${num(free)} untouched companies abhi kisi ke paas nahi hain.</p><div class="grid">
    <label>Kisko<select name="to" required><option value="">Chuno</option>${opts(act, '')}</select></label><label>Kitni<input name="count" inputmode="numeric" value="200"></label>
    <label>Registration saal, se<input name="yearFrom" inputmode="numeric" maxlength="4" placeholder="koi bhi"></label><label>Registration saal, tak<input name="yearTo" inputmode="numeric" maxlength="4" placeholder="koi bhi"></label>
    <label>Pincode<input name="pincode" inputmode="numeric" maxlength="6" placeholder="koi bhi"></label><label>Kaunsi pehle<select name="order"><option value="">Purani pehle</option><option value="new">Nayi pehle</option></select></label></div>
    <div class="acts"><button class="btn">Assign karo</button></div></form>
  <div class="card"><h3>Team</h3>${!USERS ? '<p class="sub">Load ho raha hai…</p>' : `<ul class="list">${USERS.map(u => `<li class="row"><div class="open"><div class="nm">${esc(u.name)}</div><div class="meta">${esc(u.email)}</div><div class="meta">${u.role === 'ADMIN' ? 'Admin' : 'Caller'} · ${u.active ? (u.hasPin ? 'Active' : 'PIN abhi nahi banaya') : 'Band'}</div></div>${u.email === B.me.email ? '' : `<button class="btn alt" data-a="useractive" data-v="${esc(u.email)}">${u.active ? 'Band karo' : 'Chalu karo'}</button>`}</li>`).join('')}</ul>`}
    <form data-f="user"><div class="grid" style="margin-top:14px"><label>Naam<input name="name" required maxlength="60"></label><label>Email<input name="email" type="email" required></label><label>Role<select name="role"><option value="CALLER">Caller</option><option value="ADMIN">Admin</option></select></label></div><div class="acts"><button class="btn">User jodo</button></div></form></div>
  <form class="card" data-f="transfer"><h3>Ek ke leads doosre ko do</h3><div class="grid"><label>Kiske<select name="from" required><option value="">Chuno</option>${opts(people(true), '')}</select></label><label>Kisko<select name="to" required><option value="">Chuno</option>${opts(act, '')}</select></label></div><div class="acts"><button class="btn alt">Transfer karo</button></div></form>
  <div class="card"><h3>Company CSV import</h3><p class="sub">Columns isi order mein: cin, name, registration_date, paid_up_capital, area, pincode, registered_address, city, state. Jo CIN pehle se hai wo chhod diya jaata hai.</p>
    <label>CSV file<input id="csv" type="file" accept=".csv,text/csv"></label>${IMPORT ? `<p class="note" role="status">${esc(IMPORT.msg)}</p>${IMPORT.rows && IMPORT.rows.length && !IMPORT.busy ? `<button class="btn" data-a="import">${num(IMPORT.rows.length)} companies import karo</button>` : ''}` : ''}</div>
  <div class="card"><h3>Leads export</h3><p class="sub">Assign ya update ki hui sabhi ${num(L.size)} companies. CSV file Excel mein khulti hai.</p><button class="btn alt" data-a="export">Export CSV</button></div>`;
}
function parseCsv(t) {
  const out = []; let row = [], f = '', q = false; t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += c;
  }
  if (f || row.length) { row.push(f.replace(/\r$/, '')); out.push(row); }
  return out.filter(r => r.length > 1 || r[0]);
}
async function readCsv(file) {
  const want = ['cin', 'name', 'registration_date', 'paid_up_capital', 'area', 'pincode', 'registered_address', 'city', 'state'];
  const rows = parseCsv(await file.text()), head = (rows.shift() || []).map(x => x.trim().toLowerCase());
  if (head.join() !== want.join()) { IMPORT = { msg: 'File ke columns match nahi karte. Pehli line honi chahiye: ' + want.join(', ') }; return render(); }
  const seen = new Set(); let dup = 0, bad = 0;
  const good = rows.filter(r => {
    const cin = (r[0] || '').trim().toUpperCase();
    if (r.length !== 9 || !/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(cin) || !/^\d{4}-\d\d-\d\d$/.test(r[2].trim())) { bad++; return false; }
    if (BY.has(cin) || seen.has(cin)) { dup++; return false; } seen.add(cin); return true;
  });
  IMPORT = { rows: good, msg: `${num(good.length)} nayi, ${num(dup)} duplicate (chhodi jayengi), ${num(bad)} galat (CIN ya date YYYY-MM-DD nahi).` }; render();
}
async function runImport() {
  const r = IMPORT.rows; let done = 0, add = 0, dup = 0, bad = 0; IMPORT.busy = true;
  try {
    while (done < r.length) { IMPORT.msg = `Import chal raha hai… ${num(done)} / ${num(r.length)}. Page band mat karo.`; render(); const x = await api('importRows', { rows: r.slice(done, done + 1000) }); add += x.added; dup += x.duplicate; bad += x.invalid; done += 1000; }
    IMPORT = { msg: `Ho gaya: ${num(add)} jodi, ${num(dup)} duplicate, ${num(bad)} galat.` };
  } catch (e) { IMPORT = { msg: `${num(add)} jud gayi, phir ruk gaya: ${e.message}. Wahi file dobara chuno, jo jud chuki hain wo apne aap chhod di jayengi.` }; }
  render(); sync();
}
/* Cells that a spreadsheet could run as a formula get a leading apostrophe; plain phone numbers do not. */
const cell = v => { let s = String(v ?? ''); if (/^[=@\t\r]/.test(s) || (/^[+\-]/.test(s) && !/^[+\-][\d\s()\-\/,]*$/.test(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function exportCsv() {
  const head = ['CIN', 'Company', 'Registration date', 'Paid-up capital', 'Area', 'Pincode', 'City', 'Status', 'Phone', 'Contact person', 'Email', 'Next follow-up', 'Remarks', 'Assigned to', 'Updated by', 'Updated at'];
  const rows = [...L.values()].filter(l => BY.has(l.cin)).map(l => { const c = BY.get(l.cin); return [c.cin, c.name, c.date, c.cap, c.area, c.pin, c.city, l.status, l.phone, l.contact_person, l.email, l.next_follow_up, l.remarks, nameOf(l.assigned_to), nameOf(l.updated_by), l.updated_at.slice(0, 19)]; });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + [head].concat(rows).map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = 'Jinovate Leads ' + B.today + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); toast(num(rows.length) + ' leads export hue');
}

/* ---------- company drawer ---------- */
async function openCo(cin) {
  const c = BY.get(cin);
  if (!c) { if (COS.length) history.replaceState(null, '', '#' + V.tab); else setTimeout(() => { if (B && location.hash === '#c=' + cin && !CUR) openCo(cin); }, 800); return; }
  CUR = { cin, base: { ...lead(cin) }, d: null, back: document.activeElement }; drawDrawer(); $('#drawer h2').focus();
  document.body.style.overflow = 'hidden';
  try {
    const d = await api('open', { cin }); if (!CUR || CUR.cin !== cin) return;
    CUR.d = d; if (d.lead) setLead(d.lead);
    const now = lead(cin);                                  // fresher server values go into the fields that the user has not touched
    EDIT.concat('assigned_to').forEach(k => { const f = $('#drawer').querySelector(`[name=${k}]`); if (f && f.value === CUR.base[k]) { f.value = now[k]; CUR.base[k] = now[k]; } });
    $('#addr').textContent = d.company.registered_address; $('#hist').innerHTML = histHtml(d.history); callLinks();
  } catch (e) { if (CUR && CUR.cin === cin) $('#hist').innerHTML = `<li class="err">${esc(e.message)}</li>`; }
}
function closeCo() { const b = CUR && CUR.back; CUR = null; $('#drawer').hidden = true; $('#drawer').innerHTML = ''; document.body.style.overflow = ''; if (b && b.isConnected) b.focus(); }
function draft(cin) { try { return JSON.parse(ls('jld_d_' + cin)) || {}; } catch (e) { return {}; } }
function histHtml(h) {
  return h.length ? h.map(r => `<li><time>${nice(r[0])}, ${r[0].slice(11, 16)}</time> · <b>${esc(nameOf(r[2]))}</b>\n${r[4] !== r[5] ? esc(r[4] + ' → ' + r[5]) + '\n' : ''}${esc(r[6].replace(/Assigned: (\S+)/, (m, e) => 'Assigned: ' + nameOf(e)))}</li>`).join('') : '<li>Abhi koi history nahi.</li>';
}
function drawDrawer() {
  const c = BY.get(CUR.cin), l = CUR.base, v = { ...l, ...draft(c.cin) };
  const inp = (k, t, x) => `<label>${t}<input name="${k}" value="${esc(v[k])}" ${x}></label>`;
  $('#drawer').innerHTML = `<form class="panel" data-f="save" role="dialog" aria-modal="true" aria-label="${esc(c.name)}"><div class="ph"><h2 tabindex="-1">${esc(c.name)}</h2><button type="button" class="txt" data-a="close">Band karo</button></div>
  <div class="pb"><dl class="facts"><dt>CIN</dt><dd>${esc(c.cin)}</dd><dt>Registered</dt><dd>${nice(c.date)}</dd><dt>Paid-up</dt><dd>₹${num(c.cap)}</dd><dt>Address</dt><dd id="addr">${esc(c.area)}</dd></dl>
  <div class="acts" style="margin:0 0 16px"><span id="calls" class="acts" style="margin:0"></span><a href="https://www.google.com/search?q=${encodeURIComponent(c.name + ' ' + (/bengaluru|bangalore/i.test(c.city) ? 'Bangalore' : c.city) + ' contact')}" target="_blank" rel="noopener noreferrer">Find contact</a></div>
  <div class="grid"><label class="wide">Status<select name="status">${opts(B.statuses.map(s => [s, s]), v.status)}</select></label>
  ${inp('phone', 'Phone', 'type="tel" autocomplete="off" maxlength="60"')}${inp('contact_person', 'Contact person', 'autocomplete="off" maxlength="100"')}${inp('email', 'Email', 'type="email" autocomplete="off" maxlength="120"')}
  <div class="wide">${inp('next_follow_up', 'Next follow-up', 'type="date"')}<div class="chips">${[['Kal', 1], ['3 din', 3], ['1 hafta', 7], ['15 din', 15]].map(x => `<button type="button" class="chip" data-a="plus" data-v="${x[1]}">${x[0]}</button>`).join('')}</div></div>
  <label class="wide">Remarks<textarea name="remarks" maxlength="2000">${esc(v.remarks)}</textarea></label>
  ${isAdmin() ? `<label class="wide">Assigned<select name="assigned_to">${opts([['', 'Kisi ko nahi']].concat(people(true)), v.assigned_to)}</select></label>` : l.assigned_to ? `<p class="meta wide">Assigned: ${esc(nameOf(l.assigned_to))}</p>` : ''}</div>
  <div id="clash"></div><h2>History</h2><ul class="hist" id="hist"><li>Load ho rahi hai…</li></ul></div>
  <div class="pf"><button class="btn" id="save">Save</button></div></form>`;
  $('#drawer').hidden = false; callLinks();
}
function callLinks() {
  const p = $('#drawer [name=phone]'), b = $('#calls'); if (!p || !b) return; const d = dial(p.value), w = wa(p.value);
  b.innerHTML = (d ? `<a class="call" href="tel:${esc(d)}">Call ${esc(d)}</a>` : '') + (w ? `<a href="https://wa.me/${w}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : '');
}
function changes() {
  const ch = {}, old = {}; $('#drawer').querySelectorAll('[name]').forEach(f => { const v = f.value.trim(); if (v !== CUR.base[f.name]) { ch[f.name] = v; old[f.name] = CUR.base[f.name]; } }); return { ch, old };
}
async function save() {
  const cin = CUR.cin, { ch, old } = changes(), b = $('#save');
  if (!Object.keys(ch).length) return toast('Kuch badla nahi');
  b.disabled = true; b.textContent = 'Save ho raha hai…';
  try {
    const r = await api('save', { cin, changes: ch, old }), l = setLead(r.lead), here = CUR && CUR.cin === cin;
    if (r.conflict) {
      if (!here) return;
      EDIT.concat('assigned_to').forEach(k => { const f = $('#drawer').querySelector(`[name=${k}]`); if (f && !(k in ch)) f.value = l[k]; });
      CUR.base = { ...l };
      $('#clash').innerHTML = `<div class="note" role="alert"><b>${esc(nameOf(l.updated_by))} ne isi beech ye badal diya:</b><br>${r.conflict.map(k => esc({ status: 'Status', phone: 'Phone', contact_person: 'Contact', email: 'Email', next_follow_up: 'Follow-up', remarks: 'Remarks', assigned_to: 'Assigned' }[k] + ': ' + ((k === 'assigned_to' ? nameOf(l[k]) : l[k]) || '(khali)'))).join('<br>')}<br>Aapka likha hua upar hai. Wahi rakhna hai to dobara Save dabao.</div>`;
      $('#clash').scrollIntoView({ block: 'center' }); return;
    }
    ls('jld_d_' + cin, null); STATS = null; toast('Save ho gaya'); render();
    if (here) ACT.close();
  } catch (e) { toast(e.message, true); }
  finally { const x = $('#save'); if (x) { x.disabled = false; x.textContent = 'Save'; } }
}

/* ---------- events ---------- */
const ACT = {
  tab(v) { history.pushState(null, '', '#' + v); if (v === 'pipe') STATS = null; route(); render(); },
  open(v) { history.pushState(null, '', '#c=' + v); openCo(v); if (CUR) CUR.pushed = true; },
  close() { if (CUR && CUR.pushed) history.back(); else { history.replaceState(null, '', '#' + V.tab); closeCo(); render(); } },
  page(v) { V.page += +v; render(); scrollTo(0, 0); }, refresh() { STATS = null; USERS = null; sync(true); },
  logout() { const t = TOKEN; api('logout', { t }).catch(() => {}); signOut(); },
  loginmode() { V.email = $('#em').value; V.login = V.login === 'pin' ? 'ask' : 'pin'; render(); },
  retry() { start(); }, clear() { ['status', 'who', 'y1', 'y2', 'p1', 'p2'].forEach(k => { V[k] = ''; }); V.page = 0; render(); },
  tostatus(v) { ACT.clear(); V.q = ''; V.status = v; V.filters = true; ACT.tab('all'); }, period(v) { V.period = v; render(); },
  plus(v) { const f = $('#drawer [name=next_follow_up]'); f.value = addDays(B.today, +v); keep(); },
  import() { runImport(); }, export() { exportCsv(); },
  async useractive(v) {
    const u = USERS.find(x => x.email === v), n = [...L.values()].filter(l => l.assigned_to === v).length;
    try { USERS = await api('userSet', { email: v, active: !u.active }); await sync(); render(); toast(u.active ? `${u.name} ka login band${n ? `. Uske ${num(n)} leads transfer kar do` : ''}` : `${u.name} chalu`); } catch (e) { toast(e.message, true); }
  }
};
function keep() { if (!CUR) return; const { ch } = changes(); ls('jld_d_' + CUR.cin, Object.keys(ch).length ? JSON.stringify(ch) : null); callLinks(); }
document.addEventListener('click', e => {
  if (e.target.id === 'drawer') return ACT.close();
  const b = e.target.closest('[data-a]'); if (b) { e.preventDefault(); ACT[b.dataset.a](b.dataset.v); }
});
document.addEventListener('keydown', e => {
  if (!CUR) return; if (e.key === 'Escape') return ACT.close();
  if (e.key === 'Tab') { const f = [...$('#drawer').querySelectorAll('a,button,input,select,textarea')].filter(x => !x.disabled), a = document.activeElement; if (e.shiftKey ? a === f[0] : a === f[f.length - 1]) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); } }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q' || (t.dataset.flt && t.tagName === 'INPUT')) { if (t.id === 'q') V.q = t.value; else { V[t.dataset.flt] = t.value.replace(/\D/g, ''); } V.page = 0; clearTimeout(V.t); V.t = setTimeout(() => { if ($('#res')) $('#res').innerHTML = resHtml(filtered()); }, 200); }
  else if (t.closest('#drawer')) keep();
});
document.addEventListener('change', e => { const t = e.target; if (t.dataset.flt && t.tagName === 'SELECT') { V[t.dataset.flt] = t.value; V.page = 0; V.filters = true; render(); } else if (t.id === 'csv' && t.files[0]) readCsv(t.files[0]); else if (t.closest('#drawer')) keep(); });
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details.filters')) V.filters = e.target.open; }, true);
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, k = f.dataset.f, b = f.querySelector('.btn:not([type=button])'), o = Object.fromEntries(new FormData(f));
  if (k === 'save') return save();
  if (b.disabled) return; b.disabled = true;
  try {
    if (k === 'login') {
      V.email = $('#em').value.trim().toLowerCase(); ls('jld_email', V.email);
      if (V.login === 'ask') { const m = await api('otp', { email: V.email }); V.login = 'code'; render(); toast(m); return; }
      const d = await api(V.login === 'pin' ? 'login' : 'setPin', { email: V.email, pin: $('#pin').value, otp: V.login === 'code' ? $('#otp').value : '' });
      TOKEN = d.token; ls('jld_tok', TOKEN); useBoot(d.boot);
    } else if (k === 'assign') { const r = await api('bulkAssign', { ...o, newest: o.order === 'new' }); await sync(); render(); toast(`${num(r.assigned)} companies ${r.name} ko di`); }
    else if (k === 'user') { USERS = await api('userAdd', o); await sync(); render(); toast(`${o.name} jud gaye. Wo login page par "Naya PIN banao" dabayein`); }
    else if (k === 'transfer') { const r = await api('transfer', o); await sync(); render(); toast(`${num(r.moved)} leads transfer hue`); }
  } catch (x) { if (k === 'login') { const p = $('#lerr'); if (p) p.textContent = x.message; } else toast(x.message, true); }
  finally { b.disabled = false; }
});
start();
