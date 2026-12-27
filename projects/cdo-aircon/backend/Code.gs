/**
 * Aircon booking backend. Google Sheet = database, Drive = photos,
 * Gmail = emails, Google Calendar = schedule.
 * I-paste ito sa Extensions > Apps Script ng isang Google Sheet. Tingnan ang SETUP.md.
 */

// ---------- PALITAN ANG MGA ITO ----------
var SETTINGS = {
  BUSINESS: 'Fresh Start Aircon',
  SITE_URL: 'https://PALITAN-ITO.com/',      // kung saan naka-upload ang site
  ADMIN_EMAIL: '',                           // blangko = email ng may-ari ng Sheet
  PAY_METHODS: [                             // makikita lang ng customer sa quotation page
    { name: 'GCash', number: '09XX XXX XXXX', holder: 'PANGALAN NG ACCOUNT' }
  ],
  PAY_PERCENT: 100,                          // 100 = buong bayad; 50 = 50% muna, balance pagkatapos ng service
  QUOTE_VALID_DAYS: 7,
  SLOTS: ['8:00 AM', '10:30 AM', '1:00 PM', '3:30 PM'],
  SLOT_MINUTES: 120,
  TEAMS: 1,                                  // ilang team ang sabay na makakapagtrabaho
  CLOSED_WEEKDAYS: [0],                      // 0 = Linggo, 1 = Lunes ... 6 = Sabado
  WINDOW_DAYS: 2,                            // 2 araw mula sa araw ng bayad
  MIN_LEAD_HOURS: 12                         // para hindi mabook ang 8 AM kung 11 PM na nagbayad
};
// -----------------------------------------

var TZ = 'Asia/Manila';
var COLS = ['id', 'created', 'status', 'name', 'phone', 'email', 'address', 'service', 'units', 'notes',
  'photos', 'items', 'total', 'payNow', 'quoteNote', 'quotedOn', 'validUntil', 'payRef', 'proof', 'paidOn',
  'date', 'time', 'technician', 'eventId', 'token'];
var ST = { NEW: 'New', QUOTED: 'Quoted', VERIFY: 'For verification', CONFIRMED: 'Confirmed', DONE: 'Done', CANCELLED: 'Cancelled' };

/** Patakbuhin nang ISANG beses. Gagawa ng tabs, folder at admin passcode. */
function setup() {
  var ss = SpreadsheetApp.getActive();
  sheet_('Requests', COLS);
  sheet_('Blocked dates', ['date (YYYY-MM-DD)', 'reason']);
  var p = PropertiesService.getScriptProperties();
  p.setProperty('SHEET_ID', ss.getId());
  if (!p.getProperty('ADMIN_KEY')) p.setProperty('ADMIN_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  if (!p.getProperty('FOLDER')) p.setProperty('FOLDER', DriveApp.createFolder(SETTINGS.BUSINESS + ' - photos').getId());
  CalendarApp.getDefaultCalendar();
  MailApp.getRemainingDailyQuota();
  Logger.log('ADMIN PASSCODE: ' + p.getProperty('ADMIN_KEY'));
}

function doGet() { return out_({ ok: true, data: 'Aircon booking API is running' }); }

function doPost(e) {
  var lock = null;
  try {
    var b = JSON.parse(e.postData.contents);
    var fn = ACTIONS.hasOwnProperty(b.action) ? ACTIONS[b.action] : null;
    if (!fn) fail_('Unknown action.');
    if (b.action.indexOf('admin.') === 0 && b.key !== PropertiesService.getScriptProperties().getProperty('ADMIN_KEY')) {
      fail_('Mali ang passcode.', 'auth');
    }
    lock = LockService.getScriptLock();
    lock.waitLock(25000);
    var data = fn(b);
    SpreadsheetApp.flush();
    return out_({ ok: true, data: data });
  } catch (err) {
    if (!err.user) console.error(err);
    return out_({ ok: false, code: err.code || '', error: err.user ? err.message : 'May problema sa system. Subukan ulit pagkaraan ng ilang minuto.' });
  } finally {
    if (lock) lock.releaseLock();
  }
}

var ACTIONS = {
  // ---------- CUSTOMER ----------
  'request': function (b) {
    if (b.website) return { id: 'OK' }; // honeypot: bot ang nag-fill nito
    var r = {
      name: text_(b.name, 80), phone: text_(b.phone, 30), email: text_(b.email, 120).toLowerCase(),
      address: text_(b.address, 300), service: text_(b.service, 40), units: text_(b.units, 500), notes: text_(b.notes, 1000)
    };
    if (!r.name || !r.address) fail_('Kulang ang pangalan o address.');
    if (!/^\S+@\S+\.\S+$/.test(r.email)) fail_('Pakitingnan ang email address.');
    if (r.phone.replace(/\D/g, '').length < 10) fail_('Pakitingnan ang mobile number.');
    var photos = (b.photos || []).slice(0, 3);
    if (!r.units && !photos.length) fail_('Piliin ang klase ng aircon o magpadala ng picture.');

    var p = PropertiesService.getScriptProperties();
    var n = Number(p.getProperty('SEQ') || 1000) + 1;
    r.id = 'AC' + n;
    r.photos = photos.map(function (d, i) { return saveImage_(d, r.id + '-aircon-' + (i + 1)); }).join('\n');
    p.setProperty('SEQ', String(n));
    r.created = now_('yyyy-MM-dd HH:mm');
    r.status = ST.NEW;
    r.token = Utilities.getUuid().replace(/-/g, '');
    write_(r);

    tryMail_(r.email, 'Natanggap namin ang request mo (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Natanggap na namin ang request mo para sa ' + r.service.toLowerCase() + '.',
      ['Aircon', r.units || 'Base sa picture na pinadala mo'], ['Address', r.address],
      'Titingnan namin ang detalye at ie-email namin sa iyo ang quotation. Wala ka pang kailangang bayaran.'
    ]);
    tryMail_(admin_(), 'BAGONG REQUEST ' + r.id + ': ' + r.name, [
      ['Service', r.service], ['Aircon', r.units || '(tingnan ang picture)'], ['Notes', r.notes || '-'],
      ['Phone', r.phone], ['Email', r.email], ['Address', r.address], ['Pictures', String(photos.length)]
    ], 'Gumawa ng quotation', SETTINGS.SITE_URL + '#admin');
    return { id: r.id, email: r.email };
  },

  'quote.get': function (b) {
    var r = byToken_(b);
    var v = {
      id: r.id, status: r.status, name: r.name, address: r.address, service: r.service, units: r.units,
      items: items_(r), total: Number(r.total), payNow: Number(r.payNow), note: r.quoteNote, validUntil: r.validUntil,
      date: r.date, time: r.time
    };
    if (r.status === ST.QUOTED) {
      v.expired = r.validUntil < now_('yyyy-MM-dd');
      if (!v.expired) { v.payMethods = SETTINGS.PAY_METHODS; v.schedule = schedule_(); }
    }
    return v;
  },

  'quote.pay': function (b) {
    var r = byToken_(b);
    if (r.status !== ST.QUOTED) fail_('Naipadala na ang bayad para sa quotation na ito.', 'stale');
    if (r.validUntil < now_('yyyy-MM-dd')) fail_('Expired na ang quotation na ito. Mag-message sa amin para sa bago.', 'stale');
    if (!b.proof) fail_('I-upload ang proof of payment.');
    var open = schedule_().days.some(function (d) {
      return d.date === b.date && d.times.some(function (t) { return t.time === b.time && t.open; });
    });
    if (!open) fail_('May nauna na sa oras na iyan. Pumili ng ibang schedule.', 'slot');
    r.proof = saveImage_(b.proof, r.id + '-payment');
    r.payRef = text_(b.payRef, 60);
    r.paidOn = now_('yyyy-MM-dd HH:mm');
    r.date = b.date; r.time = b.time; r.status = ST.VERIFY;
    write_(r);
    tryMail_(r.email, 'Natanggap ang proof of payment mo (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Salamat! Iche-check muna namin ang bayad at ang availability ng team. Naka-reserve muna sa iyo ang oras na ito:',
      ['Schedule', when_(r)], 'Hintayin ang confirmation email namin bago ituring na final ang schedule.'
    ], 'Tingnan ang status', link_(r));
    tryMail_(admin_(), 'MAY NAGBAYAD ' + r.id + ': ' + r.name + ', ' + peso_(r.payNow), [
      ['Dapat bayaran', peso_(r.payNow)], ['Reference no.', r.payRef || '-'], ['Gustong schedule', when_(r)],
      'I-check muna sa GCash o bank app kung pumasok talaga ang pera bago i-confirm.'
    ], 'I-check at i-confirm', SETTINGS.SITE_URL + '#admin');
    return { ok: true };
  },

  // ---------- ADMIN ----------
  'admin.list': function () {
    return {
      percent: SETTINGS.PAY_PERCENT, slots: SETTINGS.SLOTS,
      rows: rows_().slice(-300).reverse().map(function (r) {
        var o = {}; COLS.forEach(function (c) { if (c !== 'token' && c !== 'eventId') o[c] = r[c]; });
        o.items = items_(r); return o;
      })
    };
  },

  'admin.quote': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.NEW && r.status !== ST.QUOTED) fail_('Hindi na puwedeng palitan ang quotation na ito.');
    var items = (b.items || []).map(function (i) {
      return { label: text_(i.label, 120).replace(/[|\n]/g, ' '), amount: Math.round(Number(i.amount) * 100) / 100 };
    }).filter(function (i) { return i.label && isFinite(i.amount); });
    var total = items.reduce(function (s, i) { return s + i.amount; }, 0);
    if (!items.length || total <= 0) fail_('Maglagay ng kahit isang item na may presyo.');
    r.items = items.map(function (i) { return i.label + ' | ' + i.amount; }).join('\n');
    r.total = String(total);
    r.payNow = String(Math.ceil(total * SETTINGS.PAY_PERCENT / 100));
    r.quoteNote = text_(b.note, 600);
    r.quotedOn = now_('yyyy-MM-dd');
    r.validUntil = addDays_(r.quotedOn, SETTINGS.QUOTE_VALID_DAYS);
    r.status = ST.QUOTED;
    var lines = ['Hi ' + r.name + ',', 'Ito ang quotation para sa ' + r.service.toLowerCase() + ' mo:'];
    items.forEach(function (i) { lines.push([i.label, peso_(i.amount)]); });
    lines.push(['TOTAL', peso_(total)]);
    if (r.quoteNote) lines.push(r.quoteNote);
    lines.push('Kung okay sa iyo, pindutin ang button para magbayad, i-upload ang proof of payment, at pumili ng schedule.',
      'Valid ang quotation hanggang ' + niceDate_(r.validUntil) + '.');
    mail_(r.email, 'Quotation mo: ' + peso_(total) + ' (' + r.id + ')', lines, 'Magbayad at pumili ng schedule', link_(r));
    write_(r); // naka-save lang kapag naipadala talaga ang email
    return { ok: true };
  },

  'admin.confirm': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.VERIFY) fail_('Hindi ito naghihintay ng verification.');
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date) || SETTINGS.SLOTS.indexOf(b.time) < 0) fail_('Pakitingnan ang petsa at oras.');
    if (taken_(b.date, b.time, r.id) >= SETTINGS.TEAMS) fail_('May ibang booking na sa oras na iyan.');
    var moved = b.date !== r.date || b.time !== r.time;
    r.date = b.date; r.time = b.time; r.technician = text_(b.technician, 80);
    var start = Utilities.parseDate(r.date + ' ' + r.time, TZ, 'yyyy-MM-dd h:mm a');
    r.eventId = CalendarApp.getDefaultCalendar().createEvent(r.id + ' ' + r.service + ': ' + r.name, start,
      new Date(start.getTime() + SETTINGS.SLOT_MINUTES * 60000), {
        location: r.address,
        description: [r.units, r.notes, 'Phone: ' + r.phone, 'Team: ' + (r.technician || '-')].filter(String).join('\n')
      }).getId();
    r.status = ST.CONFIRMED;
    write_(r);
    var balance = Number(r.total) - Number(r.payNow);
    var lines = ['Hi ' + r.name + ',', 'Confirmed na ang bayad at ang schedule mo.'];
    if (moved) lines.push('Inayos namin ang oras base sa availability ng team. Mag-reply agad kung hindi ka available.');
    lines.push(['Schedule', when_(r)], ['Address', r.address]);
    if (r.technician) lines.push(['Technician', r.technician]);
    if (balance > 0) lines.push(['Balance pagkatapos ng service', peso_(balance)]);
    lines.push('Bago dumating ang team: ilayo ang gamit sa ilalim ng aircon, at siguraduhing may malapit na saksakan at tubig.');
    return { warning: tryMail_(r.email, 'Confirmed: ' + when_(r) + ' (' + r.id + ')', lines) ? '' : 'Confirmed na, pero hindi naipadala ang email. Tawagan ang customer.' };
  },

  'admin.reject': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.VERIFY) fail_('Hindi ito naghihintay ng verification.');
    var reason = text_(b.reason, 400) || 'Hindi pa namin makita ang bayad sa account.';
    r.status = ST.QUOTED; r.date = ''; r.time = '';
    var min = addDays_(now_('yyyy-MM-dd'), 2);
    if (r.validUntil < min) r.validUntil = min; // bigyan ng oras para maitama
    write_(r);
    return { warning: tryMail_(r.email, 'May kailangang ayusin sa bayad (' + r.id + ')', [
      'Hi ' + r.name + ',', reason, 'Pakitingnan at i-upload ulit ang tamang proof of payment. Pipili ka ulit ng schedule. Kung sigurado kang nakabayad ka na, mag-reply sa email na ito.'
    ], 'I-upload ulit', link_(r)) ? '' : 'Hindi naipadala ang email. Tawagan ang customer.' };
  },

  'admin.done': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.CONFIRMED) fail_('Confirmed na booking lang ang puwedeng markahang tapos.');
    r.status = ST.DONE; write_(r); return { ok: true };
  },

  'admin.cancel': function (b) {
    var r = byId_(b.id);
    if (r.status === ST.DONE || r.status === ST.CANCELLED) fail_('Sarado na ang request na ito.');
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    r.status = ST.CANCELLED; r.eventId = ''; write_(r); return { ok: true };
  }
};

// ---------- SCHEDULE ----------
/** Unang WINDOW_DAYS na bukas na araw mula bukas. Kung puno lahat, hahanap ng pinakamaagang araw na may bakante. */
function schedule_() {
  var blocked = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))
    .getSheetByName('Blocked dates').getDataRange().getDisplayValues().slice(1).map(function (r) { return r[0].trim(); });
  var earliest = new Date().getTime() + SETTINGS.MIN_LEAD_HOURS * 3600000;
  var today = now_('yyyy-MM-dd'), days = [], hasOpen = false;
  for (var i = 1; i <= 30 && (days.length < SETTINGS.WINDOW_DAYS || !hasOpen); i++) {
    var d = addDays_(today, i);
    if (SETTINGS.CLOSED_WEEKDAYS.indexOf(new Date(d + 'T00:00:00Z').getUTCDay()) >= 0 || blocked.indexOf(d) >= 0) continue;
    var times = SETTINGS.SLOTS.map(function (t) {
      var ok = Utilities.parseDate(d + ' ' + t, TZ, 'yyyy-MM-dd h:mm a').getTime() >= earliest && taken_(d, t) < SETTINGS.TEAMS;
      if (ok) hasOpen = true;
      return { time: t, open: ok };
    });
    days.push({ date: d, times: times });
  }
  return { today: today, days: days };
}
function taken_(date, time, exceptId) {
  return rows_().filter(function (r) {
    return r.date === date && r.time === time && r.id !== exceptId && (r.status === ST.VERIFY || r.status === ST.CONFIRMED);
  }).length;
}

// ---------- SHEET ----------
function sheet_(name, header) {
  var ss = SpreadsheetApp.getActive(), s = ss.getSheetByName(name) || ss.insertSheet(name);
  s.getRange(1, 1, s.getMaxRows(), header.length).setNumberFormat('@'); // text, para hindi mawala ang 0 sa 09xx
  s.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  s.setFrozenRows(1);
  return s;
}
function req_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName('Requests'); }
var cache_ = null; // bawat tawag sa web app ay bagong execution
function rows_() {
  if (cache_) return cache_;
  cache_ = req_().getDataRange().getDisplayValues().slice(1).map(function (v, i) {
    var r = { _row: i + 2 }; COLS.forEach(function (c, j) { r[c] = v[j] || ''; }); return r;
  }).filter(function (r) { return r.id; });
  return cache_;
}
function write_(r) {
  var s = req_(), row = r._row || s.getLastRow() + 1;
  if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 200);
  s.getRange(row, 1, 1, COLS.length).setNumberFormat('@').setValues([COLS.map(function (c) {
    var v = String(r[c] == null ? '' : r[c]);
    return /^[=+\-@']/.test(v) ? "'" + v : v; // hindi puwedeng maging formula ang input ng customer
  })]);
  cache_ = null;
}
function byId_(id) {
  var r = rows_().filter(function (x) { return x.id === id; })[0];
  if (!r) fail_('Hindi makita ang request.');
  return r;
}
function byToken_(b) {
  var r = rows_().filter(function (x) { return x.id === b.id && x.token && x.token === b.token; })[0];
  if (!r) fail_('Hindi makita ang quotation. Buksan ulit ang link mula sa email.', 'missing');
  return r;
}
function items_(r) {
  return r.items ? r.items.split('\n').map(function (l) { var p = l.split(' | '); return { label: p[0], amount: Number(p[1]) }; }) : [];
}

// ---------- FILES ----------
function saveImage_(dataUrl, name) {
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(dataUrl));
  if (!m) fail_('Picture lang (JPG o PNG) ang puwedeng i-upload.');
  if (m[2].length > 4000000) fail_('Masyadong malaki ang picture.');
  return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER'))
    .createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name)).getUrl();
}

// ---------- EMAIL ----------
function mail_(to, subject, lines, btn, url) {
  var html = lines.map(function (l) {
    return Array.isArray(l)
      ? '<table role="presentation" width="100%" style="border-top:1px solid #cfe3ea"><tr><td style="padding:8px 0;color:#456270">' + esc_(l[0]) + '</td><td align="right" style="padding:8px 0;font-weight:bold">' + esc_(l[1]) + '</td></tr></table>'
      : '<p style="margin:14px 0">' + esc_(l) + '</p>';
  }).join('');
  if (btn) html += '<p style="margin:24px 0"><a href="' + esc_(url) + '" style="background:#0b4a8f;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">' + esc_(btn) + '</a></p>';
  MailApp.sendEmail({
    to: to, subject: subject, name: SETTINGS.BUSINESS, replyTo: admin_(),
    body: lines.map(function (l) { return Array.isArray(l) ? l.join(': ') : l; }).join('\n\n') + (btn ? '\n\n' + btn + ': ' + url : ''),
    htmlBody: '<div style="font:16px/1.5 Arial,sans-serif;color:#0d2c3a;max-width:520px;margin:auto"><div style="background:#ffc21a;padding:14px 18px;font-size:20px;font-weight:bold">' + esc_(SETTINGS.BUSINESS) + '</div><div style="padding:4px 18px 18px;background:#f4fafc">' + html + '</div></div>'
  });
}
function tryMail_() { try { mail_.apply(null, arguments); return true; } catch (e) { console.error(e); return false; } }

// ---------- HELPERS ----------
function admin_() { return SETTINGS.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(); }
function link_(r) { return SETTINGS.SITE_URL + '#quote-' + r.id + '-' + r.token; }
function now_(f) { return Utilities.formatDate(new Date(), TZ, f); }
function addDays_(ymd, n) { return new Date(new Date(ymd + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10); }
function niceDate_(ymd) { return Utilities.formatDate(new Date(ymd + 'T04:00:00Z'), TZ, 'EEE, MMM d, yyyy'); }
function when_(r) { return niceDate_(r.date) + ', ' + r.time; }
function peso_(n) { return '₱' + Number(n).toFixed(2).replace(/\.00$/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function text_(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function esc_(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function fail_(msg, code) { var e = new Error(msg); e.user = true; e.code = code || ''; throw e; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
