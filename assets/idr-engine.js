/* Jinovate – Inverted duty structure refund engine (Rule 89(5), CGST Rules)
   Pure functions, no DOM. Works in the browser (window.JIDR) and in Node (module.exports).
   Law built in:
   - Periods up to Oct-2026: Rule 89(5) as amended by Notification 14/2022-CT (05-07-2022):
       Max refund = (A x B / C) - D x (B / E)
       B = Net ITC = ITC availed on inputs only; E = ITC availed on inputs and input services.
   - Periods from Nov-2026: Rule 89(5) as substituted by Notification 05/2026-CT (26-10-2026):
       Max refund = (A x B / C) - D
       B = Net ITC = ITC on inputs + ITC on eligible input services (ITC availed on/after 01-11-2026)
           + ITC on capital goods attributable to the period (capital goods with ITC availed on/after
           01-04-2027, 1/60 per month).
   - C = Adjusted Total Turnover, Rule 89(4)(E): turnover in the State excluding exempt supplies
       (nil-rated, exempt and non-GST are excluded; zero-rated supplies are included).
*/
(function (root) {
  'use strict';

  var NEW_RULE_FROM = '2026-11';      // first month under Notification 05/2026-CT
  var CG_FROM = '2027-04';            // capital goods ITC counts if availed on/after this month
  var MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

  function num(v) {
    if (v === null || v === undefined || v === '' || v === '-' || v === 'NA') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v).replace(/[,\s₹%]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function r2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }
  function norm(s) { return String(s === null || s === undefined ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }

  /* ---------- month keys ---------- */
  // Accepts "May'24", "May-24", "052024", "2024-05", "May 2024", Date
  function monthKey(v) {
    if (v === null || v === undefined || v === '') return '';
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0');
    var s = String(v).trim();
    var m = s.match(/^(\d{2})(\d{4})$/);                    // 052024
    if (m) return m[2] + '-' + m[1];
    m = s.match(/^(\d{4})-(\d{2})/);                        // 2024-05
    if (m) return m[1] + '-' + m[2];
    m = s.match(/^([A-Za-z]{3})[A-Za-z]*[\s'\-\/]*(\d{2,4})$/); // May'24, May-24, May 2024
    if (m) {
      var mi = MONTHS.indexOf(m[1].toLowerCase());
      if (mi < 0) return '';
      var y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
      return y + '-' + String(mi + 1).padStart(2, '0');
    }
    return '';
  }
  // Month name + FY "2024-25" -> key
  function monthFromFY(monthName, fy) {
    var mi = MONTHS.indexOf(String(monthName).trim().slice(0, 3).toLowerCase());
    var m = String(fy).match(/(\d{4})/);
    if (mi < 0 || !m) return '';
    var y = Number(m[1]) + (mi < 3 ? 1 : 0);
    return y + '-' + String(mi + 1).padStart(2, '0');
  }
  function monthLabel(k) {
    if (!k) return '';
    var p = k.split('-');
    return MONTHS[Number(p[1]) - 1].replace(/^./, function (c) { return c.toUpperCase(); }) + '-' + p[0].slice(2);
  }
  function monthRange(from, to) {
    var out = [], y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
    var ty = Number(to.slice(0, 4)), tm = Number(to.slice(5, 7));
    var guard = 0;
    while ((y < ty || (y === ty && m <= tm)) && guard++ < 240) {
      out.push(y + '-' + String(m).padStart(2, '0'));
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  /* ---------- GSTIN ---------- */
  var STATES = {'01':'Jammu and Kashmir','02':'Himachal Pradesh','03':'Punjab','04':'Chandigarh','05':'Uttarakhand','06':'Haryana','07':'Delhi','08':'Rajasthan','09':'Uttar Pradesh','10':'Bihar','11':'Sikkim','12':'Arunachal Pradesh','13':'Nagaland','14':'Manipur','15':'Mizoram','16':'Tripura','17':'Meghalaya','18':'Assam','19':'West Bengal','20':'Jharkhand','21':'Odisha','22':'Chhattisgarh','23':'Madhya Pradesh','24':'Gujarat','25':'Daman and Diu','26':'Dadra and Nagar Haveli and Daman and Diu','27':'Maharashtra','28':'Andhra Pradesh (old)','29':'Karnataka','30':'Goa','31':'Lakshadweep','32':'Kerala','33':'Tamil Nadu','34':'Puducherry','35':'Andaman and Nicobar Islands','36':'Telangana','37':'Andhra Pradesh','38':'Ladakh','97':'Other Territory','99':'Centre Jurisdiction'};
  var PAN_TYPE = {
    C: 'Company (Private / Public Limited or OPC)',
    F: 'Firm or LLP',
    P: 'Individual / Proprietorship',
    H: 'Hindu Undivided Family (HUF)',
    A: 'Association of Persons (AOP)',
    B: 'Body of Individuals (BOI)',
    T: 'Trust',
    L: 'Local Authority',
    J: 'Artificial Juridical Person',
    G: 'Government'
  };
  var GST_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstinCheckDigit(first14) {
    var sum = 0;
    for (var i = 0; i < 14; i++) {
      var v = GST_CHARS.indexOf(first14[i]);
      var p = v * (i % 2 === 0 ? 1 : 2);
      sum += Math.floor(p / 36) + (p % 36);
    }
    return GST_CHARS[(36 - (sum % 36)) % 36];
  }
  function analyseGstin(raw) {
    var g = String(raw || '').toUpperCase().replace(/\s/g, '');
    var res = { gstin: g, valid: false, error: '' };
    if (g.length !== 15) { res.error = 'GSTIN has 15 characters.'; return res; }
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) { res.error = 'This does not look like a GSTIN. Format: 2 digits, 10-character PAN, 1 digit/letter, Z, check character.'; return res; }
    if (gstinCheckDigit(g.slice(0, 14)) !== g[14]) { res.error = 'The last character (check digit) does not match. Please re-check the GSTIN.'; return res; }
    res.valid = true;
    res.stateCode = g.slice(0, 2);
    res.state = STATES[res.stateCode] || 'Unknown state code';
    res.pan = g.slice(2, 12);
    res.panType = g[5];
    res.constitution = PAN_TYPE[g[5]] || 'Other';
    res.isCompany = g[5] === 'C';
    res.entityNo = g[12];
    return res;
  }

  /* ---------- sheet helpers (rows = array of arrays) ---------- */
  function findHeader(rows, tests, maxScan) {
    maxScan = Math.min(rows.length, maxScan || 15);
    for (var i = 0; i < maxScan; i++) {
      var r = rows[i] || [];
      var cells = r.map(norm);
      var ok = tests.every(function (t) { return cells.some(function (c) { return t.test(c); }); });
      if (ok) return i;
    }
    return -1;
  }
  // first-occurrence column finder over one or two header rows
  function colFinder(h1, h2) {
    var names = [];
    var len = Math.max(h1 ? h1.length : 0, h2 ? h2.length : 0);
    for (var j = 0; j < len; j++) {
      var a = h1 ? norm(h1[j]) : '', b = h2 ? norm(h2[j]) : '';
      names.push({ a: a, b: b });
    }
    return function (re) {
      for (var j = 0; j < names.length; j++) {
        if ((names[j].b && re.test(names[j].b)) || (!names[j].b && re.test(names[j].a))) return j;
      }
      for (var k = 0; k < names.length; k++) { if (re.test(names[k].a) || re.test(names[k].b)) return k; }
      return -1;
    };
  }

  /* ---------- GSTR-2B (portal Excel) ---------- */
  // book = { sheetName: rows[][] }
  function parse2B(book, fileName) {
    var out = { kind: '2B', file: fileName || '', month: '', docs: [], summary: null, warnings: [] };
    var names = Object.keys(book);
    var readme = names.filter(function (n) { return /read ?me/i.test(n); })[0];
    var fy = '', per = '';
    if (readme) {
      book[readme].slice(0, 14).forEach(function (r) {
        var v = (r || []).filter(function (x) { return x !== null && x !== undefined && x !== ''; });
        var k = norm(v[0]);
        if (k === 'financial year') fy = v[1];
        if (k === 'tax period') per = v[1];
      });
    }
    out.month = monthFromFY(per, fy);
    if (!out.month) out.month = monthKey((String(fileName || '').match(/(\d{6})_/) || [])[1] || '');

    function take(sheetName, kind) {
      var rows = book[sheetName]; if (!rows) return;
      var hi = findHeader(rows, [/^gstin of supplier/], 12);
      if (hi < 0) return;
      var col = colFinder(rows[hi], rows[hi + 1]);
      var cG = 0, cName = col(/trade\/legal name/);
      var cNo = kind === 'inv' ? col(/^invoice number/) : col(/^note number/);
      var cType = kind === 'inv' ? col(/^invoice type/) : col(/^note type/);
      var cDt = kind === 'inv' ? col(/^invoice date/) : col(/^note date/);
      var cRcm = col(/reverse charge/), cRate = col(/^rate/);
      var cI = col(/^integrated tax/), cC = col(/^central tax/), cS = col(/^state\/ut tax/);
      var cAv = col(/^itc availability/), cPer = col(/gstr-1.*period/);
      for (var i = hi + 2; i < rows.length; i++) {
        var r = rows[i]; if (!r) continue;
        var g = String(r[cG] || '').trim();
        if (g.length !== 15) continue;
        var ig = num(r[cI]), cg = num(r[cC]), sg = num(r[cS]);
        var sign = 1, t = norm(r[cType]);
        if (kind === 'note' && /credit/.test(t)) sign = -1;
        out.docs.push({
          month: out.month, gstin: g, name: String(r[cName] || '').trim(),
          doc: kind === 'inv' ? 'Invoice' : (sign < 0 ? 'Credit note' : 'Debit note'),
          no: String(r[cNo] === undefined ? '' : r[cNo]), date: String(r[cDt] === undefined ? '' : r[cDt]),
          rate: cRate >= 0 ? num(r[cRate]) : null,
          igst: sign * ig, cgst: sign * cg, sgst: sign * sg, tax: r2(sign * (ig + cg + sg)),
          rcm: /^y/i.test(String(r[cRcm] || '')),
          available: !/^n/i.test(String(r[cAv] || 'Yes'))
        });
      }
    }
    names.forEach(function (n) {
      var k = n.trim().toUpperCase();
      if (k === 'B2B') take(n, 'inv');
      else if (k === 'B2B-CDNR') take(n, 'note');
    });
    if (names.some(function (n) { return /^impg$/i.test(n.trim()); })) {
      var rows = book[names.filter(function (n) { return /^impg$/i.test(n.trim()); })[0]];
      var hi = findHeader(rows, [/bill of entry/], 12);
      if (hi >= 0) {
        var col = colFinder(rows[hi], rows[hi + 1]);
        var cI = col(/^integrated tax/), cNo = col(/bill of entry number|^number/), cDt = col(/bill of entry date|^date/);
        for (var i = hi + 2; i < rows.length; i++) {
          var r = rows[i]; if (!r) continue;
          var ig = num(r[cI]); if (!ig) continue;
          out.docs.push({ month: out.month, gstin: 'IMPORT', name: 'Import of goods (Bill of Entry)', doc: 'Bill of entry', no: String(r[cNo] || ''), date: String(r[cDt] || ''), rate: null, igst: ig, cgst: 0, sgst: 0, tax: r2(ig), rcm: false, available: true });
        }
      }
    }
    // Summary cross-check from "ITC Available"
    var sumSheet = names.filter(function (n) { return /^itc available$/i.test(n.trim()); })[0];
    if (sumSheet) {
      var a = null, cn = 0, rc = 0;
      book[sumSheet].forEach(function (r) {
        var v = (r || []).filter(function (x) { return x !== null && x !== undefined && x !== ''; });
        if (!v.length) return;
        if (v[0] === 'I' && /all other itc/i.test(String(v[1]))) a = num(v[3]) + num(v[4]) + num(v[5]);
        if (v[0] === 'III') rc = num(v[3]) + num(v[4]) + num(v[5]);
        if (v[0] === 'I' && /^others$/i.test(String(v[1]).trim())) cn = num(v[3]) + num(v[4]) + num(v[5]);
      });
      if (a !== null) out.summary = { itcOther: r2(a - cn), rcm: r2(rc) };
    }
    ['B2BA', 'ISD', 'B2B-CDNRA'].forEach(function (nm) {
      var sn = names.filter(function (n) { return n.trim().toUpperCase() === nm; })[0];
      if (!sn) return;
      var cnt = (book[sn] || []).filter(function (r) { return r && r.some(function (x) { return /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(String(x || '').trim()); }); }).length;
      if (cnt) out.warnings.push(nm + ' in "' + out.file + '" has ' + cnt + ' row(s), which are not read – add that ITC by hand if it was availed.');
    });
    if (!out.month) out.warnings.push('Could not read the tax period from the GSTR-2B file "' + out.file + '".');
    if (!out.docs.length) out.warnings.push('No B2B documents found in "' + out.file + '". Is this the GSTR-2B Excel downloaded from the GST portal?');
    return out;
  }

  /* ---------- GSTR-1 ---------- */
  function blankG1() { return { kind: 'G1', file: '', lines: [], warnings: [] }; }
  // line: {month, cat: 'taxable'|'zero'|'exempt', rate, taxable, tax, src}
  function pushLine(out, month, rate, taxable, tax, src, zero) {
    if (!taxable && !tax) return;
    var cat = zero ? 'zero' : (rate > 0 ? 'taxable' : 'exempt');
    out.lines.push({ month: month, cat: cat, rate: rate, taxable: r2(taxable), tax: r2(tax), src: src });
  }

  function parseG1Book(book, fileName, defaultMonth) {
    var out = blankG1(); out.file = fileName || '';
    Object.keys(book).forEach(function (sn) {
      var key = sn.toLowerCase().replace(/[^a-z0-9]/g, '');
      var type = null;
      if (/^b2b(sezde)?$/.test(key)) type = 'b2b';
      else if (key === 'b2cl') type = 'b2cl';
      else if (key === 'b2cs') type = 'b2cs';
      else if (key === 'exp') type = 'exp';
      else if (key === 'cdnr') type = 'cdnr';
      else if (key === 'cdnur') type = 'cdnur';
      else if (key === 'exemp') type = 'exemp';
      if (!type) return;
      var rows = book[sn];
      if (type === 'exemp') {
        var hx = findHeader(rows, [/^nil rated/, /^exempted/], 12); if (hx < 0) return;
        var c = colFinder(rows[hx]);
        var cP = c(/return period/), cN = c(/^nil rated/), cE = c(/^exempted/), cG = c(/^non.?gst/);
        for (var i = hx + 1; i < rows.length; i++) {
          var r = rows[i]; if (!r) continue;
          var v = num(r[cN]) + num(r[cE]) + (cG >= 0 ? num(r[cG]) : 0);
          if (!v) continue;
          pushLine(out, monthKey(cP >= 0 ? r[cP] : '') || defaultMonth, 0, v, 0, 'Nil / exempt / non-GST', false);
        }
        return;
      }
      var hi = findHeader(rows, [/^rate$/, /taxable value/], 12); if (hi < 0) return;
      var col = colFinder(rows[hi]);
      var cPer = col(/return period/), cRate = col(/^rate$/), cTx = col(/taxable value/);
      var cI = col(/^igst|^integrated tax/), cC = col(/^cgst|^central tax/), cS = col(/^sgst|^state/);
      var cNote = col(/note type|document type/), cInvType = col(/invoice type/), cExpType = col(/export type/);
      var cApp = col(/applicable %/), cRc = col(/^reverse charge/);
      var hasTax = cI >= 0 || cC >= 0;
      for (var j = hi + 1; j < rows.length; j++) {
        var row = rows[j]; if (!row) continue;
        var tx = num(row[cTx]); if (!tx) continue;
        var rt = num(row[cRate]);
        var app = cApp >= 0 ? num(row[cApp]) : 0;
        var tax = hasTax ? num(row[cI]) + num(row[cC]) + num(row[cS]) : tx * rt / 100 * (app === 65 ? 0.65 : 1);
        if (cRc >= 0 && /^y/i.test(String(row[cRc] || ''))) out.rcmOut = (out.rcmOut || 0) + 1;
        var sign = 1;
        if ((type === 'cdnr' || type === 'cdnur') && /^c/i.test(String(row[cNote] || ''))) sign = -1;
        var zero = type === 'exp' || (cInvType >= 0 && /sez/i.test(String(row[cInvType] || '')));
        var mk = monthKey(cPer >= 0 ? row[cPer] : '') || defaultMonth;
        var label = { b2b: 'B2B', b2cl: 'B2C large', b2cs: 'B2C small', exp: 'Exports', cdnr: 'Credit/debit notes (registered)', cdnur: 'Credit/debit notes (unregistered)' }[type];
        if (zero) label = type === 'exp' ? 'Exports' : 'SEZ supplies';
        pushLine(out, mk, rt, sign * tx, sign * tax, label, zero);
      }
    });
    if (!out.lines.length) out.warnings.push('No outward supply rows found in "' + out.file + '". Upload the GSTR-1 Excel/JSON downloaded from the GST portal, or enter figures by hand.');
    if (out.rcmOut) out.warnings.push(out.rcmOut + ' outward line(s) are under reverse charge – the tax on them is paid by the buyer, so check the tax payable (D) for those.');
    return out;
  }

  function parseG1Json(j, fileName) {
    var out = blankG1(); out.file = fileName || '';
    var mk = monthKey(j.fp || j.ret_period || '');
    function itms(list, src, zero, sign) {
      (list || []).forEach(function (it) {
        var d = it.itm_det || it;
        var tx = num(d.txval), rt = num(d.rt);
        var tax = num(d.iamt) + num(d.camt) + num(d.samt);
        pushLine(out, mk, rt, (sign || 1) * tx, (sign || 1) * tax, src, zero);
      });
    }
    (j.b2b || []).forEach(function (c) { (c.inv || []).forEach(function (inv) { var z = /^sew|sez/i.test(inv.inv_typ || '') ; if (/^y/i.test(inv.rchrg || '')) out.rcmOut = (out.rcmOut || 0) + 1; itms(inv.itms, z ? 'SEZ supplies' : 'B2B', z); }); });
    (j.b2cl || []).forEach(function (c) { (c.inv || []).forEach(function (inv) { itms(inv.itms, 'B2C large'); }); });
    (j.b2cs || []).forEach(function (r) { pushLine(out, mk, num(r.rt), num(r.txval), num(r.iamt) + num(r.camt) + num(r.samt), 'B2C small', false); });
    (j.exp || []).forEach(function (c) { (c.inv || []).forEach(function (inv) { itms(inv.itms, 'Exports', true); }); });
    (j.cdnr || []).forEach(function (c) { (c.nt || []).forEach(function (n) { itms(n.itms, 'Credit/debit notes (registered)', false, /^c/i.test(n.ntty || '') ? -1 : 1); }); });
    (j.cdnur || []).forEach(function (n) { itms(n.itms, 'Credit/debit notes (unregistered)', /exp/i.test(n.typ || ''), /^c/i.test(n.ntty || '') ? -1 : 1); });
    var nil = j.nil && (j.nil.inv || j.nil);
    (Array.isArray(nil) ? nil : []).forEach(function (n) { pushLine(out, mk, 0, num(n.nil_amt) + num(n.expt_amt) + num(n.ngsup_amt), 0, 'Nil / exempt / non-GST', false); });
    if (!mk) out.warnings.push('No return period (fp) in "' + out.file + '".');
    if (!out.lines.length) out.warnings.push('No outward supply data found in "' + out.file + '".');
    return out;
  }

  /* ---------- supplier category guess ---------- */
  var SERVICE_WORDS = /transport|cargo|logistic|courier|carrier|roadways|freight|movers|express|airtel|jio|vodafone|bharti|telecom|broadband|internet|insurance|consult|advis|legal|chartered|associates|security|manpower|staffing|rent|realty|estate|hotel|travel|tour|bank|finance|software|technolog|infotech|solutions|services|maintenance|repair|advertis|media|google|amazon web|microsoft|zoho/i;
  function guessCategory(name, rcm) {
    if (rcm) return 'service';
    return SERVICE_WORDS.test(name || '') ? 'service' : 'input';
  }

  /* ---------- core computation ---------- */
  function formulaFor(months) {
    if (!months.length) return 'new';
    var allNew = months.every(function (m) { return m >= NEW_RULE_FROM; });
    var allOld = months.every(function (m) { return m < NEW_RULE_FROM; });
    return allNew ? 'new' : (allOld ? 'old' : 'mixed');
  }

  /* inp = {
       months: ['2024-05',...],
       invertedRates: [5, ...],
       outward: [{month, cat, rate, taxable, tax}],    // from G1 or manual
       itc: [{month, cat:'input'|'service'|'capital'|'blocked', tax}],   // availed ITC
       rcmServiceItc: {month: amount} or number,        // RCM ITC on input services availed in 3B
       capitalAttributable: number,                      // only counts from Apr-2027
       reversals: number,                                // Rule 42/43 etc. reducing Net ITC
       ledgerBalance: number|null
     } */
  function compute(inp) {
    var months = inp.months.slice().sort();
    var inSet = {}; months.forEach(function (m) { inSet[m] = 1; });
    var inv = {}; (inp.invertedRates || []).forEach(function (r) { inv[String(Number(r))] = 1; });
    var A = 0, D = 0, C = 0, zero = 0, exempt = 0, other = 0;
    var byRate = {};
    (inp.outward || []).forEach(function (l) {
      if (months.length && l.month && !inSet[l.month]) return;
      if (l.cat === 'exempt') { exempt += l.taxable; return; }
      if (l.cat === 'zero') { zero += l.taxable; C += l.taxable; return; }
      C += l.taxable;
      var k = String(Number(l.rate));
      byRate[k] = byRate[k] || { rate: Number(l.rate), taxable: 0, tax: 0 };
      byRate[k].taxable += l.taxable; byRate[k].tax += l.tax;
      if (inv[k]) { A += l.taxable; D += l.tax; } else other += l.taxable;
    });
    var itcIn = 0, itcSvc = 0, itcSvcEligible = 0, itcCap = 0, itcBlocked = 0;
    (inp.itc || []).forEach(function (d) {
      if (months.length && d.month && !inSet[d.month]) return;
      if (d.cat === 'input') itcIn += d.tax;
      else if (d.cat === 'service') { itcSvc += d.tax; if (!d.month || d.month >= NEW_RULE_FROM) itcSvcEligible += d.tax; }
      else if (d.cat === 'capital') itcCap += d.tax;
      else itcBlocked += d.tax;
    });
    var rcm = 0, rcmEligible = 0;
    if (typeof inp.rcmServiceItc === 'number') { rcm = inp.rcmServiceItc; rcmEligible = months.length && months[months.length - 1] >= NEW_RULE_FROM ? rcm : 0; }
    else if (inp.rcmServiceItc) Object.keys(inp.rcmServiceItc).forEach(function (m) { var v = num(inp.rcmServiceItc[m]); rcm += v; if (m >= NEW_RULE_FROM) rcmEligible += v; });
    var capAttr = months.length && months[months.length - 1] >= CG_FROM ? num(inp.capitalAttributable) : 0;
    var rev = num(inp.reversals);
    var itcIn2B = itcIn;
    if (inp.inputsOverride !== null && inp.inputsOverride !== undefined && inp.inputsOverride !== '') itcIn = num(inp.inputsOverride);

    var mode = formulaFor(months);
    var res = { mode: mode, months: months, A: r2(A), D: r2(D), C: r2(C), zero: r2(zero), exempt: r2(exempt), otherTaxable: r2(other),
      byRate: Object.keys(byRate).map(function (k) { var o = byRate[k]; return { rate: o.rate, taxable: r2(o.taxable), tax: r2(o.tax), inverted: !!inv[k] }; }).sort(function (a, b) { return a.rate - b.rate; }),
      itcInputs: r2(itcIn), itcInputs2B: r2(itcIn2B), itcServices: r2(itcSvc + rcm), itcServicesEligible: r2(itcSvcEligible + rcmEligible), itcCapital: r2(itcCap), capAttr: r2(capAttr), itcBlocked: r2(itcBlocked), reversals: r2(rev) };

    // Old rule (Notification 14/2022)
    var Bo = itcIn - rev, Eo = itcIn + itcSvc + rcm - rev;
    var oldR = { B: r2(Bo), E: r2(Eo) };
    oldR.part1 = C > 0 ? A * Bo / C : 0;
    oldR.part2 = Eo > 0 ? D * Bo / Eo : 0;
    oldR.max = r2(oldR.part1 - oldR.part2);
    // New rule (Notification 05/2026)
    var Bn = itcIn + itcSvcEligible + rcmEligible + capAttr - rev;
    var newR = { B: r2(Bn) };
    newR.part1 = C > 0 ? A * Bn / C : 0;
    newR.part2 = D;
    newR.max = r2(newR.part1 - newR.part2);
    oldR.part1 = r2(oldR.part1); oldR.part2 = r2(oldR.part2); newR.part1 = r2(newR.part1); newR.part2 = r2(newR.part2);
    res.old = oldR; res['new'] = newR;
    var primary = mode === 'old' ? oldR : newR;
    res.maxRefund = Math.max(0, primary.max);
    res.claimable = res.maxRefund;
    if (inp.ledgerBalance !== null && inp.ledgerBalance !== undefined && inp.ledgerBalance !== '') {
      res.ledgerBalance = num(inp.ledgerBalance);
      res.claimable = Math.max(0, Math.min(res.maxRefund, res.ledgerBalance));
    }
    res.claimable = Math.floor(res.claimable);
    res.provisional = Math.floor(res.claimable * 0.9);
    // warnings
    var w = [];
    if (!A) w.push('No inverted-rated turnover selected. Tick the output tax rates that are lower than the rate on your inputs.');
    if (C && A > C + 0.5) w.push('Inverted turnover is more than adjusted total turnover – please check the figures.');
    if (primary.max < 0) w.push('The formula gives a negative figure: tax payable on the inverted supply is more than the ITC attributable to it, so no refund arises for this period.');
    if (mode === 'mixed') w.push('This period runs across 1 November 2026. The new formula (Notification 05/2026-CT) is shown, with input-service ITC counted only for months from November 2026. The old formula is shown for comparison – file each side of the date separately if your officer prefers.');
    if (inp.inputsOverride !== null && inp.inputsOverride !== undefined && inp.inputsOverride !== '' && itcIn2B && Math.abs(itcIn2B - itcIn) > 1) w.push('ITC on inputs as per GSTR-3B (₹' + r2(itcIn) + ') differs from GSTR-2B (₹' + r2(itcIn2B) + ') by ₹' + r2(itcIn - itcIn2B) + '. Only ITC that is in GSTR-2B and availed in GSTR-3B is refundable – check the difference before filing.');
    if (itcBlocked) w.push('ITC marked as blocked/ineligible (₹' + r2(itcBlocked) + ') has been left out of Net ITC.');
    if (itcCap && !capAttr) w.push('ITC on capital goods is not part of Net ITC for this period (it counts only for capital goods with ITC availed from 1 April 2027, at 1/60 per month).');
    res.warnings = w;
    return res;
  }

  // Month-wise run, reusing the same inputs
  function computeMonthly(inp) {
    return inp.months.map(function (m) {
      var x = {}; for (var k in inp) x[k] = inp[k];
      x.months = [m];
      if (inp.rcmServiceItc && typeof inp.rcmServiceItc === 'object') { var o = {}; o[m] = inp.rcmServiceItc[m] || 0; x.rcmServiceItc = o; }
      else x.rcmServiceItc = 0;
      x.capitalAttributable = 0; x.reversals = 0; x.ledgerBalance = null;
      var r = compute(x);
      return { month: m, A: r.A, C: r.C, B: r.mode === 'old' ? r.old.B : r['new'].B, D: r.D, max: r.mode === 'old' ? r.old.max : r['new'].max, mode: r.mode };
    });
  }

  var api = { num: num, r2: r2, monthKey: monthKey, monthFromFY: monthFromFY, monthLabel: monthLabel, monthRange: monthRange,
    analyseGstin: analyseGstin, gstinCheckDigit: gstinCheckDigit, parse2B: parse2B, parseG1Book: parseG1Book, parseG1Json: parseG1Json,
    guessCategory: guessCategory, compute: compute, computeMonthly: computeMonthly, formulaFor: formulaFor, NEW_RULE_FROM: NEW_RULE_FROM, CG_FROM: CG_FROM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JIDR = api;
})(this);
