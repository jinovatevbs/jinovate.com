/* Jinovate Business Solutions (www.jinovate.com/app) – ek app, kai clients.
   Login: Jinovate ka diya code + password. Har client ka data alag sheet mein (backend Apps Script).
   Pehla module: Doodh delivery tracking + counter sale (sirf quantity, koi rate/bill nahi). */
'use strict';
var API_URL = 'https://script.google.com/macros/s/AKfycbzUCdffQO5Kg4PcfD3jXKZYNJ9zlp3_E37qmP49tCS4oxUpuCKZBu5k6aUOZqsyaGyx/exec';
var LS = { s: 'jbs_session', lang: 'jbs_lang', out: 'jbs_outbox', pc: 'jbs_pc_' };

/* ---------- small helpers ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false; clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 3200); }
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p || 25); } catch (e) {} }
function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function today() { return ymd(new Date()); }
function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
function showDate(s) { return s ? s.split('-').reverse().join('-') : ''; }
function L(n) { n = Math.round((+n || 0) * 100) / 100; return (n === 0.5 ? '½' : n === 1.5 ? '1½' : n === 2.5 ? '2½' : String(n)) + ' L'; }
function Q(n) { return String(Math.round((+n || 0) * 100) / 100); }
var COW = '🐄', BH = '🐃';
function pills(c, b) { var h = ''; if (c) h += '<span class="pill">' + COW + ' ' + L(c) + '</span> '; if (b) h += '<span class="pill bh">' + BH + ' ' + L(b) + '</span>'; return h || '<span class="pill" style="background:#FDE8E6;color:#B42318">0</span>'; }
function hno(a) { var m = String(a || '').match(/(?:h\.?\s*no\.?|house|makan|मकान|#)\s*[:.-]?\s*([0-9]+[a-z]?(?:[-\/][0-9a-z]+)?)/i) || String(a || '').match(/\b([0-9]+[a-z]?)\s*$/i); return m ? m[1] : ''; }
var IC = { menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', back: '<path d="M15 5l-7 7 7 7"/>', refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',
  route: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>', shop: '<path d="M4 9l2-5h12l2 5M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>', day: '<path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', aaj: '<path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/>' };
function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }

/* ---------- language (staff ke liye Hindi) ---------- */
function HI() { return ls(LS.lang) === 'hi'; }
function tx(a, h) { return HI() ? h : a; }
function shiftName(s) { return s === 'Subh' ? tx('☀️ Subh', '☀️ सुबह') : tx('🌙 Sham', '🌙 शाम'); }

/* ---------- state ---------- */
var S = null; // { token, user, day, client, clients }
var V = { tab: '', date: today(), shift: new Date().getHours() < 14 ? 'Subh' : 'Sham', cust: null, staff: '', cache: {}, item: null, menu: false, period: 'mtd', from: '', to: '' };
function saveS() { ls(LS.s, S ? JSON.stringify(S) : null); }
try { S = JSON.parse(ls(LS.s) || 'null'); } catch (e) { S = null; }
function role() { return S && S.user ? S.user.role : ''; }
function isJ() { return role() === 'Jinovate'; }
function isOwner() { return role() === 'Owner' || isJ(); }

/* ---------- API + offline outbox ---------- */
function api(action, data) {
  var body = Object.assign({ action: action, token: S && S.token, client: S && S.client }, data || {});
  var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; var tm = setTimeout(function () { ctl && ctl.abort(); }, 30000);
  return fetch(API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { clearTimeout(tm); return r.json(); }, function () { clearTimeout(tm); var e = new Error(tx('Internet nahi chal raha', 'इंटरनेट नहीं चल रहा')); e.net = true; throw e; })
    .then(function (j) {
      if (j && j.ok) return j;
      var m = (j && j.error) || 'Kuch gadbad hui';
      if (m === 'LOGIN') { logout(true); throw new Error(tx('Dobara login karo', 'दोबारा लॉगिन करो')); }
      if (m === 'PROFILE') { S.user.profileDone = false; saveS(); render(); throw new Error(j.msg); }
      throw new Error(m);
    });
}
function outbox() { try { return JSON.parse(ls(LS.out) || '[]'); } catch (e) { return []; } }
function send(action, data) { // staff ki entry: net na ho to phone mein rakho
  return api(action, data).catch(function (e) {
    if (!e.net) throw e; var o = outbox(); o.push({ a: action, d: data, t: Date.now() }); ls(LS.out, JSON.stringify(o)); return { queued: true };
  });
}
function flush() {
  var o = outbox(); if (!o.length || !S) return; var x = o[0];
  api(x.a, x.d).then(function () { var r = outbox(); r.shift(); ls(LS.out, JSON.stringify(r)); V.cache = {}; flush(); if (!outbox().length) { toast(tx('Saari entries chali gayi ✓', 'सारी एंट्री चली गईं ✓')); render(); } })
    .catch(function (e) { if (!e.net) { var r = outbox(); r.shift(); ls(LS.out, JSON.stringify(r)); toast(e.message, true); flush(); } });
}
window.addEventListener('online', flush);

/* ---------- instant open: pichhla data turant, naya peeche se ---------- */
var PEND = {};
function pcKey() { return LS.pc + (S ? S.user.code + '_' + (S.client || '') : ''); }
function pcGet() { try { return JSON.parse(ls(pcKey()) || '{}'); } catch (e) { return {}; } }
function pcPut(k, d) { var c = pcGet(); c[k] = { d: d, t: Date.now() }; var ks = Object.keys(c).sort(function (a, b) { return c[b].t - c[a].t; }); ks.slice(25).forEach(function (z) { delete c[z]; }); try { ls(pcKey(), JSON.stringify(c)); } catch (e) {} }
function staleBar() { var b = $('#stale'); if (b) { b.hidden = !Object.keys(PEND).length; b.textContent = '⟳ ' + tx('Naya data aa raha hai…', 'नया डेटा आ रहा है…'); } }
function typing() { var a = document.activeElement; return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'date'; }
function load(key, fn) {
  if (V.cache[key]) return Promise.resolve(V.cache[key]);
  var old = pcGet()[key];
  if (!old) return fn().then(function (r) { V.cache[key] = r; pcPut(key, r); return r; });
  if (!PEND[key]) {
    PEND[key] = fn().then(function (r) { delete PEND[key]; var ch = JSON.stringify(r) !== JSON.stringify(V.cache[key]); V.cache[key] = r; pcPut(key, r); if (ch && !typing()) render(); else staleBar(); })
      .catch(function () { delete PEND[key]; staleBar(); });
  }
  V.cache[key] = old.d; setTimeout(staleBar, 0); return Promise.resolve(old.d);
}

/* ---------- big ✓ after save ---------- */
var DT = null;
function done(msg, undo) {
  buzz([40, 60, 40]); var o = $('#doneov'); if (o) o.remove(); clearTimeout(DT);
  var d = document.createElement('div'); d.id = 'doneov'; d.className = 'doneov'; d.setAttribute('role', 'status');
  d.innerHTML = '<div class="donecard"><div class="tick">✓</div><p class="dmsg">' + esc(msg) + '</p>' + (undo ? '<button class="btn out" id="undo">↩️ ' + tx('Galti hui? Wapas lo', 'गलती हुई? वापस लो') + '</button>' : '') + '</div>';
  d.onclick = function (e) { if (e.target.id !== 'undo') d.remove(); };
  document.body.appendChild(d);
  if (undo) $('#undo').onclick = function () { d.remove(); undo().then(function () { toast(tx('Wapas le liya', 'वापस ले लिया')); V.cache = {}; render(); }, function (e) { toast(e.message, true); }); };
  DT = setTimeout(function () { d.remove(); }, undo ? 6000 : 1600);
}

/* ---------- header / nav ---------- */
function header(title, sub, back) {
  return '<header class="hdr">' + (back ? '<button class="ib" aria-label="Wapas" data-act="back">' + svg('back') + '</button>' : '<button class="ib" aria-label="Menu" data-act="menu">' + svg('menu') + '</button>') +
    '<div class="t"><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
    (!isOwner() ? '<button class="chipbtn" data-act="lang" aria-label="Bhasha badlo">' + (HI() ? 'Aa' : 'अ') + '</button>' : '') +
    '<button class="ib" aria-label="Refresh" data-act="refresh">' + svg('refresh') + '</button></header>' +
    (outbox().length ? '<div style="background:#FFF4D6;color:#8A5A00;padding:8px 12px;font-weight:700;font-size:14px">⏳ ' + outbox().length + ' ' + tx('entry bhejni baaki – net aate hi jayegi', 'एंट्री भेजनी बाकी – नेट आते ही जाएगी') + '</div>' : '') +
    (navigator.onLine === false ? '<div style="background:#FDE8E6;color:#B42318;padding:8px 12px;font-weight:700;font-size:14px">📵 ' + tx('Net nahi hai. Entry phone mein save hogi.', 'नेट नहीं है। एंट्री फ़ोन में सेव होगी।') + '</div>' : '');
}
function navItems() {
  if (isOwner()) return [['aaj', 'Aaj', 'aaj'], ['route', 'Route', 'route'], ['counter', 'Counter sale', 'shop'], ['report', 'Report', 'chart']];
  return [['route', tx('Mera route', 'मेरा रूट'), 'route'], ['counter', tx('Counter sale', 'काउंटर सेल'), 'shop'], ['din', tx('Mera din', 'मेरा दिन'), 'day']];
}
function nav() {
  return '<nav class="nav">' + navItems().map(function (n) { var on = V.tab === n[0] || (n[0] === 'route' && ['ghar', 'change', 'give', 'chhutti'].indexOf(V.tab) >= 0); return '<button class="' + (on ? 'on' : '') + '" data-go="' + n[0] + '">' + svg(n[2]) + '<span>' + esc(n[1]) + '</span></button>'; }).join('') + '</nav>';
}
function menu() {
  if (!V.menu) return '';
  var items = isOwner() ? [['customers', '🏠 Ghar (grahak) list'], ['items', '🛍️ Saman list'], ['staff', '👥 Staff aur codes']] : [];
  if (isJ()) items.unshift(['clients', '🏢 Client badlo']);
  items.push(['password', '🔑 ' + tx('Password badlo', 'पासवर्ड बदलो')], ['logout', '🚪 Logout']);
  return '<div class="menu" data-act="closemenu"><div class="pnl" role="dialog" aria-label="Menu"><div class="who"><b>' + esc(S.user.name || ('Code ' + S.user.code)) + '</b><p class="rs">' + esc(S.user.role + ' · Code ' + S.user.code) + (S.clientName ? ' · ' + esc(S.clientName) : '') + '</p></div>' +
    items.map(function (i) { return '<button class="mi" data-go="' + i[0] + '">' + i[1] + '</button>'; }).join('') + '<p class="foot">Jinovate Business Solutions · jinovate.com</p></div></div>';
}

/* ---------- screens: login / profile / client pick ---------- */
function loginView() {
  return '<div class="lwrap"><div class="login"><div class="brand"><img src="icon-192.png" alt=""><h1>Jinovate Business Solutions</h1><p>Apna code aur password daalo</p></div>' +
    '<div><label class="lb" for="code">Code</label><input class="in" id="code" inputmode="numeric" autocomplete="username" maxlength="8" placeholder="Jaise 10111"></div>' +
    '<div><label class="lb" for="pw">Password</label><input class="in" id="pw" type="password" inputmode="numeric" autocomplete="current-password" maxlength="40"></div>' +
    '<p class="err" id="lerr"></p><button class="btn" id="lbtn" data-act="login">Login</button><p class="foot">Code aur password Jinovate deta hai. Bhool gaye? Jinovate se baat karein.</p></div><p class="lsafe">🔒 Aapka data surakshit · roz backup</p></div>';
}
function doLogin() {
  var code = $('#code').value.replace(/\D/g, ''), pw = $('#pw').value, b = $('#lbtn');
  if (!code || !pw) { $('#lerr').textContent = 'Code aur password dono daalo'; return; }
  b.disabled = true; b.textContent = 'Login ho raha hai…';
  fetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'login', code: code, password: pw }) }).then(function (r) { return r.json(); })
    .then(function (j) {
      if (!j.ok) throw new Error(j.error);
      S = { token: j.token, user: j.user, day: today(), clients: j.clients || null, client: j.user.role === 'Jinovate' ? '' : j.user.client, clientName: j.user.role === 'Jinovate' ? '' : j.user.clientName };
      saveS(); V.tab = ''; V.cache = {}; render();
    }).catch(function (e) { $('#lerr').textContent = e.message === 'Failed to fetch' ? 'Internet nahi chal raha' : e.message; b.disabled = false; b.textContent = 'Login'; });
}
function profileView() {
  return '<div class="login"><div class="brand"><img src="icon-192.png" alt=""><h1>Swagat hai!</h1><p>Pehli baar: apna naam aur email bharo</p></div>' +
    '<div><label class="lb" for="pn">Poora naam</label><input class="in" id="pn" maxlength="60" autocomplete="name" value="' + esc(S.user.name) + '"></div>' +
    '<div><label class="lb" for="pe">Email ID</label><input class="in" id="pe" type="email" inputmode="email" maxlength="80" autocomplete="email" value="' + esc(S.user.email) + '"></div>' +
    '<div><label class="lb" for="pm">Mobile (zaroori nahi)</label><input class="in" id="pm" inputmode="numeric" maxlength="10" autocomplete="tel" value="' + esc(S.user.mobile) + '"></div>' +
    '<p class="err" id="perr"></p><button class="btn" id="pbtn" data-act="profile">Save karo</button><p class="foot">Code ' + esc(S.user.code) + ' · ' + esc(S.user.role) + '</p></div>';
}
function doProfile() {
  var b = $('#pbtn'); b.disabled = true;
  api('saveProfile', { name: $('#pn').value, email: $('#pe').value, mobile: $('#pm').value }).then(function (r) { S.user = r.user; saveS(); render(); })
    .catch(function (e) { $('#perr').textContent = e.message; b.disabled = false; });
}
function clientsView() {
  var cl = (S.clients || []).filter(function (c) { return c.code !== '900'; });
  return header('Client chuno', 'Jinovate Business Solutions') + '<div class="body"><div class="list">' + (cl.length ? cl.map(function (c) {
    return '<div class="li tap" data-client="' + esc(c.code) + '|' + esc(c.name) + '"><div class="hno">' + esc(c.code) + '</div><div class="grow"><p class="rn">' + esc(c.name) + '</p><p class="rs">' + (c.active === 'Yes' ? 'Chalu' : 'Band') + '</p></div><b>›</b></div>';
  }).join('') : '<p class="empty">Koi client nahi</p>') + '</div></div>' + menu();
}

/* ---------- route (staff) ---------- */
function routeKey() { return 'route_' + V.date + V.shift + (isOwner() ? V.staff : ''); }
function getRoute() { return load(routeKey(), function () { return api('route', { date: V.date, shift: V.shift, staff: isOwner() ? V.staff : '' }); }); }
function shiftChips() { return '<div class="chips">' + ['Subh', 'Sham'].map(function (s) { return '<button class="chip big ' + (V.shift === s ? 'on' : '') + '" data-shift="' + s + '">' + shiftName(s) + '</button>'; }).join('') + '</div>'; }
function staffPicker() {
  return load('cust', function () { return api('customers'); }).then(function (c) {
    return '<select class="in" data-act="pickstaff" aria-label="Staff chuno"><option value="">Sab ghar (saare staff)</option>' + c.staff.map(function (s) { return '<option value="' + esc(s.code) + '"' + (V.staff === s.code ? ' selected' : '') + '>' + esc(s.name + ' · ' + s.code) + '</option>'; }).join('') + '</select>';
  });
}
function delivBtn(c) {
  if (c.cow + c.bh === 0) return '<div class="dv off" aria-hidden="true">—</div>';
  return c.done ? '<button class="dv on" data-undo="' + esc(c.id) + '" aria-label="' + tx('Diya', 'दिया') + ' ' + c.done + '"><span>✓</span><small>' + esc(c.done) + '</small></button>'
    : '<button class="dv" data-diya="' + esc(c.id) + '" aria-label="' + esc(c.hindi || c.name) + ' ' + tx('ko doodh diya', 'को दूध दिया') + '"><span>✓</span><small>' + tx('Diya', 'दिया') + '</small></button>';
}
function routeView() {
  return Promise.all([getRoute(), isOwner() ? staffPicker() : Promise.resolve('')]).then(function (a) {
    var r = a[0], pick = a[1]; V.route = r;
    var give = r.customers.filter(function (c) { return c.cow + c.bh > 0; }), dn = give.filter(function (c) { return c.done; }).length;
    var tc = 0, tb = 0; r.customers.forEach(function (c) { tc += c.cow; tb += c.bh; });
    var rows = r.customers.map(function (c, i) {
      var band = c.cow + c.bh === 0, cls = c.done ? 'done' : band ? 'band' : c.changed ? 'chg' : '';
      var note = c.chhutti ? '🏖️ ' + tx('Chhutti', 'छुट्टी') : band ? '🔒 ' + tx('Band', 'बंद') : c.changed ? '✏️ ' + (c.remark || tx('Badlaav', 'बदलाव')) : '';
      return '<div class="li tap ' + cls + '" id="hr_' + esc(c.id) + '" data-house="' + esc(c.id) + '" data-name="' + esc((c.name + ' ' + c.hindi + ' ' + c.address).toLowerCase()) + '">' +
        '<div class="hno">' + esc(hno(c.address) || (i + 1)) + '</div><div class="grow"><p class="rn">' + esc(c.hindi || c.name) + '</p><p class="rs">' + esc(c.address) + '</p>' +
        (note ? '<span class="badge">' + esc(note) + '</span>' : '') + c.given.map(function (g) { return '<span class="badge blue">🛍️ ' + esc(g.item) + ' ' + Q(g.qty) + ' ' + esc(g.unit) + '</span>'; }).join('') + '</div>' +
        '<div style="text-align:right">' + pills(c.cow, c.bh) + '</div>' + delivBtn(c) + '</div>';
    }).join('');
    var who = isOwner() ? (V.staff ? (r.staffName || 'Code ' + V.staff) : 'Sab ghar') : (S.user.name || '');
    return header(isOwner() ? 'Route' : tx('Mera route', 'मेरा रूट'), who + ' · ' + showDate(r.date)) + '<div class="body">' + pick + shiftChips() +
      '<div class="stats"><div class="stat ok"><b id="dvc">✅ ' + dn + '/' + give.length + '</b><span>' + tx('ghar ho gaye', 'घर हो गए') + '</span></div><div class="stat"><b>' + L(tc + tb) + '</b><span>' + (tc ? COW + ' ' + L(tc) + ' ' : '') + (tb ? BH + ' ' + L(tb) : '') + '</span></div><div class="stat"><b>' + r.customers.filter(function (c) { return c.changed || c.cow + c.bh === 0; }).length + '</b><span>' + tx('badlaav / band', 'बदलाव / बंद') + '</span></div></div>' +
      '<div class="prog" aria-hidden="true"><i style="width:' + (give.length ? Math.round(dn * 100 / give.length) : 0) + '%"></i></div>' +
      (isOwner() ? '<input class="in" type="date" data-act="date" value="' + V.date + '" aria-label="Tareekh">' : '') +
      '<input class="in" type="search" data-act="filter" placeholder="🔎 ' + tx('Naam ya makaan number', 'नाम या मकान नंबर') + '" aria-label="Ghar khojo">' +
      '<div class="list" id="rows">' + (rows || '<p class="empty">' + tx('Is shift mein koi ghar nahi. Malik ghar jodega.', 'इस शिफ़्ट में कोई घर नहीं। मालिक घर जोड़ेगा।') + '</p>') + '</div>' +
      '<div class="legend"><span><i style="background:#fff"></i>' + tx('Roz jaisa', 'रोज़ जैसा') + '</span><span><i style="background:#FFFBEB"></i>' + tx('Badlaav', 'बदलाव') + '</span><span><i style="background:#FEF3F2"></i>' + tx('Band', 'बंद') + '</span><span><i style="background:#F1FBF5"></i>' + tx('Diya', 'दिया') + '</span></div></div>';
  });
}
var DLOC = {};
function setDone(id, val) {
  var r = V.route; if (!r) return; var c = r.customers.find(function (x) { return x.id === id; }); if (!c) return; c.done = val;
  var row = $('#hr_' + id); if (row) { row.classList.toggle('done', !!val); var b = row.querySelector('.dv'); if (b) b.outerHTML = delivBtn(c); }
  var give = r.customers.filter(function (x) { return x.cow + x.bh > 0; }); var dd = give.filter(function (x) { return x.done; }).length, n = $('#dvc'); if (n) n.textContent = '✅ ' + dd + '/' + give.length; var pb = $('.prog i'); if (pb) pb.style.width = (give.length ? Math.round(dd * 100 / give.length) : 0) + '%';
}
function markDiya(id) {
  var t = new Date().toTimeString().slice(0, 5); buzz(35); setDone(id, t);
  var r = V.route, left = r.customers.filter(function (x) { return x.cow + x.bh > 0 && !x.done; }).length;
  if (!left) done(tx('Is shift ke sab ghar ho gaye!', 'इस शिफ़्ट के सब घर हो गए!'));
  withLoc({ custId: id, date: V.date, shift: V.shift }).then(function (d) { return send('markDelivered', d); })
    .then(function (res) { if (res.queued) toast(tx('Net nahi: phone mein save', 'नेट नहीं: फ़ोन में सेव')); delete V.cache[routeKey()]; }, function (e) { setDone(id, ''); toast(e.message, true); });
}
var ARM = null;
function undoDiya(id, btn) {
  if (ARM !== id) { ARM = id; buzz(20); btn.innerHTML = '<span>↩️</span><small>' + tx('Hatao?', 'हटाओ?') + '</small>'; btn.classList.add('ask'); setTimeout(function () { if (ARM === id) { ARM = null; var c = V.route && V.route.customers.find(function (x) { return x.id === id; }); if (c && c.done) setDone(id, c.done); } }, 3000); return; }
  ARM = null; var prev = V.route.customers.find(function (x) { return x.id === id; }).done; setDone(id, ''); buzz([60, 40, 60]);
  send('markDelivered', { custId: id, date: V.date, shift: V.shift, undo: true }).then(function () { delete V.cache[routeKey()]; }, function (e) { setDone(id, prev); toast(e.message, true); });
}
var LOC = null;
function getLoc() {
  if (LOC && Date.now() - LOC.t < 60000) return Promise.resolve(LOC);
  return new Promise(function (res) {
    if (!navigator.geolocation) return res({});
    var to = setTimeout(function () { res({}); }, 7000);
    navigator.geolocation.getCurrentPosition(function (p) { clearTimeout(to); LOC = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; res(LOC); }, function () { clearTimeout(to); res({}); }, { enableHighAccuracy: true, timeout: 6500, maximumAge: 60000 });
  });
}
function withLoc(d) { return getLoc().then(function (l) { if (l.lat) { d.lat = l.lat; d.lng = l.lng; d.acc = l.acc; } return d; }); }
function house() { return V.route && V.route.customers.find(function (x) { return x.id === V.cust; }); }

/* ---------- ghar ka page ---------- */
function gharView() {
  return getRoute().then(function (r) {
    V.route = r; var c = house(); if (!c) { V.tab = 'route'; return routeView(); }
    var q = function (cow, bh, note, lab, cls) { return '<button class="' + (cls || '') + '" data-q="' + cow + '|' + bh + '|' + esc(note) + '">' + lab + '</button>'; };
    var b = [];
    if (c.changed) b.push(q(c.defCow, c.defBh, '', '↩️ ' + tx('Roz jaisa', 'रोज़ जैसा'), 'norm'));
    if (c.cow + c.bh > 0) b.push(q(0, 0, tx('Ghar band', 'घर बंद'), '🔒 ' + tx('Aaj band', 'आज बंद'), 'off'));
    var types = []; if (c.defCow || c.cow) types.push('cow'); if (c.defBh || c.bh) types.push('bh'); if (!types.length) types.push('cow');
    types.forEach(function (k) { var cur = k === 'cow' ? c.cow : c.bh, ic = k === 'cow' ? COW : BH;
      if (cur >= 0.5) b.push(q(k === 'cow' ? cur - 0.5 : c.cow, k === 'bh' ? cur - 0.5 : c.bh, '', ic + ' −½'));
      b.push(q(k === 'cow' ? cur + 0.5 : c.cow, k === 'bh' ? cur + 0.5 : c.bh, '', ic + ' +½')); });
    var nm = c.hindi || c.name;
    return header(nm, shiftName(V.shift) + ' · ' + c.address, true) + '<div class="body">' +
      '<div class="card row"><div class="grow"><p class="rs">' + tx('Aaj dena hai', 'आज देना है') + '</p>' + pills(c.cow, c.bh) + (c.changed ? '<p class="rs" style="margin-top:4px">' + tx('Roz ka', 'रोज़ का') + ': ' + L(c.defCow + c.defBh) + (c.remark ? ' · ' + esc(c.remark) : '') + '</p>' : '') + '</div>' + delivBtn(c) + '</div>' +
      '<div class="card"><p class="lb">⚡ ' + tx('Aaj ke liye turant badlo', 'आज के लिए तुरंत बदलो') + '</p><div class="qk">' + b.join('') + '</div></div>' +
      '<div class="grid2"><button class="btn out" data-go="change">✏️ ' + tx('Aur doodh badlo', 'और दूध बदलो') + '</button><button class="btn out" data-go="give">🛍️ ' + tx('Saman diya', 'सामान दिया') + '</button></div>' +
      '<button class="btn out" data-go="chhutti">🏖️ ' + tx('Chhutti daalo', 'छुट्टी डालो') + '</button>' +
      (c.given.length ? '<p class="sec">' + tx('Aaj is ghar ko saman', 'आज इस घर को सामान') + '</p><div class="list">' + c.given.map(function (g) { return '<div class="li"><div class="grow">🛍️ ' + esc(g.item) + ' · ' + Q(g.qty) + ' ' + esc(g.unit) + '</div><button class="btn out sm" data-delgiven="' + esc(g.id) + '">' + tx('Hatao', 'हटाओ') + '</button></div>'; }).join('') + '</div>' : '') +
      (!c.hasLoc ? '<button class="btn out" data-act="houseloc">📍 ' + tx('Ghar ki location save karo', 'घर की लोकेशन सेव करो') + '</button><p class="rs" style="text-align:center">' + tx('Ghar ke darwaze par khade hoke dabao (sirf ek baar)', 'घर के दरवाज़े पर खड़े होकर दबाओ (सिर्फ़ एक बार)') + '</p>' : '') + '</div>';
  });
}
function quickSave(cow, bh, note) {
  var c = house(); if (!c) return; var prev = { cow: c.cow, bh: c.bh, remark: c.remark || '' }, id = c.id;
  document.querySelectorAll('.qk button').forEach(function (b) { b.disabled = true; });
  withLoc({ custId: id, date: V.date, shift: V.shift, cow: cow, bh: bh, remark: note }).then(function (d) { return send('saveChange', d); }).then(function (res) {
    done(res.queued ? tx('Phone mein save. Net aate hi jayega.', 'फ़ोन में सेव। नेट आते ही जाएगा।') : (c.hindi || c.name) + ': ' + (cow + bh ? (cow ? COW + ' ' + L(cow) + ' ' : '') + (bh ? BH + ' ' + L(bh) : '') : tx('aaj band', 'आज बंद')),
      res.queued ? null : function () { return api('saveChange', { custId: id, date: V.date, shift: V.shift, cow: prev.cow, bh: prev.bh, remark: prev.remark }); });
    V.cache = {}; V.tab = 'route'; render();
  }).catch(function (e) { toast(e.message, true); document.querySelectorAll('.qk button').forEach(function (b) { b.disabled = false; }); });
}
function changeView() {
  return getRoute().then(function (r) {
    V.route = r; var c = house(); if (!c) { V.tab = 'route'; return routeView(); }
    var step = function (id, ic, lab, v) { return '<div><p class="lb">' + ic + ' ' + lab + '</p><div class="qty"><button data-step="' + id + '|-0.5" aria-label="kam">−</button><input class="in" id="' + id + '" type="number" inputmode="decimal" step="0.5" min="0" value="' + v + '"><button data-step="' + id + '|0.5" aria-label="zyada">+</button></div></div>'; };
    return header(c.hindi || c.name, shiftName(V.shift) + ' · ' + showDate(V.date), true) + '<div class="body"><div class="card" style="display:flex;flex-direction:column;gap:14px">' +
      '<p class="rs">' + tx('Roz ka', 'रोज़ का') + ': ' + pills(c.defCow, c.defBh) + '</p>' + step('qc', COW, tx('Gaay', 'गाय'), c.cow) + step('qb', BH, tx('Bhains', 'भैंस'), c.bh) +
      '<div><label class="lb" for="rem">' + tx('Note (zaroori nahi)', 'नोट (ज़रूरी नहीं)') + '</label><input class="in" id="rem" maxlength="100" value="' + esc(c.remark) + '" placeholder="' + tx('Jaise: mehmaan aaye', 'जैसे: मेहमान आए') + '"></div>' +
      '<button class="btn" data-act="savechange">' + tx('Save karo', 'सेव करो') + '</button></div></div>';
  });
}
function giveView() {
  return Promise.all([getRoute(), load('items', function () { return api('items'); })]).then(function (a) {
    V.route = a[0]; var c = house(); if (!c) { V.tab = 'route'; return routeView(); } V.items = a[1].items;
    return header(c.hindi || c.name, '🛍️ ' + tx('Saman diya', 'सामान दिया'), true) + '<div class="body">' + itemGrid(a[1].items, false) + qtyForm('savegive') + '</div>';
  });
}
function itemGrid(items, withMilk) {
  var all = (withMilk ? [{ id: 'COW', name: tx('Gaay ka doodh', 'गाय का दूध'), unit: 'L', milk: 1 }, { id: 'BH', name: tx('Bhains ka doodh', 'भैंस का दूध'), unit: 'L', milk: 1 }] : []).concat(items);
  V.allItems = all;
  return '<p class="lb">' + tx('Kya?', 'क्या?') + '</p><div class="igrid">' + (all.length ? all.map(function (i) { return '<button class="ib2 ' + (i.milk ? 'milk ' : '') + (V.item === i.id ? 'on' : '') + '" data-item="' + esc(i.id) + '">' + (i.milk ? (i.id === 'COW' ? COW : BH) + ' ' : '') + esc(i.name) + '<span>' + esc(i.unit) + '</span></button>'; }).join('') : '<p class="empty">' + tx('Saman list khaali hai. Malik saman jodega.', 'सामान लिस्ट खाली है। मालिक सामान जोड़ेगा।') + '</p>') + '</div>';
}
function qtyForm(act) {
  var it = (V.allItems || []).find(function (i) { return i.id === V.item; });
  return '<div class="card" id="qf" style="display:' + (it ? 'flex' : 'none') + ';flex-direction:column;gap:12px"><p class="lb" id="qlab">' + (it ? esc(it.name) + ' – ' + tx('kitna', 'कितना') + ' (' + esc(it.unit) + ')' : '') + '</p>' +
    '<div class="qty"><button data-step="qq|-1" aria-label="kam">−</button><input class="in" id="qq" type="number" inputmode="decimal" step="0.25" min="0" value="1"><button data-step="qq|1" aria-label="zyada">+</button></div>' +
    '<div class="chips">' + [0.5, 1, 2, 5, 10].map(function (n) { return '<button class="chip" data-setq="' + n + '">' + (n === 0.5 ? '½' : n) + '</button>'; }).join('') + '</div>' +
    (act === 'savecounter' ? '<input class="in" id="qn" maxlength="80" placeholder="' + tx('Note (zaroori nahi)', 'नोट (ज़रूरी नहीं)') + '">' : '') +
    '<button class="btn teal" data-act="' + act + '">' + tx('Save karo', 'सेव करो') + '</button></div>';
}
function chhuttiView() {
  return getRoute().then(function (r) {
    V.route = r; var c = house(); if (!c) { V.tab = 'route'; return routeView(); }
    var t = today(), quick = [[0, tx('Sirf aaj', 'सिर्फ़ आज')], [1, tx('Kal tak', 'कल तक')], [2, tx('3 din', '3 दिन')], [6, tx('1 hafta', '1 हफ़्ता')]];
    return header(c.hindi || c.name, '🏖️ ' + tx('Ghar kuch din band', 'घर कुछ दिन बंद'), true) + '<div class="body"><div class="card" style="display:flex;flex-direction:column;gap:12px">' +
      '<p class="rs">' + tx('In dino doodh nahi jayega, report mein bhi nahi judega.', 'इन दिनों दूध नहीं जाएगा, रिपोर्ट में भी नहीं जुड़ेगा।') + '</p><div class="chips">' + quick.map(function (q) { return '<button class="chip big" data-chh="' + addDays(t, q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="grid2"><div><label class="lb" for="cf">' + tx('Kab se', 'कब से') + '</label><input class="in" id="cf" type="date" value="' + t + '"></div><div><label class="lb" for="ct">' + tx('Kab tak', 'कब तक') + '</label><input class="in" id="ct" type="date" value="' + t + '"></div></div>' +
      '<button class="btn" data-act="savechh">🏖️ ' + tx('Chhutti save karo', 'छुट्टी सेव करो') + '</button></div></div>';
  });
}

/* ---------- counter sale (sab ke liye) ---------- */
function counterView() {
  return Promise.all([load('items', function () { return api('items'); }), load('counter_' + V.date, function () { return api('counterList', { date: V.date }); })]).then(function (a) {
    var cl = a[1];
    return header(tx('Counter sale', 'काउंटर सेल'), tx('Dukaan par kitna bika', 'दुकान पर कितना बिका') + ' · ' + showDate(V.date)) + '<div class="body">' + itemGrid(a[0].items, true) + qtyForm('savecounter') +
      (cl.totals.length ? '<p class="sec">' + tx('Aaj ka kul', 'आज का कुल') + '</p><div class="list">' + cl.totals.map(function (t) { return '<div class="li"><div class="grow">' + esc(t.item) + '</div><b>' + Q(t.qty) + ' ' + esc(t.unit) + '</b></div>'; }).join('') + '</div>' : '') +
      '<p class="sec">' + tx('Aaj ki entries', 'आज की एंट्री') + '</p><div class="list">' + (cl.entries.length ? cl.entries.map(function (e) {
        return '<div class="li"><div class="grow"><p class="rn" style="font-size:15px">' + esc(e.item) + ' · ' + Q(e.qty) + ' ' + esc(e.unit) + '</p><p class="rs">' + esc(e.at) + ' · ' + esc(e.by) + (e.note ? ' · ' + esc(e.note) : '') + '</p></div>' + (e.mine || isOwner() ? '<button class="btn out sm" data-delcounter="' + esc(e.id) + '">' + tx('Hatao', 'हटाओ') + '</button>' : '') + '</div>';
      }).join('') : '<p class="empty">' + tx('Abhi koi entry nahi', 'अभी कोई एंट्री नहीं') + '</p>') + '</div></div>';
  });
}

/* ---------- mera din (staff) ---------- */
function dinView() {
  var g = function (sh) { return load('route_' + V.date + sh, function () { return api('route', { date: V.date, shift: sh }); }); };
  return Promise.all([g('Subh'), g('Sham')]).then(function (a) {
    var card = function (sh, r) { var give = r.customers.filter(function (c) { return c.cow + c.bh > 0; }), dn = give.filter(function (c) { return c.done; }).length, tc = 0, tb = 0; give.forEach(function (c) { tc += c.cow; tb += c.bh; });
      return give.length ? '<div class="li"><div class="grow"><p class="rn">' + shiftName(sh) + '</p><p class="rs">✅ ' + dn + '/' + give.length + ' ' + tx('ghar', 'घर') + '</p></div>' + pills(tc, tb) + '</div>' : ''; };
    var gv = {}; a[0].customers.concat(a[1].customers).forEach(function (c) { c.given.forEach(function (x) { gv[x.id] = x; }); });
    var gl = Object.keys(gv).map(function (k) { return gv[k]; });
    return header(tx('Mera din', 'मेरा दिन'), (S.user.name || '') + ' · ' + showDate(V.date)) + '<div class="body"><p class="sec">' + tx('Doodh', 'दूध') + '</p><div class="list">' + (card('Subh', a[0]) + card('Sham', a[1]) || '<p class="empty">—</p>') + '</div>' +
      (gl.length ? '<p class="sec">' + tx('Gharon ko saman', 'घरों को सामान') + '</p><div class="list">' + gl.map(function (x) { return '<div class="li"><div class="grow">🛍️ ' + esc(x.item) + '</div><b>' + Q(x.qty) + ' ' + esc(x.unit) + '</b></div>'; }).join('') + '</div>' : '') +
      '<p class="rs" style="text-align:center">' + tx('Kuch galat dikhe to malik ko turant batao.', 'कुछ ग़लत दिखे तो मालिक को तुरंत बताओ।') + '</p></div>';
  });
}

/* ---------- owner: aaj ---------- */
function aajView() {
  return load('sum_' + V.date, function () { return api('summary', { date: V.date }); }).then(function (s) {
    var t = s.totals;
    var staff = s.staff.filter(function (b) { return ['Subh', 'Sham'].some(function (sh) { return b.shifts[sh] && b.shifts[sh].toGive + b.shifts[sh].band > 0; }); }).map(function (b) {
      return '<div class="card"><div class="row"><div class="grow"><p class="rn">' + esc(b.name) + '</p><p class="rs">Code ' + esc(b.code) + '</p></div>' + (b.code !== '—' ? '<button class="btn out sm" data-staffroute="' + esc(b.code) + '">Route ›</button>' : '') + '</div>' +
        ['Subh', 'Sham'].map(function (sh) { var x = b.shifts[sh]; if (!x || x.toGive + x.band === 0) return ''; var full = x.done >= x.toGive;
          return '<div class="row" style="margin-top:8px"><div class="grow">' + shiftName(sh) + ' · ' + pills(x.cow, x.bh) + '</div><span class="badge ' + (full ? 'ok' : '') + '">✅ ' + x.done + '/' + x.toGive + '</span>' + (x.changed ? '<span class="badge">✏️ ' + x.changed + '</span>' : '') + (x.band ? '<span class="badge bad">🔒 ' + x.band + '</span>' : '') + '</div>'; }).join('') + '</div>';
    }).join('');
    var far = s.farDeliv.length ? '<p class="sec" style="color:#B42318">⚠️ Ghar se door "Diya" dabaya</p><div class="list">' + s.farDeliv.map(function (f) { return '<div class="li"><div class="grow"><p class="rn" style="font-size:15px">' + esc(f.name) + '</p><p class="rs">' + esc(f.shift) + ' ' + esc(f.time) + ' · ' + esc(f.by) + '</p></div><span class="badge bad">' + (f.far >= 1000 ? (f.far / 1000).toFixed(1) + ' km' : f.far + ' m') + ' door</span></div>'; }).join('') + '</div>' : '';
    var ch = '<p class="sec">Badlaav (' + s.changes.length + ')</p><div class="list">' + (s.changes.length ? s.changes.map(function (c) { return '<div class="li"><div class="grow"><p class="rn" style="font-size:15px">' + esc(c.name) + ' · ' + esc(c.shift) + '</p><p class="rs">' + esc(c.by) + (c.remark ? ' · ' + esc(c.remark) : '') + '</p></div>' + pills(c.cow, c.bh) + (c.noLoc ? '<span class="badge">📍?</span>' : c.far > 150 ? '<span class="badge bad">' + c.far + ' m</span>' : '<span class="badge ok">📍</span>') + '</div>'; }).join('') : '<p class="empty">Aaj koi badlaav nahi</p>') + '</div>';
    var ct = s.counter.length ? '<p class="sec">Counter sale (aaj)</p><div class="list">' + s.counter.map(function (x) { return '<div class="li"><div class="grow">' + esc(x.item) + '</div><b>' + Q(x.qty) + ' ' + esc(x.unit) + '</b></div>'; }).join('') + '</div>' : '';
    var gv = s.given.length ? '<p class="sec">Gharon ko saman (aaj)</p><div class="list">' + s.given.map(function (x) { return '<div class="li"><div class="grow">' + esc(x.item) + '</div><b>' + Q(x.qty) + ' ' + esc(x.unit) + '</b></div>'; }).join('') + '</div>' : '';
    return header('Aaj', s.client + ' · ' + showDate(s.date)) + '<div class="body"><input class="in" type="date" data-act="date" value="' + V.date + '" aria-label="Tareekh">' +
      '<div class="stats"><div class="stat"><b>' + L(t.cow + t.bh) + '</b><span>' + COW + ' ' + L(t.cow) + ' · ' + BH + ' ' + L(t.bh) + '</span></div><div class="stat ok"><b>✅ ' + t.done + '/' + t.toGive + '</b><span>delivery ho gayi</span></div><div class="stat"><b>' + t.houses + '</b><span>kul ghar</span></div></div>' +
      far + (staff || '<p class="empty">Abhi kisi staff ko ghar nahi diye. Menu → Ghar list se ghar jodo.</p>') + ch + ct + gv +
      (s.chhutti.length ? '<p class="sec">Chhutti par (' + s.chhutti.length + ')</p><div class="card rs">' + s.chhutti.map(esc).join(', ') + '</div>' : '') + '</div>';
  });
}

/* ---------- owner: report ---------- */
function periodOf() {
  var t = today(), m0 = t.slice(0, 8) + '01';
  if (V.period === 'last') { var d = new Date(m0 + 'T12:00:00'); d.setDate(0); var e = ymd(d); return { from: e.slice(0, 8) + '01', to: e }; }
  if (V.period === 'custom' && V.from && V.to) return { from: V.from, to: V.to };
  return { from: m0, to: t };
}
function reportView() {
  var p = periodOf();
  return load('rep_' + p.from + p.to, function () { return api('report', p); }).then(function (r) {
    V.rep = r;
    var rows = r.houses.map(function (h) { var it = Object.keys(h.items).map(function (k) { return esc(k) + ': ' + Q(h.items[k]); }).join(', ');
      return '<tr><td><b>' + esc(h.name) + '</b><br><span class="rs">' + esc(h.address) + (h.staff ? ' · ' + esc(h.staff) : '') + '</span>' + (it ? '<br><span class="rs">🛍️ ' + it + '</span>' : '') + '</td><td class="n">' + Q(h.cow) + '</td><td class="n">' + Q(h.bh) + '</td><td class="n">' + (h.chhuttiDays || '') + '</td></tr>'; }).join('');
    var kv = function (o) { var k = Object.keys(o); return k.length ? '<div class="list">' + k.map(function (x) { return '<div class="li"><div class="grow">' + esc(x) + '</div><b>' + Q(o[x]) + '</b></div>'; }).join('') + '</div>' : '<p class="empty">—</p>'; };
    return header('Report', r.client + ' · ' + showDate(r.from) + ' se ' + showDate(r.to)) + '<div class="body">' +
      '<div class="chips">' + [['mtd', 'Is mahina'], ['last', 'Pichhla mahina'], ['custom', 'Apni tareekh']].map(function (x) { return '<button class="chip big ' + (V.period === x[0] ? 'on' : '') + '" data-period="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      (V.period === 'custom' ? '<div class="grid2"><input class="in" type="date" id="rf" value="' + (V.from || p.from) + '" aria-label="Se"><input class="in" type="date" id="rt" value="' + (V.to || p.to) + '" aria-label="Tak"></div><button class="btn out" data-act="custom">Dekho</button>' : '') +
      '<div class="stats"><div class="stat"><b>' + Q(r.totals.cow) + ' L</b><span>' + COW + ' Gaay (gharon ko)</span></div><div class="stat"><b>' + Q(r.totals.bh) + ' L</b><span>' + BH + ' Bhains (gharon ko)</span></div><div class="stat"><b>' + r.houses.length + '</b><span>ghar · ' + r.days + ' din</span></div></div>' +
      '<p class="sec">Counter sale</p>' + kv(r.counterTotals) + '<p class="sec">Gharon ko saman</p>' + kv(r.givenTotals) +
      '<p class="sec">Ghar-wise doodh (L)</p><div class="scroll"><table class="tbl"><thead><tr><th>Ghar</th><th>' + COW + '</th><th>' + BH + '</th><th>Chhutti</th></tr></thead><tbody>' + (rows || '<tr><td colspan="4" class="rs">Koi data nahi</td></tr>') + '</tbody></table></div>' +
      '<button class="btn out" data-act="csv">⬇️ Excel (CSV) download</button><p class="foot">Sirf quantity – koi rate ya bill nahi.</p></div>';
  });
}
function downloadCsv() {
  var r = V.rep; if (!r) return;
  var lines = [['Ghar', 'Pata', 'Staff', 'Gaay (L)', 'Bhains (L)', 'Chhutti din', 'Saman']].concat(r.houses.map(function (h) { return [h.name, h.address, h.staff, h.cow, h.bh, h.chhuttiDays, Object.keys(h.items).map(function (k) { return k + ': ' + h.items[k]; }).join('; ')]; }));
  lines.push([]); lines.push(['Counter sale']); Object.keys(r.counterTotals).forEach(function (k) { lines.push([k, r.counterTotals[k]]); });
  var csv = '\ufeff' + lines.map(function (l) { return l.map(function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = (r.client + ' report ' + r.from + ' to ' + r.to + '.csv'); document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- owner: ghar list / edit ---------- */
function customersView() {
  return load('cust', function () { return api('customers'); }).then(function (c) {
    V.custs = c;
    return header('Ghar (grahak)', c.customers.length + ' ghar', true) + '<div class="body"><button class="btn teal" data-edit="">＋ Naya ghar jodo</button><input class="in" type="search" data-act="filter" placeholder="🔎 Naam / pata">' +
      '<div class="list" id="rows">' + c.customers.map(function (x) { return '<div class="li tap" data-edit="' + esc(x.id) + '" data-name="' + esc((x.name + ' ' + x.hindi + ' ' + x.address + ' ' + x.staffName).toLowerCase()) + '"><div class="hno">' + esc(hno(x.address) || x.id.replace(/\D/g, '')) + '</div><div class="grow"><p class="rn">' + esc(x.hindi || x.name) + (x.active ? '' : ' <span class="badge bad">band</span>') + '</p><p class="rs">' + esc(x.address || '—') + ' · ' + esc(x.staffName || 'staff nahi') + '</p><p class="rs">☀️ ' + Q(x.subhCow) + '/' + Q(x.subhBh) + ' · 🌙 ' + Q(x.shamCow) + '/' + Q(x.shamBh) + ' L</p></div><b>›</b></div>'; }).join('') + '</div></div>';
  });
}
function editView() {
  return load('cust', function () { return api('customers'); }).then(function (c) {
    var x = c.customers.find(function (z) { return z.id === V.edit; }) || { id: '', name: '', hindi: '', address: '', mobile: '', staff: '', order: '', subhCow: 0, subhBh: 0, shamCow: 0, shamBh: 0, active: true };
    var f = function (id, lab, v, t) { return '<div><label class="lb" for="' + id + '">' + lab + '</label><input class="in" id="' + id + '" ' + (t || '') + ' value="' + esc(v) + '"></div>'; };
    var n = function (id, lab, v) { return f(id, lab, v, 'type="number" inputmode="decimal" step="0.5" min="0"'); };
    return header(x.id ? 'Ghar badlo' : 'Naya ghar', x.id || '', true) + '<div class="body"><div class="card" style="display:flex;flex-direction:column;gap:12px">' +
      f('e_name', 'Naam (English)', x.name, 'maxlength="60"') + f('e_hindi', 'Naam (Hindi) – staff yahi dekhega', x.hindi, 'maxlength="60"') + f('e_addr', 'Pata (makaan no. ke saath)', x.address, 'maxlength="100"') + f('e_mob', 'Mobile', x.mobile, 'inputmode="numeric" maxlength="10"') +
      '<div><label class="lb" for="e_staff">Kaunsa staff doodh dega</label><select class="in" id="e_staff"><option value="">— chuno —</option>' + c.staff.map(function (s) { return '<option value="' + esc(s.code) + '"' + (x.staff === s.code ? ' selected' : '') + '>' + esc(s.name + ' · ' + s.code) + '</option>'; }).join('') + '</select></div>' +
      f('e_order', 'Route mein number (pehle kaunsa ghar)', x.order, 'type="number" inputmode="numeric"') +
      '<p class="lb" style="margin:0">Roz ka doodh (litre)</p><div class="grid2">' + n('e_sc', '☀️ Subh ' + COW, x.subhCow) + n('e_sb', '☀️ Subh ' + BH, x.subhBh) + n('e_hc', '🌙 Sham ' + COW, x.shamCow) + n('e_hb', '🌙 Sham ' + BH, x.shamBh) + '</div>' +
      (x.id ? f('e_from', 'Nayi quantity kab se lagu', today(), 'type="date"') + '<label class="ck"><input type="checkbox" id="e_act"' + (x.active ? ' checked' : '') + '> Ghar chalu hai</label>' : f('e_from', 'Kab se shuru', today(), 'type="date"')) +
      '<p class="err" id="eerr"></p><button class="btn" data-act="savecust" data-id="' + esc(x.id) + '">Save karo</button></div></div>';
  });
}
function saveCust(id) {
  var g = function (k) { var e = $('#' + k); return e ? e.value : ''; };
  var c = { id: id, name: g('e_name'), hindi: g('e_hindi'), address: g('e_addr'), mobile: g('e_mob'), staff: g('e_staff'), order: g('e_order'), subhCow: g('e_sc'), subhBh: g('e_sb'), shamCow: g('e_hc'), shamBh: g('e_hb'), from: g('e_from'), active: $('#e_act') ? $('#e_act').checked : true };
  api('saveCustomer', { c: c }).then(function () { done('Ghar save ho gaya'); V.cache = {}; V.tab = 'customers'; render(); }, function (e) { $('#eerr').textContent = e.message; });
}

/* ---------- owner: items, staff ---------- */
function itemsView() {
  return load('items', function () { return api('items'); }).then(function (it) {
    return header('Saman list', 'Sirf naam aur unit – koi rate nahi', true) + '<div class="body"><div class="card" style="display:flex;flex-direction:column;gap:10px"><p class="lb">Naya saman</p><div class="grid2"><input class="in" id="in_n" maxlength="40" placeholder="Naam (jaise Dahi)"><input class="in" id="in_u" maxlength="10" placeholder="Unit (kg, L, pc)"></div><button class="btn teal" data-act="additem">＋ Jodo</button></div>' +
      '<div class="list">' + it.items.map(function (i) { return '<div class="li"><div class="grow"><p class="rn" style="font-size:16px">' + esc(i.name) + '</p><p class="rs">' + esc(i.unit) + '</p></div><button class="btn out sm" data-hideitem="' + esc(i.id) + '|' + esc(i.name) + '|' + esc(i.unit) + '">Hatao</button></div>'; }).join('') + '</div><p class="foot">Gaay aur Bhains ka doodh counter sale mein hamesha rehta hai.</p></div>';
  });
}
function staffView() {
  return load('users', function () { return api('users'); }).then(function (u) {
    return header('Staff aur codes', S.clientName || '', true) + '<div class="body"><div class="list">' + u.users.map(function (x) {
      return '<div class="li"><div class="hno">' + esc(x.code.slice(-2)) + '</div><div class="grow"><p class="rn" style="font-size:16px">' + esc(x.name || '(naam abhi nahi bhara)') + '</p><p class="rs">Code ' + esc(x.code) + ' · ' + esc(x.role) + (x.email ? ' · ' + esc(x.email) : '') + '</p><p class="rs">' + (x.profileDone ? 'Login ho chuka' + (x.lastLogin ? ' · ' + esc(x.lastLogin.slice(0, 16)) : '') : 'Abhi tak login nahi') + (x.active === 'Yes' ? '' : ' · <b style="color:#B42318">BAND</b>') + '</p></div>' +
        (isJ() ? '<div style="display:flex;flex-direction:column;gap:6px"><button class="btn out sm" data-reset="' + esc(x.code) + '">Naya password</button><button class="btn out sm" data-active="' + esc(x.code) + '|' + (x.active === 'Yes' ? '0' : '1') + '">' + (x.active === 'Yes' ? 'Band karo' : 'Chalu karo') + '</button></div>' : '') + '</div>';
    }).join('') + '</div>' + (isJ() ? '' : '<p class="foot">Naya password ya naya code chahiye to Jinovate se baat karein.</p>') + '</div>';
  });
}
function passwordView() {
  return header(tx('Password badlo', 'पासवर्ड बदलो'), 'Code ' + S.user.code, true) + '<div class="body"><div class="card" style="display:flex;flex-direction:column;gap:12px">' +
    '<div><label class="lb" for="op">' + tx('Purana password', 'पुराना पासवर्ड') + '</label><input class="in" id="op" type="password" autocomplete="current-password"></div>' +
    '<div><label class="lb" for="np">' + tx('Naya password (kam se kam 6)', 'नया पासवर्ड (कम से कम 6)') + '</label><input class="in" id="np" type="password" autocomplete="new-password"></div>' +
    '<p class="err" id="pwerr"></p><button class="btn" data-act="savepw">' + tx('Badlo', 'बदलो') + '</button></div></div>';
}

/* ---------- render ---------- */
var VIEWS = { route: routeView, ghar: gharView, change: changeView, give: giveView, chhutti: chhuttiView, counter: counterView, din: dinView, aaj: aajView, report: reportView, customers: customersView, edit: editView, items: itemsView, staff: staffView, password: passwordView, clients: clientsView };
var BACK = { ghar: 'route', change: 'ghar', give: 'ghar', chhutti: 'ghar', edit: 'customers', customers: '', items: '', staff: '', password: '' };
var RID = 0;
function render() {
  var app = $('#app'); var id = ++RID;
  if (S && S.day !== today()) { logout(true); toast('Naya din: dobara login karo'); return; }
  if (!S) { app.innerHTML = loginView(); return; }
  if (!S.user.profileDone) { app.innerHTML = profileView(); return; }
  if (isJ() && !S.client) { V.tab = 'clients'; }
  if (!V.tab) V.tab = isOwner() ? 'aaj' : 'route';
  var fn = VIEWS[V.tab] || routeView;
  var out = fn();
  var show = function (h) { if (id !== RID) return; app.innerHTML = h + (V.tab === 'clients' ? '' : nav()) + menu(); staleBar(); };
  if (out && out.then) { if (!app.innerHTML || app.querySelector('.boot')) app.innerHTML = '<div class="boot"><img src="icon-192.png" alt="" width="64" height="64"><p>Load ho raha hai…</p></div>'; out.then(show, function (e) { if (id === RID) { app.innerHTML = header('Dikkat', '', false) + '<div class="body"><div class="card"><p class="err">' + esc(e.message) + '</p><button class="btn" data-act="refresh">Dobara try karo</button></div></div>' + nav() + menu(); } }); }
  else show(out);
}
function go(t) { V.menu = false; if (['route', 'aaj', 'counter', 'din', 'report', 'clients'].indexOf(t) >= 0) V.cust = null; V.tab = t; V.item = null; window.scrollTo(0, 0); render(); }
function logout(silent) {
  if (S && !silent) api('logout').catch(function () {});
  try { ls(pcKey(), null); } catch (e) {} S = null; saveS(); V = Object.assign(V, { tab: '', cache: {}, cust: null, staff: '', menu: false }); render();
}

/* ---------- events (CSP: koi inline handler nahi) ---------- */
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act],[data-go],[data-shift],[data-diya],[data-undo],[data-house],[data-q],[data-step],[data-item],[data-setq],[data-chh],[data-delgiven],[data-delcounter],[data-period],[data-edit],[data-staffroute],[data-client],[data-reset],[data-active],[data-hideitem]');
  if (!el) return; var d = el.dataset;
  if (d.diya) { e.stopPropagation(); return markDiya(d.diya); }
  if (d.undo) { e.stopPropagation(); return undoDiya(d.undo, el); }
  if (d.house) { buzz(); V.cust = d.house; return go('ghar'); }
  if (d.go) { if (d.go === 'logout') return logout(); return go(d.go); }
  if (d.shift) { V.shift = d.shift; buzz(); return render(); }
  if (d.q) { var p = d.q.split('|'); return quickSave(+p[0], +p[1], p[2] || ''); }
  if (d.step) { var s = d.step.split('|'), inp = $('#' + s[0]); inp.value = Math.max(0, Math.round(((+inp.value || 0) + (+s[1])) * 100) / 100); buzz(15); return; }
  if (d.item) { V.item = d.item; buzz(); document.querySelectorAll('.ib2').forEach(function (b) { b.classList.toggle('on', b.dataset.item === d.item); }); var it = V.allItems.find(function (i) { return i.id === d.item; }); $('#qf').style.display = 'flex'; $('#qlab').textContent = it.name + ' – ' + tx('kitna', 'कितना') + ' (' + it.unit + ')'; $('#qq').value = 1; return; }
  if (d.setq) { $('#qq').value = d.setq; buzz(15); return; }
  if (d.chh) { $('#cf').value = today(); $('#ct').value = d.chh; buzz(); return; }
  if (d.delgiven) { if (!confirm(tx('Ye entry hatani hai?', 'ये एंट्री हटानी है?'))) return; return api('deleteGiven', { id: d.delgiven }).then(function () { toast(tx('Hata di', 'हटा दी')); V.cache = {}; render(); }, function (er) { toast(er.message, true); }); }
  if (d.delcounter) { if (!confirm(tx('Ye entry hatani hai?', 'ये एंट्री हटानी है?'))) return; return api('deleteCounter', { id: d.delcounter }).then(function () { toast(tx('Hata di', 'हटा दी')); V.cache = {}; render(); }, function (er) { toast(er.message, true); }); }
  if (d.period) { V.period = d.period; return render(); }
  if (d.edit !== undefined) { V.edit = d.edit; return go('edit'); }
  if (d.staffroute) { V.staff = d.staffroute; return go('route'); }
  if (d.client) { var c = d.client.split('|'); S.client = c[0]; S.clientName = c[1]; saveS(); V.cache = {}; return go('aaj'); }
  if (d.reset) { if (!confirm('Code ' + d.reset + ' ka naya password banana hai? Purana kaam nahi karega.')) return; return api('resetPassword', { code: d.reset }).then(function (r) { alert('Code ' + r.code + ' ka naya password: ' + r.password + '\n\nIse staff ko de do.'); }, function (er) { toast(er.message, true); }); }
  if (d.active) { var a = d.active.split('|'); return api('setActive', { code: a[0], active: a[1] === '1' }).then(function () { delete V.cache.users; pcPut('users', null); V.cache = {}; render(); }, function (er) { toast(er.message, true); }); }
  if (d.hideitem) { var h = d.hideitem.split('|'); if (!confirm(h[1] + ' list se hatana hai?')) return; return api('saveItem', { id: h[0], name: h[1], unit: h[2], active: false }).then(function () { V.cache = {}; render(); }, function (er) { toast(er.message, true); }); }
  switch (d.act) {
    case 'login': return doLogin();
    case 'profile': return doProfile();
    case 'menu': V.menu = true; return render();
    case 'closemenu': if (e.target === el) { V.menu = false; render(); } return;
    case 'back': return go(BACK[V.tab] !== undefined ? (BACK[V.tab] || (isOwner() ? 'aaj' : 'route')) : (isOwner() ? 'aaj' : 'route'));
    case 'refresh': V.cache = {}; try { ls(pcKey(), null); } catch (x) {} flush(); return render();
    case 'lang': ls(LS.lang, HI() ? 'en' : 'hi'); buzz(); return render();
    case 'savechange': {
      var c2 = house(), cow = Math.max(0, +$('#qc').value || 0), bh = Math.max(0, +$('#qb').value || 0); el.disabled = true;
      return withLoc({ custId: c2.id, date: V.date, shift: V.shift, cow: cow, bh: bh, remark: $('#rem').value }).then(function (x) { return send('saveChange', x); }).then(function (r) { done(r.queued ? tx('Phone mein save', 'फ़ोन में सेव') : (c2.hindi || c2.name) + ': ' + (cow ? COW + ' ' + L(cow) + ' ' : '') + (bh ? BH + ' ' + L(bh) : '') + (cow + bh ? '' : tx('aaj band', 'आज बंद'))); V.cache = {}; go('route'); }, function (er) { toast(er.message, true); el.disabled = false; });
    }
    case 'savegive': {
      var q = +$('#qq').value; if (!V.item || !(q > 0)) return toast(tx('Saman aur kitna, dono chuno', 'सामान और कितना, दोनों चुनो'), true); el.disabled = true; var it2 = V.allItems.find(function (i) { return i.id === V.item; });
      return withLoc({ custId: V.cust, itemId: V.item, qty: q, date: V.date }).then(function (x) { return send('giveItem', x); }).then(function (r) { done((r.queued ? tx('Phone mein save · ', 'फ़ोन में सेव · ') : '') + it2.name + ' ' + Q(q) + ' ' + it2.unit, r.queued || !r.id ? null : function () { return api('deleteGiven', { id: r.id }); }); V.cache = {}; V.item = null; go('ghar'); }, function (er) { toast(er.message, true); el.disabled = false; });
    }
    case 'savecounter': {
      var q2 = +$('#qq').value; if (!V.item || !(q2 > 0)) return toast(tx('Saman aur kitna, dono chuno', 'सामान और कितना, दोनों चुनो'), true); el.disabled = true; var it3 = V.allItems.find(function (i) { return i.id === V.item; });
      return send('counterSale', { itemId: V.item, qty: q2, note: $('#qn').value, date: V.date }).then(function (r) { done((r.queued ? tx('Phone mein save · ', 'फ़ोन में सेव · ') : '') + it3.name + ' ' + Q(q2) + ' ' + it3.unit, r.queued || !r.id ? null : function () { return api('deleteCounter', { id: r.id }); }); V.cache = {}; V.item = null; render(); }, function (er) { toast(er.message, true); el.disabled = false; });
    }
    case 'savechh': {
      var f = $('#cf').value, t = $('#ct').value; if (!f || !t || t < f) return toast(tx('Tareekh sahi chuno', 'तारीख़ सही चुनो'), true); el.disabled = true;
      return api('addChhutti', { custId: V.cust, from: f, to: t }).then(function () { done(tx('Chhutti: ', 'छुट्टी: ') + showDate(f) + ' → ' + showDate(t)); V.cache = {}; go('ghar'); }, function (er) { toast(er.message, true); el.disabled = false; });
    }
    case 'houseloc': el.disabled = true; LOC = null; return getLoc().then(function (l) { if (!l.lat) { el.disabled = false; return toast(tx('Location nahi mili. Phone mein Location chalu karo.', 'लोकेशन नहीं मिली। फ़ोन में लोकेशन चालू करो।'), true); } return api('saveHouseLoc', { custId: V.cust, lat: l.lat, lng: l.lng, acc: l.acc }).then(function () { done(tx('Ghar ki location save', 'घर की लोकेशन सेव')); V.cache = {}; render(); }); }).catch(function (er) { el.disabled = false; toast(er.message, true); });
    case 'custom': V.from = $('#rf').value; V.to = $('#rt').value; return render();
    case 'csv': return downloadCsv();
    case 'savecust': return saveCust(d.id);
    case 'additem': { var n = $('#in_n').value.trim(), u = $('#in_u').value.trim(); if (n.length < 2) return toast('Naam daalo', true); return api('saveItem', { name: n, unit: u }).then(function () { done(n + ' jud gaya'); V.cache = {}; render(); }, function (er) { toast(er.message, true); }); }
    case 'savepw': return api('changePassword', { oldPassword: $('#op').value, newPassword: $('#np').value }).then(function () { done(tx('Password badal gaya', 'पासवर्ड बदल गया')); go(isOwner() ? 'aaj' : 'route'); }, function (er) { $('#pwerr').textContent = er.message; });
  }
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el.dataset.act === 'date') { V.date = el.value || today(); V.cache = {}; render(); }
  if (el.dataset.act === 'pickstaff') { V.staff = el.value; render(); }
});
document.addEventListener('input', function (e) {
  if (e.target.dataset.act === 'filter') { var q = e.target.value.toLowerCase(); document.querySelectorAll('#rows [data-name]').forEach(function (r) { r.style.display = r.dataset.name.indexOf(q) >= 0 ? '' : 'none'; }); }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.target.id === 'pw' || e.target.id === 'code')) doLogin(); if (e.key === 'Enter' && e.target.id === 'pe') doProfile(); });
document.addEventListener('visibilitychange', function () { if (!document.hidden && S && S.day !== today()) render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
render(); flush();
