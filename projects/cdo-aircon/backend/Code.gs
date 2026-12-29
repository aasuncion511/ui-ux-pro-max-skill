/**
 * Aircon booking backend. Google Sheet = database, Drive = photos,
 * Gmail = emails, Google Calendar = schedule.
 * I-paste ito sa Extensions > Apps Script ng isang Google Sheet. Tingnan ang SETUP.md.
 */

// ---------- PALITAN ANG MGA ITO ----------
var SETTINGS = {
  BUSINESS: 'CDO Aircon Care',
  SITE_URL: 'https://PALITAN-ITO.com/',      // kung saan naka-upload ang site
  ADMIN_EMAIL: '',                           // blangko = email ng may-ari ng Sheet
  PAY_METHODS: [                             // makikita lang ng customer sa quotation page
    { name: 'GCash', number: '09XX XXX XXXX', holder: 'PANGALAN NG ACCOUNT' }
  ],
  PAY_PERCENT: 50,                           // 100 = buong bayad; 50 = 50% muna, balance pagkatapos ng service
  WAIT_MINUTES: 30,                          // gaano katagal maghihintay ang team kung walang tao
  NOSHOW_PERCENT: 30,                        // bawas sa downpayment kapag lumampas doon. Kapag binago, baguhin din ang Questions sa index.html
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
  'date', 'time', 'technician', 'eventId', 'token', 'channel', 'message', 'moves', 'fee'];
var CHANNELS = ['Messenger', 'Viber', 'SMS', 'Email']; // Email lang ang automatic. Ang iba ay ipapadala mo mula sa phone mo: libre.
var ST = { NEW: 'New', QUOTED: 'Quoted', VERIFY: 'For verification', CONFIRMED: 'Confirmed', REBOOK: 'Rebooking', DONE: 'Done', CANCELLED: 'Cancelled' };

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
      fail_('Wrong passcode.', 'auth');
    }
    lock = LockService.getScriptLock();
    lock.waitLock(25000);
    var data = fn(b);
    SpreadsheetApp.flush();
    return out_({ ok: true, data: data });
  } catch (err) {
    if (!err.user) console.error(err);
    return out_({ ok: false, code: err.code || '', error: err.user ? err.message : 'Something went wrong on our side. Please try again after a few minutes.' });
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
      address: text_(b.address, 300), service: text_(b.service, 40), units: text_(b.units, 500), notes: text_(b.notes, 1000), channel: text_(b.channel, 20)
    };
    if (!r.name || !r.address) fail_('Please complete your name and address.');
    if (CHANNELS.indexOf(r.channel) < 0) fail_('Please choose where we will send your quotation.');
    if ((r.email || r.channel === 'Email') && !/^\S+@\S+\.\S+$/.test(r.email)) fail_('Please check your email address.');
    if (!/^(0|63)?9\d{9}$/.test(r.phone.replace(/\D/g, ''))) fail_('Please check your mobile number.');
    var photos = (b.photos || []).slice(0, 3);
    if (!r.units && !photos.length) fail_('Please choose your aircon type or send a picture.');

    var p = PropertiesService.getScriptProperties();
    var n = Number(p.getProperty('SEQ') || 1000) + 1;
    r.id = 'AC' + n;
    r.photos = photos.map(function (d, i) { return saveImage_(d, r.id + '-aircon-' + (i + 1)); }).join('\n');
    p.setProperty('SEQ', String(n));
    r.created = now_('yyyy-MM-dd HH:mm');
    r.status = ST.NEW;
    r.token = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    write_(r);

    if (r.channel === 'Email') tryMail_(r.email, 'We got your request (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Salamat! We got your request for aircon ' + r.service.toLowerCase() + '.',
      ['Aircon', r.units || 'Based on the picture you sent'], ['Address', r.address],
      'We will check the details and email your quotation. Wala pa kay bayran.'
    ]);
    tryMail_(admin_(), 'NEW REQUEST ' + r.id + ': ' + r.name, [
      ['Service', r.service], ['Aircon', r.units || '(see picture)'], ['Notes', r.notes || '-'],
      ['Send quotation by', r.channel], ['Phone', r.phone], ['Email', r.email || '-'], ['Address', r.address], ['Pictures', String(photos.length)]
    ], 'Create quotation', SETTINGS.SITE_URL + '#admin');
    return { id: r.id, email: r.email, channel: r.channel };
  },

  /** Para sa "Check my quotation": request number + mobile number. Kailangan ito ng SMS dahil bina-block ng telcos ang text na may link. */
  'quote.find': function (b) {
    var id = 'AC' + String(b.id).replace(/\D/g, ''), ph = phone_(b.phone);
    var r = rows_().filter(function (x) { return x.id === id && phone_(x.phone) === ph; })[0];
    if (!r) fail_('We cannot find that request. Please check the request number and mobile number.', 'missing');
    return { id: r.id, token: r.token };
  },

  'quote.get': function (b) {
    var r = byToken_(b);
    var v = {
      id: r.id, status: r.status, name: r.name, address: r.address, service: r.service, units: r.units,
      items: items_(r), total: Number(r.total), payNow: Number(r.payNow), note: r.quoteNote, validUntil: r.validUntil,
      date: r.date, time: r.time, moved: !!r.moves, fee: Number(r.fee || 0), wait: SETTINGS.WAIT_MINUTES, noShow: SETTINGS.NOSHOW_PERCENT
    };
    if (r.status === ST.QUOTED) {
      v.expired = r.validUntil < now_('yyyy-MM-dd');
      if (!v.expired) { v.payMethods = SETTINGS.PAY_METHODS; v.schedule = schedule_(); }
    }
    if (r.status === ST.CONFIRMED) v.payMethods = SETTINGS.PAY_METHODS; // para sa balance
    return v;
  },

  'quote.pay': function (b) {
    var r = byToken_(b);
    if (r.status !== ST.QUOTED) fail_('A payment was already sent for this quotation.', 'stale');
    if (r.validUntil < now_('yyyy-MM-dd')) fail_('This quotation has expired. Please send a new request.', 'stale');
    if (!b.proof) fail_('Please upload your proof of payment.');
    var open = schedule_().days.some(function (d) {
      return d.date === b.date && d.times.some(function (t) { return t.time === b.time && t.open; });
    });
    if (!open) fail_('Naay nauna sa that time. Please pick another schedule.', 'slot');
    r.proof = saveImage_(b.proof, r.id + '-payment');
    r.payRef = text_(b.payRef, 60);
    r.paidOn = now_('yyyy-MM-dd HH:mm');
    r.date = b.date; r.time = b.time; r.status = ST.VERIFY; r.message = '';
    write_(r);
    if (r.channel === 'Email') tryMail_(r.email, 'We got your proof of payment (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Salamat! We will check the payment and the team’s availability first. We are holding this time for you:',
      ['Schedule', when_(r)], 'Hulata lang ang confirmation email. Your schedule is final once you receive it.'
    ], 'Check status', link_(r));
    tryMail_(admin_(), 'PAYMENT SENT ' + r.id + ': ' + r.name + ', ' + peso_(r.payNow), [
      ['Amount due', peso_(r.payNow)], ['Reference no.', r.payRef || '-'], ['Preferred schedule', when_(r)],
      'Check your GCash or bank app first. Make sure the money is really there before you confirm.'
    ], 'Check and confirm', SETTINGS.SITE_URL + '#admin');
    return { ok: true };
  },

  // ---------- ADMIN ----------
  'admin.list': function () {
    return {
      percent: SETTINGS.PAY_PERCENT, slots: SETTINGS.SLOTS, wait: SETTINGS.WAIT_MINUTES, noShow: SETTINGS.NOSHOW_PERCENT, next: next_(),
      rows: rows_().slice(-300).reverse().map(function (r) {
        var o = {}; COLS.forEach(function (c) { if (c !== 'token' && c !== 'eventId') o[c] = r[c]; });
        o.items = items_(r); return o;
      })
    };
  },

  'admin.quote': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.NEW && r.status !== ST.QUOTED) fail_('This quotation can no longer be changed.');
    var items = (b.items || []).map(function (i) {
      return { label: text_(i.label, 120).replace(/[|\n]/g, ' '), amount: Math.round(Number(i.amount) * 100) / 100 };
    }).filter(function (i) { return i.label && isFinite(i.amount); });
    var total = items.reduce(function (s, i) { return s + i.amount; }, 0);
    if (!items.length || total <= 0) fail_('Add at least one item with a price.');
    r.items = items.map(function (i) { return i.label + ' | ' + i.amount; }).join('\n');
    r.total = String(total);
    r.payNow = String(Math.ceil(total * SETTINGS.PAY_PERCENT / 100));
    r.quoteNote = text_(b.note, 600);
    r.quotedOn = now_('yyyy-MM-dd');
    r.validUntil = addDays_(r.quotedOn, SETTINGS.QUOTE_VALID_DAYS);
    r.status = ST.QUOTED;
    var lines = ['Hi ' + r.name + ',', 'Here is your quotation for aircon ' + r.service.toLowerCase() + ':'];
    items.forEach(function (i) { lines.push([i.label, peso_(i.amount)]); });
    lines.push(['TOTAL', peso_(total)]);
    var bal = balance_(r);
    if (bal > 0) lines.push(['Downpayment to book (' + SETTINGS.PAY_PERCENT + '%)', peso_(r.payNow)], ['Balance after the service', peso_(bal)]);
    if (r.quoteNote) lines.push(r.quoteNote);
    lines.push('If you cancel, no refund, rebooking lang.');
    lines.push(waitRule_());
    lines.push('Kung okay ka sa price, open the link below to pay, upload your proof of payment, and pick your schedule.',
      'This quotation is valid until ' + niceDate_(r.validUntil) + '.');
    if (r.channel === 'Email') mail_(r.email, 'Your quotation: ' + peso_(total) + ' (' + r.id + ')', lines, 'Pay and pick a schedule', link_(r));
    else r.message = message_(r, lines, 'Pay and pick a schedule', 'Hi ' + r.name.split(' ')[0].slice(0, 12) + '! Quotation ' + r.id + ': ' + peso_(total) + (bal > 0 ? ' (' + peso_(r.payNow) + ' down)' : '') +
      '. If okay ka, open our website, tap Check my quotation, enter ' + r.id + ' and your mobile no.');
    write_(r); // naka-save lang kapag naipadala talaga ang email
    return { ok: true };
  },

  'admin.confirm': function (b) {
    var r = byId_(b.id), again = r.status === ST.CONFIRMED || r.status === ST.REBOOK; // again = inilipat o ni-rebook
    if (r.status !== ST.VERIFY && !again) fail_('This is not waiting for payment checking.');
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date) || SETTINGS.SLOTS.indexOf(b.time) < 0) fail_('Please check the date and time.');
    if (taken_(b.date, b.time, r.id) >= SETTINGS.TEAMS) fail_('There is already a booking at that time.');
    var moved = b.date !== r.date || b.time !== r.time;
    var tech = text_(b.technician, 80);
    if (!tech) fail_('Add the technician’s name. The website promises it to the customer.');
    if (again && !moved && tech === r.technician) fail_('Nothing changed yet. Pick a new date, time or technician.');
    if (again && moved) r.moves = String(Number(r.moves || 0) + 1);
    r.date = b.date; r.time = b.time; r.technician = tech;
    var old = r.eventId;
    var start = Utilities.parseDate(r.date + ' ' + r.time, TZ, 'yyyy-MM-dd h:mm a');
    r.eventId = CalendarApp.getDefaultCalendar().createEvent(r.id + ' ' + r.service + ': ' + r.name, start,
      new Date(start.getTime() + SETTINGS.SLOT_MINUTES * 60000), {
        location: r.address,
        description: [r.units, r.notes, 'Phone: ' + r.phone, 'Team: ' + r.technician, 'Balance (GCash to the office, not cash to the team): ' + peso_(balance_(r))].filter(String).join('\n')
      }).getId();
    if (old) { var ev = CalendarApp.getDefaultCalendar().getEventById(old); if (ev) ev.deleteEvent(); }
    r.status = ST.CONFIRMED;
    write_(r);
    var balance = balance_(r);
    var lines = ['Hi ' + r.name + ',', again ? 'Your booking is updated. Please check the new details.' : 'Confirmed na! We received your ' + (balance > 0 ? 'downpayment' : 'payment') + ' and your schedule is set.'];
    if (moved && !again) lines.push('We changed the time based on the team’s availability. Please reply right away kung dili ka available.');
    lines.push(['Schedule', when_(r)], ['Address', r.address]);
    lines.push(['Technician', r.technician]);
    if (balance > 0) {
      lines.push(['Balance after the service', peso_(balance)]);
      lines.push('Please pay the balance by ' + SETTINGS.PAY_METHODS.map(function (m) { return m.name + ' ' + m.number + ' (' + m.holder + ')'; }).join(' or ') + ', not cash to the team.');
    }
    if (!r.moves) lines.push('Need to move the schedule? You can move it once, basta tell us before the day of service. If you cancel, no refund, rebooking lang.');
    lines.push(waitRule_());
    lines.push('Before the team arrives: palihug move things away from under the aircon, and make sure there is water and an outlet nearby.');
    return { warning: tell_(r, (again ? 'New schedule: ' : 'Confirmed: ') + when_(r) + ' (' + r.id + ')', lines, '', (again ? 'New schedule, ' : 'Confirmed na, ') + r.id + '. ' + when_(r) + '. Technician: ' + r.technician.slice(0, 25) + (balance > 0 ? '. Balance after service: ' + peso_(balance) + ' by GCash' + '. Salamat!' : '. Palihug clear the area under the aircon. Salamat!')) ? '' : 'Confirmed, but the email was not sent. Please call the customer.' };
  },

  'admin.reject': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.VERIFY) fail_('This is not waiting for payment checking.');
    var reason = text_(b.reason, 400) || 'We cannot find your payment in our account yet.';
    r.status = ST.QUOTED; r.date = ''; r.time = '';
    var min = addDays_(now_('yyyy-MM-dd'), 2);
    if (r.validUntil < min) r.validUntil = min; // bigyan ng oras para maitama
    write_(r);
    return { warning: tell_(r, 'Please check your payment (' + r.id + ')', [
      'Hi ' + r.name + ',', reason, 'Please upload the correct proof of payment and pick a schedule again. Kung nakabayad na jud ka, please reply to this message.'
    ], 'Upload again', 'We cannot find your payment for ' + r.id + ' yet. Please open our website, tap Check my quotation, and upload it again. Salamat!') ? '' : 'The email was not sent. Please call the customer.' };
  },

  'admin.sent': function (b) { var r = byId_(b.id); r.message = ''; write_(r); return { ok: true }; },

  'admin.done': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.CONFIRMED) fail_('Only confirmed bookings can be marked as done.');
    r.status = ST.DONE; write_(r); return { ok: true };
  },

  /** Nag-cancel ang customer (walang bawas) o walang tao pagkatapos ng WAIT_MINUTES (noShow: may bawas): walang refund, nakatabi ang bayad para sa rebooking, bakante ulit ang oras. */
  'admin.hold': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.CONFIRMED) fail_('Only confirmed bookings can be kept for rebooking.');
    var cut = 0;
    if (b.noShow) {
      if (Utilities.parseDate(r.date + ' ' + r.time, TZ, 'yyyy-MM-dd h:mm a').getTime() + SETTINGS.WAIT_MINUTES * 60000 > new Date().getTime())
        fail_('The ' + SETTINGS.WAIT_MINUTES + ' minutes of waiting are not over yet.');
      cut = Math.min(Math.round(Number(r.payNow) * SETTINGS.NOSHOW_PERCENT / 100), Number(r.payNow) - Number(r.fee || 0));
      r.fee = String(Number(r.fee || 0) + cut);
    }
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    r.status = ST.REBOOK; r.eventId = ''; r.date = ''; r.time = ''; write_(r);
    var left = peso_(Number(r.payNow) - Number(r.fee || 0));
    if (b.noShow) return { warning: tell_(r, 'For rebooking (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Our team waited ' + SETTINGS.WAIT_MINUTES + ' minutes, pero walay tawo sa balay.',
      ['Deducted from your downpayment (' + SETTINGS.NOSHOW_PERCENT + '%)', peso_(cut)], ['Left for your rebooking', left], ['New balance after the service', peso_(balance_(r))],
      'We will rebook you on the next available date and time. Please message us para ma-confirm.'
    ], '', 'We waited ' + SETTINGS.WAIT_MINUTES + ' mins, ' + r.id + ', no one home. ' + peso_(cut) + ' deducted, ' + left + ' left for rebooking. Text us for the next open date.') ? '' : 'Saved, but the email was not sent. Please call the customer.' };
    return { warning: tell_(r, 'For rebooking (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Your schedule is cancelled. Your payment of ' + left + ' is not refundable, but you can use it to rebook.',
      'Please message us your new date and time.'
    ], '', 'Schedule cancelled, ' + r.id + '. No refund, but you can use your ' + left + ' to rebook. Text us your new date. Salamat!') ? '' : 'Saved, but the email was not sent. Please call the customer.' };
  },

  'admin.cancel': function (b) {
    var r = byId_(b.id);
    if (r.status === ST.DONE || r.status === ST.CANCELLED) fail_('This request is already closed.');
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    r.status = ST.CANCELLED; r.eventId = ''; r.message = ''; write_(r); return { ok: true };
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
  if (!r) fail_('Request not found.');
  return r;
}
function byToken_(b) {
  var r = rows_().filter(function (x) { return x.id === b.id && x.token && x.token === b.token; })[0];
  if (!r) fail_('We cannot find this quotation. Please open the link from your email again.', 'missing');
  return r;
}
function items_(r) {
  return r.items ? r.items.split('\n').map(function (l) { var p = l.split(' | '); return { label: p[0], amount: Number(p[1]) }; }) : [];
}

// ---------- FILES ----------
function saveImage_(dataUrl, name) {
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(dataUrl));
  if (!m) fail_('Please upload a picture only (JPG or PNG).');
  if (m[2].length > 4000000) fail_('The picture is too big.');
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
/** Email = automatic. Messenger, Viber, SMS = ise-save ang message para maipadala mo mula sa Admin. */
function tell_(r, subject, lines, btn, sms) {
  if (r.channel === 'Email') return tryMail_(r.email, subject, lines, btn, link_(r));
  r.message = message_(r, lines, btn, sms); write_(r); return true;
}
function message_(r, lines, btn, sms) {
  if (r.channel === 'SMS') { // walang link at walang special characters: 1 text lang ang bayad, at hindi maba-block
    return (SETTINGS.BUSINESS + ': ' + sms).replace(/₱/g, 'P').normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  }
  return SETTINGS.BUSINESS + '\n\n' + lines.map(function (l) { return Array.isArray(l) ? l.join(': ') : l; }).join('\n') + (btn ? '\n\n' + btn + ':\n' + link_(r) : '');
}
function balance_(r) { return Math.round((Number(r.total) - Number(r.payNow) + Number(r.fee || 0)) * 100) / 100; }
function waitRule_() { return 'Please be home at your schedule. The team waits up to ' + SETTINGS.WAIT_MINUTES + ' minutes. After that, ' + SETTINGS.NOSHOW_PERCENT + '% of your downpayment is deducted and we rebook you on the next available date and time.'; }
/** Unang bakanteng oras, para sa rebooking. */
function next_() {
  var days = schedule_().days;
  for (var i = 0; i < days.length; i++) for (var j = 0; j < days[i].times.length; j++) if (days[i].times[j].open) return { date: days[i].date, time: days[i].times[j].time };
  return { date: '', time: '' };
}
function phone_(v) { return String(v || '').replace(/\D/g, '').slice(-10); }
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
