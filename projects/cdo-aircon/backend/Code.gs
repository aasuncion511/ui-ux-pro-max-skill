/**
 * Aircon booking backend. Google Sheet = database, Drive = photos,
 * Gmail = emails, Google Calendar = schedule.
 * I-paste ito sa Extensions > Apps Script ng isang Google Sheet. Tingnan ang SETUP.md.
 */

// ---------- PALITAN ANG MGA ITO ----------
var SETTINGS = {
  BUSINESS: 'CDO Aircon Care',
  BY: 'Fresh Start Cleaning Services',       // "by ..." sa emails at messages (hindi sa SMS, para 1 text lang). Blangko = hindi lalabas
  SITE_URL: 'https://PALITAN-ITO.com/',      // kung saan naka-upload ang site
  ADMIN_EMAIL: '',                           // blangko = email ng may-ari ng Sheet
  PAY_METHODS: [                             // makikita lang ng customer sa quotation page
    { name: 'GCash', number: '09XX XXX XXXX', holder: 'PANGALAN NG ACCOUNT' },
    { name: 'Maya', number: '', holder: '' } // blangkong number = hindi lalabas
  ],
  REVIEW_LINKS: { Facebook: 'https://www.facebook.com/freshstartcleaningservicescdo/reviews', Google: '' }, // link ng Reviews ng Page at ng Google Business Profile. Blangko = hindi lalabas
  // Iyong margin sa BAWAT aircon (hindi bawat customer), sa piso, kahit anong HP. Ang natitira ay sa service provider. Sa Admin lang lumalabas. Lahat 0 = hindi ginagamit
  MARGIN: { split: 0, window: 0, floor: 0, cassette: 0 },
  REMIND_HOUR: 17,                           // oras ng paalala, isang araw bago ang service
  CLEAN_EVERY_MONTHS: 4,                     // ilang buwan bago due ang susunod na cleaning. 0 = walang paalala
  CLEAN_NOTICE_DAYS: 3,                      // ilang araw bago due ka i-email
  WAIT_MINUTES: 30,                          // gaano katagal maghihintay ang team kung walang tao
  QUOTE_VALID_DAYS: 7,
  SLOTS: ['8:00 AM', '10:30 AM', '1:00 PM', '3:30 PM'],
  SLOT_MINUTES: 120,
  TEAMS: 1,                                  // ilang team ang sabay na makakapagtrabaho
  CLOSED_WEEKDAYS: [0],                      // 0 = Linggo, 1 = Lunes ... 6 = Sabado
  WINDOW_DAYS: 2,                            // 2 araw mula sa araw ng pagpili
  MIN_LEAD_HOURS: 12                         // para hindi mabook ang 8 AM kung 11 PM na pumili
};
// -----------------------------------------

var TZ = 'Asia/Manila';
var COLS = ['id', 'created', 'status', 'name', 'phone', 'email', 'address', 'service', 'units', 'notes',
  'photos', 'items', 'total', 'quoteNote', 'quotedOn', 'validUntil', 'date', 'time', 'technician',
  'payRef', 'proof', 'paidOn', 'eventId', 'token', 'channel', 'message', 'moves', 'noShows', 'reminded', 'doneOn', 'techPhone', 'jobOrder'];
var TICK = COLS.length + 1; // checkbox na JOB DONE, sa kanan ng lahat ng columns
var CHANNELS = ['Messenger', 'Viber', 'SMS', 'Email']; // Email lang ang automatic. Ang iba ay ipapadala mo mula sa phone mo: libre.
var ST = { NEW: 'New', QUOTED: 'Quoted', BOOKED: 'To confirm', CONFIRMED: 'Confirmed', REBOOK: 'Rebooking', DONE: 'Done', CANCELLED: 'Cancelled' };

/** Patakbuhin nang ISANG beses. Gagawa ng tabs, folder at admin passcode. */
function setup() {
  var ss = SpreadsheetApp.getActive();
  sheet_('Requests', COLS).getRange(1, TICK).setValue('JOB DONE (tick)');
  sheet_('Blocked dates', ['date (YYYY-MM-DD)', 'reason']);
  var p = PropertiesService.getScriptProperties();
  p.setProperty('SHEET_ID', ss.getId());
  if (!p.getProperty('ADMIN_KEY')) p.setProperty('ADMIN_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  if (!p.getProperty('FOLDER')) p.setProperty('FOLDER', DriveApp.createFolder(SETTINGS.BUSINESS + ' - photos').getId());
  CalendarApp.getDefaultCalendar();
  MailApp.getRemainingDailyQuota();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('remindTomorrow').timeBased().everyDays(1).atHour(SETTINGS.REMIND_HOUR).inTimezone(TZ).create();
  ScriptApp.newTrigger('jobDoneTick').forSpreadsheet(ss).onEdit().create();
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
      ['Send quotation by', r.channel], ['Phone', r.phone], ['Email', r.email || '-'], ['Address', r.address], ['Pictures', photos.length ? photos.length + ' (attached)' : 'None']
    ], 'Create quotation', SETTINGS.SITE_URL + '#admin', photos.map(function (d, i) { return image_(d, r.id + '-aircon-' + (i + 1)); }));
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
      items: items_(r), total: Number(r.total), note: r.quoteNote, validUntil: r.validUntil,
      date: r.date, time: r.time, technician: r.technician, moved: !!r.moves, wait: SETTINGS.WAIT_MINUTES, pay: payNames_(), paid: !!r.proof
    };
    if (r.status === ST.QUOTED) {
      v.expired = r.validUntil < now_('yyyy-MM-dd');
      if (!v.expired) v.schedule = schedule_();
    }
    if (r.status === ST.CONFIRMED) v.payMethods = pay_();
    if (r.status === ST.DONE) v.reviews = reviews_();
    return v;
  },

  /** Walang bayad sa pag-book. Hawak ang oras habang tinitingnan ng admin ang team. */
  /** Button na "Send email to client" sa email ng admin: isang beses lang ipinapadala sa customer. */
  'remind.send': function (b) {
    var r = byToken_(b);
    if (/^sent /.test(r.reminded)) return { name: r.name, already: true };
    if (r.status !== ST.DONE || !r.email || !/^due /.test(r.reminded)) fail_('There is no cleaning reminder to send for this customer.');
    if (!tryMail_(r.email, 'Time for your next cleaning?', cleaningLines_(r).concat(STOP_LINE), 'Book my next cleaning', SETTINGS.SITE_URL + '#request')) fail_('The email was not sent. Please try again later.');
    r.reminded = 'sent ' + now_('yyyy-MM-dd'); write_(r);
    return { name: r.name };
  },

  'quote.book': function (b) {
    var r = byToken_(b);
    if (r.status !== ST.QUOTED) fail_('A schedule was already picked for this quotation.', 'stale');
    if (r.validUntil < now_('yyyy-MM-dd')) fail_('This quotation has expired. Please send a new request.', 'stale');
    var open = schedule_().days.some(function (d) {
      return d.date === b.date && d.times.some(function (t) { return t.time === b.time && t.open; });
    });
    if (!open) fail_('Naay nauna sa that time. Please pick another schedule.', 'slot');
    r.date = b.date; r.time = b.time; r.status = ST.BOOKED; r.message = '';
    write_(r);
    if (r.channel === 'Email') tryMail_(r.email, 'We got your schedule (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Salamat! We will check the team’s availability first. We are holding this time for you:',
      ['Schedule', when_(r)], 'Wala pa kay bayran. Hulata lang ang confirmation email. Your schedule is final once you receive it.'
    ], 'Check status', link_(r));
    tryMail_(admin_(), 'SCHEDULE PICKED ' + r.id + ': ' + r.name + ', ' + when_(r), [
      ['Schedule', when_(r)], ['Service', r.service], ['Aircon', r.units || '(see picture)'], ['Address', r.address], ['Phone', r.phone], ['Total', peso_(r.total)],
      'Ask the technician, then confirm.'
    ], 'Confirm the booking', SETTINGS.SITE_URL + '#admin');
    return { ok: true };
  },

  /** Pagkatapos ng service: screenshot ng GCash o Maya. Hindi nito minamarkahang tapos ang job; ang admin ang titingin sa app. */
  'quote.pay': function (b) {
    var r = byToken_(b);
    if (r.status !== ST.CONFIRMED) fail_('This booking is not waiting for a payment.', 'stale');
    if (r.proof) fail_('We already have your proof of payment.', 'stale');
    if (!b.proof) fail_('Please upload your proof of payment.');
    r.proof = saveImage_(b.proof, r.id + '-payment');
    r.payRef = text_(b.payRef, 60);
    r.paidOn = now_('yyyy-MM-dd HH:mm');
    write_(r);
    tryMail_(admin_(), 'PAYMENT SENT ' + r.id + ': ' + r.name + ', ' + peso_(r.total), [
      ['Amount due', peso_(r.total)], ['Reference no.', r.payRef || '-'],
      'Open your GCash or Maya app first. If the money is really there, tell the team they can go, then tick JOB DONE.'
    ], 'Open Admin', SETTINGS.SITE_URL + '#admin', [image_(b.proof, r.id + '-payment')]);
    return { ok: true };
  },

  // ---------- ADMIN ----------
  'admin.list': function () {
    return {
      slots: SETTINGS.SLOTS, wait: SETTINGS.WAIT_MINUTES, next: next_(), reviews: reviews_().length, pay: payNames_(), margins: SETTINGS.MARGIN,
      blocked: blocked_().filter(function (x) { return x.date >= now_('yyyy-MM-dd'); }).sort(function (x, y) { return x.date < y.date ? -1 : 1; }),
      rows: rows_().slice(-300).reverse().map(function (r) {
        var o = {}; COLS.forEach(function (c) { if (c !== 'token' && c !== 'eventId') o[c] = r[c]; });
        o.items = items_(r); o.counts = counts_(r.units); return o;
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
    if (b.counts) r.units = units_(r.units, b.counts);
    r.items = items.map(function (i) { return i.label + ' | ' + i.amount; }).join('\n');
    r.total = String(total);
    r.quoteNote = text_(b.note, 600);
    r.quotedOn = now_('yyyy-MM-dd');
    r.validUntil = addDays_(r.quotedOn, SETTINGS.QUOTE_VALID_DAYS);
    r.status = ST.QUOTED;
    var lines = ['Hi ' + r.name + ',', 'Here is your quotation for aircon ' + r.service.toLowerCase() + ':'];
    items.forEach(function (i) { lines.push([i.label, peso_(i.amount)]); });
    lines.push(['TOTAL', peso_(total)]);
    if (r.quoteNote) lines.push(r.quoteNote);
    lines.push('No downpayment. ' + payRule_(), waitRule_());
    lines.push('Kung okay ka sa price, open the link below and pick your schedule.',
      'This quotation is valid until ' + niceDate_(r.validUntil) + '.');
    if (r.channel === 'Email') mail_(r.email, 'Your quotation: ' + peso_(total) + ' (' + r.id + ')', lines, 'Pick a schedule', link_(r));
    else r.message = message_(r, lines, 'Pick a schedule', 'Hi ' + r.name.split(' ')[0].slice(0, 12) + '! Quotation ' + r.id + ': ' + peso_(total) +
      '. No downpayment. If okay ka, open our website, tap Check my quotation, enter ' + r.id + ' and your mobile no.');
    write_(r); // naka-save lang kapag naipadala talaga ang email
    return { ok: true };
  },

  'admin.confirm': function (b) {
    var r = byId_(b.id), again = r.status === ST.CONFIRMED || r.status === ST.REBOOK; // again = inilipat o ni-rebook
    var agreed = r.status === ST.QUOTED; // um-oo sa tawag o chat: ang admin na ang pumili ng schedule
    if (r.status !== ST.BOOKED && !again && !agreed) fail_('Send the price first.');
    if (!r.address) fail_('Add the address first. Open Edit client details.');
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date) || SETTINGS.SLOTS.indexOf(b.time) < 0) fail_('Please check the date and time.');
    if (taken_(b.date, b.time, r.id) >= SETTINGS.TEAMS) fail_('There is already a booking at that time.');
    var moved = b.date !== r.date || b.time !== r.time;
    if (moved && b.date < now_('yyyy-MM-dd')) fail_('That date is already over.');
    var tech = text_(b.technician, 80);
    if (!tech) fail_('Add the technician’s name. The website promises it to the customer.');
    var tel = text_(b.techPhone, 30);
    if (tel && !/^(0|63)?9\d{9}$/.test(tel.replace(/\D/g, ''))) fail_('Please check the technician’s mobile number.');
    if (again && !moved && tech === r.technician && tel !== r.techPhone) { r.techPhone = tel; r.jobOrder = ''; write_(r); return { quiet: true }; } // number lang ang binago: walang message sa customer
    if (again && !moved && tech === r.technician) fail_('Nothing changed yet. Pick a new date, time or technician.');
    if (r.status === ST.CONFIRMED && moved) r.moves = String(Number(r.moves || 0) + 1);
    if (moved) r.reminded = '';
    r.techPhone = tel; r.jobOrder = '';
    r.date = b.date; r.time = b.time; r.technician = tech;
    event_(r);
    r.status = ST.CONFIRMED;
    write_(r);
    var lines = ['Hi ' + r.name + ',', again ? 'Your booking is updated. Please check the new details.' : 'Confirmed na imong schedule!'];
    if (moved && !again && !agreed) lines.push('We changed the time based on the team’s availability. Please reply right away kung dili ka available.');
    lines.push(['Schedule', when_(r)], ['Address', r.address], ['Technician', r.technician], ['To pay after the service', peso_(r.total)]);
    lines.push(payRule_());
    pay_().forEach(function (m) { lines.push([m.name, m.number + ' (' + m.holder + ')']); });
    if (!r.moves) lines.push('Need to move or cancel? Just tell us before the day of service. You can move it once.');
    lines.push(waitRule_());
    lines.push('Before the team arrives: palihug move things away from under the aircon, and make sure there is water and an outlet nearby.');
    return { warning: tell_(r, (again ? 'New schedule: ' : 'Confirmed: ') + when_(r) + ' (' + r.id + ')', lines, 'Open my booking', (again ? 'New schedule, ' : 'Confirmed na, ') + r.id + '. ' + when_(r) + '. Technician: ' + r.technician.slice(0, 20) + '. Pay ' + peso_(r.total) + ' after the job, ' + payNames_() + ' only.') ? '' : 'Confirmed, but the email was not sent. Please call the customer.' };
  },

  /** Naipadala na ang Job Order sa technician. Nabubura kapag nagbago ang schedule o technician. */
  'admin.joborder': function (b) { var r = byId_(b.id); if (r.status !== ST.CONFIRMED) fail_('Only confirmed bookings have a Job Order.'); r.jobOrder = now_('yyyy-MM-dd HH:mm'); write_(r); return { at: r.jobOrder }; },

  'admin.sent': function (b) {
    var r = byId_(b.id); r.message = '';
    if (r.status === ST.DONE && /^due /.test(r.reminded)) r.reminded = 'sent ' + now_('yyyy-MM-dd');
    write_(r); return { ok: true };
  },

  /** Isang tick = tapos ang job, bayad na, at may hiling na review. Parehong link para sa lahat ng customer, masaya man o hindi. */
  'admin.done': function (b) {
    var r = byId_(b.id), links = reviews_();
    if (r.status !== ST.CONFIRMED) fail_('Only confirmed bookings can be marked as done.');
    if (b.payRef) { r.payRef = text_(b.payRef, 60); r.paidOn = r.paidOn || now_('yyyy-MM-dd HH:mm'); }
    r.status = ST.DONE; r.doneOn = now_('yyyy-MM-dd HH:mm'); r.message = ''; write_(r);
    req_().getRange(r._row, TICK).setValue(true);
    var lines = ['Hi ' + r.name + ',', 'Salamat kaayo! We received your payment of ' + peso_(r.total) + ' and your aircon ' + r.service.toLowerCase() + ' is done.'];
    if (links.length) {
      lines.push('Kumusta ang service? Your honest review, good or bad, helps other homeowners in CDO:');
      links.forEach(function (l) { lines.push([l.name, l.url]); });
    }
    lines.push('Naay problema sa aircon? Just reply to this message.');
    return { warning: tell_(r, 'Salamat! Your aircon ' + r.service.toLowerCase() + ' is done (' + r.id + ')', lines, '', 'Salamat! ' + r.id + ' is done and paid.' +
      (links.length ? ' Your honest review helps us. On our website, tap Check my quotation, enter ' + r.id + '.' : ' Naay problema? Text us.')) ? '' : 'Done, but the email was not sent.' };
  },

  /** Walang tao pagkatapos ng WAIT_MINUTES: bakante ulit ang oras, ire-rebook. */
  'admin.noshow': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.CONFIRMED) fail_('Only confirmed bookings can be moved to rebooking.');
    if (Utilities.parseDate(r.date + ' ' + r.time, TZ, 'yyyy-MM-dd h:mm a').getTime() + SETTINGS.WAIT_MINUTES * 60000 > new Date().getTime())
      fail_('The ' + SETTINGS.WAIT_MINUTES + ' minutes of waiting are not over yet.');
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    r.noShows = String(Number(r.noShows || 0) + 1);
    r.status = ST.REBOOK; r.eventId = ''; r.date = ''; r.time = ''; r.reminded = ''; write_(r);
    return { warning: tell_(r, 'For rebooking (' + r.id + ')', [
      'Hi ' + r.name + ',', 'Our team waited ' + SETTINGS.WAIT_MINUTES + ' minutes, pero walay tawo sa balay.',
      'We can rebook you on the next available date and time. Please message us para ma-confirm.'
    ], '', 'We waited ' + SETTINGS.WAIT_MINUTES + ' mins for ' + r.id + ', pero walay tawo sa balay. Text us so we can rebook you on the next open date.') ? '' : 'Saved, but the email was not sent. Please call the customer.' };
  },

  'admin.cancel': function (b) {
    var r = byId_(b.id);
    if (r.status === ST.DONE || r.status === ST.CANCELLED) fail_('This request is already closed.');
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    var had = r.date ? when_(r) : '';
    r.status = ST.CANCELLED; r.eventId = ''; r.message = ''; write_(r);
    if (!b.tell) return { told: false };
    var what = had ? 'booking' : 'request', lines = ['Hi ' + r.name + ',', 'Your aircon ' + r.service.toLowerCase() + ' ' + what + ' is cancelled.', ['Request number', r.id]];
    if (had) lines.push(['Schedule', had]);
    lines.push(r.proof ? 'We received your payment screenshot. Please reply so we can check it with you.' : 'Wala kay bayran.',
      'Dili nimo gipa-cancel? Just reply to this message.', 'Gusto ka mag-book ug balik? Send a new request anytime: ' + SETTINGS.SITE_URL + '#request');
    var ok = tell_(r, 'Cancelled: your aircon ' + r.service.toLowerCase() + ' ' + what + ' (' + r.id + ')', lines, '', 'Your ' + what + ' ' + r.id + (had ? ' on ' + had : '') + ' is cancelled.' + (r.proof ? ' Text us about your payment.' : ' Wala kay bayran.') + ' Questions? Text us.');
    return { told: ok, warning: ok ? '' : 'Cancelled, but the email was not sent. Please tell the customer.' };
  },

  // ---------- ADMIN: lahat ng dati ay sa Sheet o email lang nagagawa ----------
  /** Nag-inquire sa tawag, chat o personal. Walang email na aalis; ang quotation ang unang mapupunta sa customer. */
  'admin.add': function (b) {
    var r = client_(b, { created: now_('yyyy-MM-dd HH:mm'), status: ST.NEW, token: Utilities.getUuid().replace(/-/g, '').slice(0, 16) });
    var p = PropertiesService.getScriptProperties(), n = Number(p.getProperty('SEQ') || 1000) + 1;
    p.setProperty('SEQ', String(n)); r.id = 'AC' + n; write_(r);
    return { id: r.id };
  },
  'admin.edit': function (b) {
    var r = byId_(b.id), channel = r.channel, warn = '';
    client_(b, r);
    if (r.message && r.channel !== channel) { // para sa dating app ang nakahandang message
      if (r.status !== ST.QUOTED) fail_('Send the waiting message first, then change where we send messages.');
      r.message = ''; warn = 'Saved. Please send the quotation again, because you changed where we send it.';
    }
    if (r.status === ST.CONFIRMED) { event_(r); r.jobOrder = ''; warn = warn || 'Saved. Google Calendar is updated. Please send the Job Order again.'; }
    write_(r); return { warning: warn };
  },
  'admin.reopen': function (b) {
    var r = byId_(b.id);
    if (r.status === ST.CANCELLED) {
      r.message = ''; r.status = r.total ? ST.QUOTED : ST.NEW; r.date = ''; r.time = '';
      if (r.total) r.validUntil = addDays_(now_('yyyy-MM-dd'), SETTINGS.QUOTE_VALID_DAYS);
    } else if (r.status === ST.DONE) {
      if (r.date >= now_('yyyy-MM-dd') && taken_(r.date, r.time, r.id) >= SETTINGS.TEAMS) fail_('Another booking already has that time.');
      r.status = ST.CONFIRMED; r.doneOn = ''; r.message = ''; r.reminded = '';
      req_().getRange(r._row, TICK).setValue(false);
    } else fail_('This request is still open.');
    write_(r); return { ok: true };
  },
  'admin.delete': function (b) {
    var r = byId_(b.id);
    if (r.status !== ST.DONE && r.status !== ST.CANCELLED) fail_('Cancel this request first.');
    if (r.eventId) { var ev = CalendarApp.getDefaultCalendar().getEventById(r.eventId); if (ev) ev.deleteEvent(); }
    req_().deleteRow(r._row); cache_ = null; return { ok: true };
  },
  'admin.block': function (b) {
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date) || b.date < now_('yyyy-MM-dd')) fail_('Pick a date from today onwards.');
    if (blocked_().some(function (x) { return x.date === b.date; })) fail_('That date is already closed.');
    var s = blockedSheet_(), why = text_(b.reason, 80).replace(/^[=+\-@']+/, '');
    s.getRange(s.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([[b.date, why]]);
    var n = rows_().filter(function (r) { return r.date === b.date && (r.status === ST.BOOKED || r.status === ST.CONFIRMED); }).length;
    return { warning: n ? 'Closed for new bookings. You still have ' + n + ' booking(s) that day. Please move them.' : '' };
  },
  'admin.unblock': function (b) {
    blocked_().filter(function (x) { return x.date === b.date; }).reverse().forEach(function (x) { blockedSheet_().deleteRow(x.row); });
    return { ok: true };
  },
  /** Cleaning reminder mula sa dashboard, kahit wala pa ang CLEANING DUE email. */
  'admin.remind': function (b) {
    var r = byId_(b.id), p = phone_(r.phone);
    var all = rows_().filter(function (x) { return phone_(x.phone) === p; }), last = all.filter(function (x) { return x.status !== ST.CANCELLED; }).pop();
    if (all.some(function (x) { return /^stop/i.test(x.reminded); })) fail_('This client asked to stop the reminders.');
    if (!last || last.id !== r.id || r.status !== ST.DONE || !r.doneOn) fail_('This client has a newer request.');
    if (/^sent /.test(r.reminded)) fail_('The reminder was already sent.');
    if (r.email) {
      if (!tryMail_(r.email, 'Time for your next cleaning?', cleaningLines_(r).concat(STOP_LINE), 'Book my next cleaning', SETTINGS.SITE_URL + '#request')) fail_('The email was not sent. Please try again later.');
      r.reminded = 'sent ' + now_('yyyy-MM-dd');
    } else { r.message = cleaningMessage_(r); r.reminded = 'due ' + nextCleaning_(r); }
    write_(r); return { manual: !r.email };
  },
  'admin.stop': function (b) {
    var p = phone_(b.phone), list = rows_().filter(function (x) { return phone_(x.phone) === p && x.status === ST.DONE; });
    if (!list.length) fail_('This client has no finished job yet.');
    if (b.on) { var r = list.pop(); r.reminded = 'STOP'; if (r.message) r.message = ''; write_(r); }
    else list.forEach(function (x) { if (/^stop/i.test(x.reminded)) { x.reminded = ''; write_(x); } });
    return { ok: true };
  },
  /** Litrato ng aircon o patunay ng bayad, para hindi na kailangang buksan ang Drive. */
  'admin.picture': function (b) {
    var r = byId_(b.id), url = b.proof ? r.proof : r.photos.split('\n')[Number(b.n) || 0], m = /\/d\/([\w-]+)/.exec(url || '');
    if (!m) fail_('We cannot find that picture.');
    var f = DriveApp.getFileById(m[1]).getBlob();
    return { src: 'data:' + f.getContentType() + ';base64,' + Utilities.base64Encode(f.getBytes()) };
  }
};
/** Mga detalye ng client mula sa Admin. Puwedeng blangko ang address habang nagtatanong pa lang. */
function client_(b, r) {
  var c = { name: text_(b.name, 80), phone: text_(b.phone, 30), email: text_(b.email, 120).toLowerCase(), address: text_(b.address, 300),
    service: text_(b.service, 40), units: text_(b.units, 500), notes: text_(b.notes, 1000), channel: text_(b.channel, 20) };
  if (!c.name) fail_('Add the client’s name.');
  if (!/^(0|63)?9\d{9}$/.test(c.phone.replace(/\D/g, ''))) fail_('Please check the mobile number.');
  if (CHANNELS.indexOf(c.channel) < 0) fail_('Choose where we will send the messages.');
  if ((c.email || c.channel === 'Email') && !/^\S+@\S+\.\S+$/.test(c.email)) fail_('Please check the email address.');
  if (!c.service) fail_('Choose the service.');
  if (!c.address && r.status !== ST.NEW && r.status !== ST.QUOTED) fail_('The address cannot be blank.');
  Object.keys(c).forEach(function (k) { r[k] = c[k]; });
  return r;
}
/** Bagong event sa Google Calendar, kapalit ng luma. */
function event_(r) {
  var old = r.eventId, start = Utilities.parseDate(r.date + ' ' + r.time, TZ, 'yyyy-MM-dd h:mm a');
  r.eventId = CalendarApp.getDefaultCalendar().createEvent(r.id + ' ' + r.service + ': ' + r.name, start,
    new Date(start.getTime() + SETTINGS.SLOT_MINUTES * 60000), {
      location: r.address,
      description: [r.units, r.notes, 'Phone: ' + r.phone, 'Team: ' + r.technician, 'To pay after the job (' + payNames_() + ' only, no cash): ' + peso_(r.total)].filter(String).join('\n')
    }).getId();
  if (old) { var ev = CalendarApp.getDefaultCalendar().getEventById(old); if (ev) ev.deleteEvent(); }
}
function blockedSheet_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName('Blocked dates'); }
function blocked_() {
  return blockedSheet_().getDataRange().getDisplayValues().map(function (v, i) { return { date: v[0].trim(), reason: v[1] || '', row: i + 1 }; }).slice(1).filter(function (x) { return x.date; });
}

// ---------- AUTOMATIC (naka-install ng setup) ----------
/** Araw-araw: paalala sa mga naka-schedule bukas, at listahan para sa admin. */
function remindTomorrow() {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    cleaningDue_();
    var day = addDays_(now_('yyyy-MM-dd'), 1), list = rows_().filter(function (r) { return r.status === ST.CONFIRMED && r.date === day; });
    if (!list.length) return;
    var out = ['Do not send the team until the customer replies YES.'], toSend = 0;
    list.forEach(function (r) {
      if (r.reminded !== day && !r.message) { // huwag burahin ang message na hindi pa naipapadala
        var ok = tell_(r, 'Reminder: aircon ' + r.service.toLowerCase() + ' ugma, ' + r.time + ' (' + r.id + ')', [
          'Hi ' + r.name + ',', 'Reminder lang: ugma na ang imong aircon ' + r.service.toLowerCase() + '.',
          ['Schedule', when_(r)], ['Address', r.address], ['Technician', r.technician], ['To pay after the service', peso_(r.total)],
          payRule_(), 'Please reply YES para ma-confirm nga naay tawo sa balay.'
        ], '', 'Ugma na, ' + r.id + ', ' + r.time + '. Pay ' + peso_(r.total) + ' after the job, ' + payNames_() + ' only. Reply YES if naay tawo sa balay.');
        if (ok) { r.reminded = day; write_(r); }
      }
      if (r.message) toSend++;
      out.push([r.time + ', ' + r.technician, r.name + ', ' + r.phone + (r.message ? ' (message to send)' : '') + (r.jobOrder ? '' : ' (Job Order not sent)')]);
    });
    if (toSend) out.push(toSend + ' message(s) to send from your phone. Open Admin, Scheduled.');
    tryMail_(admin_(), 'TOMORROW: ' + list.length + ' job(s), ' + niceDate_(day), out, 'Open Admin', SETTINGS.SITE_URL + '#admin');
  } finally { lock.releaseLock(); }
}
/** CLEAN_NOTICE_DAYS bago due ang susunod na cleaning: isang email sa admin bawat customer, may isang button.
 *  Admin ang nagpapasya kung ipapadala. Walang email kung may bago nang request, o kung may STOP sa column na "reminded". */
function cleaningDue_() {
  if (!SETTINGS.CLEAN_EVERY_MONTHS) return;
  var limit = addDays_(now_('yyyy-MM-dd'), SETTINGS.CLEAN_NOTICE_DAYS), last = {}, stop = {};
  rows_().forEach(function (r) { // mula luma hanggang bago: ang huling request ng bawat number ang tinitingnan
    var p = phone_(r.phone);
    if (/^stop/i.test(r.reminded)) stop[p] = true;
    if (r.status !== ST.CANCELLED) last[p] = r;
  });
  Object.keys(last).forEach(function (p) {
    var r = last[p];
    if (stop[p] || r.status !== ST.DONE || !r.doneOn || r.service.toLowerCase().indexOf('cleaning') < 0 || /^(due|sent) /.test(r.reminded)) return;
    var due = nextCleaning_(r);
    if (due > limit) return;
    var how = r.email ? 'email' : r.channel;
    if (!tryMail_(admin_(), 'CLEANING DUE ' + niceDate_(due) + ': ' + r.name + ' (' + r.id + ')',
      [r.name + ', ' + r.phone + '. Last cleaning: ' + niceDate_(r.doneOn.slice(0, 10)) + '.'],
      r.email ? 'Send email to client' : 'Send ' + how + ' message to client', r.email ? SETTINGS.SITE_URL + '#remind-' + r.id + '-' + r.token : SETTINGS.SITE_URL + '#admin')) return;
    if (!r.email) r.message = cleaningMessage_(r);
    r.reminded = 'due ' + due; write_(r);
  });
}
var STOP_LINE = 'Ayaw na ug reminder? Just reply STOP.';
/** Kung walang ganoong petsa (hal. Feb 30), ang huling araw ng buwan. */
function nextCleaning_(r) {
  var d = r.doneOn.slice(0, 10).split('-').map(Number), m = d[1] - 1 + SETTINGS.CLEAN_EVERY_MONTHS;
  return new Date(Date.UTC(d[0], m, Math.min(d[2], new Date(Date.UTC(d[0], m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
}
function cleaningMessage_(r) {
  return message_(r, cleaningLines_(r).concat('Book here: ' + SETTINGS.SITE_URL + '#request', STOP_LINE), '',
    'Almost ' + SETTINGS.CLEAN_EVERY_MONTHS + ' months na since your aircon cleaning. Want to book again? Text us or visit our website. Reply STOP kung ayaw na ug reminder.');
}
function cleaningLines_(r) {
  return ['Hi ' + r.name + ',', 'Reminder lang: almost ' + SETTINGS.CLEAN_EVERY_MONTHS + ' months na since your last aircon cleaning (' + niceDate_(r.doneOn.slice(0, 10)) + ').',
    'Kung hinay na ang hangin or naay baho, pwede ka mag-book ug balik. We send the price first, walay downpayment.'];
}
/** Ticked ang JOB DONE sa Sheet: pareho ng button sa Admin. Kung hindi puwede, natatanggal ang tick. */
function jobDoneTick(e) {
  var s = e.range.getSheet();
  if (s.getName() !== 'Requests' || e.range.getColumn() !== TICK || e.range.getRow() < 2 || String(e.value).toUpperCase() !== 'TRUE') return;
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var r = rows_().filter(function (x) { return x._row === e.range.getRow(); })[0];
    if (!r) fail_('No booking in this row.');
    var w = ACTIONS['admin.done']({ id: r.id }).warning;
    SpreadsheetApp.getActive().toast(w || (r.channel === 'Email' ? 'Done. The thank-you email was sent.' : 'Done. Open Admin to send the ' + r.channel + ' message.'));
  } catch (err) {
    if (!err.user) console.error(err);
    e.range.setValue(false);
    SpreadsheetApp.getActive().toast(err.user ? err.message : 'Something went wrong. Please use Admin.');
  } finally { lock.releaseLock(); }
}

// ---------- SCHEDULE ----------
/** Unang WINDOW_DAYS na bukas na araw mula bukas. Kung puno lahat, hahanap ng pinakamaagang araw na may bakante. */
function schedule_() {
  var blocked = blocked_().map(function (x) { return x.date; });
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
    return r.date === date && r.time === time && r.id !== exceptId && (r.status === ST.BOOKED || r.status === ST.CONFIRMED);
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
  if (!r._row) s.getRange(row, TICK).insertCheckboxes(); // sa row lang na ito: ang checkbox sa blangkong rows ay binibilang ng getLastRow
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
// Ilang aircon bawat type, mula sa column na units: "2 x Split type, 1 x Window type, Inverter (Carrier, 1.5 HP)". Hindi binabasa ang nasa loob ng ( ).
var KINDS = { split: 'Split type', window: 'Window type', floor: 'Floor type', cassette: 'Cassette' };
var UNIT = /(?:(?<![\d.])(\d{1,2})\s*(?:x|pcs?|units?)?\s+(?:[\d.]+\s*hp\s+)?(?:(?:non-?)?inverter\s+)?)?\b(split|window|floor|cass?ett?e)\b(?:[ -]?type)?/gi;
function counts_(units) {
  var c = { split: 0, window: 0, floor: 0, cassette: 0 };
  String(units || '').replace(/\([^)]*\)/g, '').replace(UNIT, function (m, n, kind) { c[/^c/i.test(kind) ? 'cassette' : kind.toLowerCase()] += n ? Number(n) : 1; return ''; });
  return c;
}
/** Ilagay ang tamang bilang mula sa quotation, at itira ang iba pang detalye (inverter, brand). */
function units_(units, counts) {
  var old = counts_(units), c = {}, same = true;
  Object.keys(KINDS).forEach(function (k) {
    c[k] = Number(counts[k]) || 0;
    if (c[k] < 0 || c[k] > 50 || c[k] % 1) fail_('Please check the number of aircon units.');
    if (c[k] !== old[k]) same = false;
  });
  if (same) return units;
  var brand = (String(units).match(/\([^)]*\)/g) || []).join(' ');
  var rest = String(units).replace(/\([^)]*\)/g, '').replace(UNIT, '').split(',').map(function (x) { return x.trim(); }).filter(String);
  return (Object.keys(KINDS).filter(function (k) { return c[k]; }).map(function (k) { return c[k] + ' x ' + KINDS[k]; }).concat(rest).join(', ') + (brand ? ' ' + brand : '')).trim().slice(0, 500);
}
function items_(r) {
  return r.items ? r.items.split('\n').map(function (l) { var p = l.split(' | '); return { label: p[0], amount: Number(p[1]) }; }) : [];
}

// ---------- FILES ----------
function image_(dataUrl, name) {
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(dataUrl));
  if (!m) fail_('Please upload a picture only (JPG or PNG).');
  if (m[2].length > 4000000) fail_('The picture is too big.');
  return Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.' + m[1].slice(6).replace('jpeg', 'jpg'));
}
function saveImage_(dataUrl, name) {
  return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER')).createFile(image_(dataUrl, name)).getUrl();
}

// ---------- EMAIL ----------
function mail_(to, subject, lines, btn, url, files) { // files = mga picture na naka-attach, para sa email mo lang
  var html = lines.map(function (l) {
    return Array.isArray(l)
      ? '<table role="presentation" width="100%" style="border-top:1px solid #d5dfcf"><tr><td style="padding:8px 0;color:#4b5a53">' + esc_(l[0]) + '</td><td align="right" style="padding:8px 0;font-weight:bold">' + (/^https:\/\//.test(l[1]) ? '<a href="' + esc_(l[1]) + '" style="color:#114a9c">Leave a review</a>' : esc_(l[1])) + '</td></tr></table>'
      : '<p style="margin:14px 0">' + esc_(l) + '</p>';
  }).join('');
  if (btn) html += '<p style="margin:24px 0"><a href="' + esc_(url) + '" style="background:#114a9c;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">' + esc_(btn) + '</a></p>';
  MailApp.sendEmail({
    attachments: files || [], to: to, subject: subject, name: SETTINGS.BUSINESS, replyTo: admin_(),
    body: lines.map(function (l) { return Array.isArray(l) ? l.join(': ') : l; }).join('\n\n') + (btn ? '\n\n' + btn + ': ' + url : ''),
    htmlBody: '<div style="font:16px/1.5 Arial,sans-serif;color:#1c2622;max-width:520px;margin:auto"><div style="background:#114a9c;color:#fff;padding:14px 18px;font-size:20px;font-weight:bold">' + esc_(SETTINGS.BUSINESS) + (SETTINGS.BY ? '<div style="font-size:14px;font-weight:normal">by ' + esc_(SETTINGS.BY) + '</div>' : '') + '</div><div style="padding:4px 18px 18px;background:#ffffff">' + html + '</div></div>'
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
  return SETTINGS.BUSINESS + (SETTINGS.BY ? ' by ' + SETTINGS.BY : '') + '\n\n' + lines.map(function (l) { return Array.isArray(l) ? l.join(': ') : l; }).join('\n') + (btn ? '\n\n' + btn + ':\n' + link_(r) : '');
}
function pay_() { return SETTINGS.PAY_METHODS.filter(function (m) { return m.number; }); }
function payNames_() { return pay_().map(function (m) { return m.name; }).join(' or '); }
function payRule_() { return 'Please pay by ' + payNames_() + ' after the service, before the team leaves. No cash.'; }
function reviews_() { return Object.keys(SETTINGS.REVIEW_LINKS).map(function (n) { return { name: n, url: SETTINGS.REVIEW_LINKS[n] }; }).filter(function (l) { return /^https:\/\//.test(l.url); }); }
function waitRule_() { return 'Please be home at your schedule. The team waits up to ' + SETTINGS.WAIT_MINUTES + ' minutes. After that, we rebook you on the next available date and time.'; }
/** Unang bakanteng oras, para sa rebooking. */
function next_() {
  var days = schedule_().days;
  for (var i = 0; i < days.length; i++) for (var j = 0; j < days[i].times.length; j++) if (days[i].times[j].open) return { date: days[i].date, time: days[i].times[j].time };
  return { date: '', time: '' };
}
function phone_(v) { return String(v || '').replace(/\D/g, '').slice(-10); }
function tryMail_(to, subject, lines, btn, url, files) {
  try { mail_(to, subject, lines, btn, url, files); return true; } catch (e) { console.error(e); }
  return files && files.length ? tryMail_(to, subject, lines, btn, url) : false; // kung ayaw dahil sa picture, ipadala pa rin ang email
}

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
