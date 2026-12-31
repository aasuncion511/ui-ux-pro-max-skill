// node --test test/
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const makeGas = require('./gas-shim.js');
const src = fs.readFileSync(path.join(__dirname, '../backend/Code.gs'), 'utf8');
const IMG = 'data:image/jpeg;base64,AAAA';
const quiet = { error() {} };
function boot(iso, o = {}) { let t = Date.parse(iso); const g = makeGas(src, { now: () => t, console: quiet, ...o }); g.at = s => { t = Date.parse(s); }; g.key = g.store.props.ADMIN_KEY; return g; }
const REQ = { action: 'request', name: 'Ana', phone: '09171234567', email: 'ana@example.com', address: 'Carmen, CDO', service: 'Cleaning', channel: 'Email', units: '2 x Split type' };
const ok = r => { assert.equal(r.error, undefined); return r.data; };
function quoted(g, req = REQ) {
  const { id } = ok(g.call(req));
  ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'Split cleaning | x', amount: 2500 }] }));
  const m = g.store.mails.at(-1), [, token] = /#quote-AC\d+-([0-9a-f]+)/.exec(m.body);
  return { id, token };
}
const pay = (g, q, date, time) => g.call({ action: 'quote.book', ...q, date, time }); // pagpili ng schedule, walang bayad
const yes = (g, id, date, time, o) => g.call({ action: 'admin.confirm', key: g.key, id, date, time, technician: 'Jun', ...o });
const rowOf = (g, id) => ok(g.call({ action: 'admin.list', key: g.key })).rows.find(r => r.id === id);

test('buong flow: request, quote, bayad, confirm, done', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); // Lunes
  const q = quoted(g);
  const v = ok(g.call({ action: 'quote.get', ...q }));
  assert.equal(v.total, 2500); assert.deepEqual(v.schedule.days.map(d => d.date), ['2026-12-29', '2026-12-30']);
  ok(pay(g, q, '2026-12-29', '8:00 AM'));
  assert.equal(Object.keys(g.store.events).length, 0, 'walang calendar event bago ma-confirm');
  ok(g.call({ action: 'admin.confirm', key: g.key, id: q.id, date: '2026-12-29', time: '8:00 AM', technician: 'Jun' }));
  const ev = Object.values(g.store.events)[0];
  assert.equal(ev.start.toISOString(), '2026-12-29T00:00:00.000Z');
  assert.equal(g.store.mails.at(-1).to, 'ana@example.com');
  ok(g.call({ action: 'admin.done', key: g.key, id: q.id }));
  assert.equal(g.store.sheets.Requests[1][4], '09171234567');
});
test('confirm needs a technician name, as the site promises', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-12-29', '1:00 PM'));
  assert.equal(g.call({ action: 'admin.confirm', key: g.key, id: q.id, date: '2026-12-29', time: '1:00 PM' }).ok, false);
  assert.equal(g.store.sheets.Requests[1][2], 'To confirm'); assert.equal(Object.keys(g.store.events).length, 0);
});
test('admin actions: kailangan ang passcode', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  for (const a of ['admin.list', 'admin.quote', 'admin.confirm', 'admin.cancel']) assert.equal(g.call({ action: a, key: 'x' }).code, 'auth');
  assert.equal(g.call({ action: 'constructor' }).ok, false);
});
test('hindi mabubuksan ang quote nang walang tamang token', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  assert.equal(g.call({ action: 'quote.get', id: q.id, token: '' }).code, 'missing');
});
test('walang double booking, at mababakante kapag na-cancel', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const a = quoted(g), b = quoted(g);
  ok(pay(g, a, '2026-12-29', '8:00 AM'));
  assert.equal(pay(g, b, '2026-12-29', '8:00 AM').code, 'slot');
  ok(g.call({ action: 'admin.cancel', key: g.key, id: a.id }));
  ok(pay(g, b, '2026-12-29', '8:00 AM'));
});
test('hindi puwede ang araw na lampas sa window o sarado', () => {
  const g = boot('2027-01-01T10:00:00+08:00'); const q = quoted(g); // Biyernes
  assert.deepEqual(g.schedule().days.map(d => d.date), ['2027-01-02', '2027-01-04']); // laktaw ang Linggo
  assert.equal(pay(g, q, '2027-01-03', '8:00 AM').code, 'slot');
  assert.equal(pay(g, q, '2027-01-05', '8:00 AM').code, 'slot');
  g.store.sheets['Blocked dates'].push(['2027-01-02', 'walang team']);
  assert.deepEqual(g.schedule().days.map(d => d.date), ['2027-01-04', '2027-01-05']);
});
test('gabi pumili: sarado ang unang slot bukas', () => {
  const g = boot('2026-12-28T23:00:00+08:00');
  assert.deepEqual(g.schedule().days[0].times.map(t => t.open), [false, false, true, true]);
});
test('puno ang 2 araw: lalabas ang susunod na may bakante', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  for (const d of ['2026-12-29', '2026-12-30']) for (const t of g.settings.SLOTS) ok(pay(g, quoted(g), d, t));
  const s = g.schedule(); assert.equal(s.days.length, 3); assert.equal(s.days[2].date, '2026-12-31');
});
test('expired na quote ay hindi mabo-book', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  g.at('2027-01-06T10:00:00+08:00');
  assert.equal(ok(g.call({ action: 'quote.get', ...q })).expired, true);
  assert.equal(pay(g, q, '2027-01-07', '8:00 AM').code, 'stale');
});
test('type O picture ang kailangan; bawal ang hindi picture; ligtas sa formula at HTML', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  assert.equal(g.call({ ...REQ, units: '' }).ok, false);
  ok(g.call({ ...REQ, units: '', photos: [IMG] }));
  assert.equal(g.call({ ...REQ, photos: ['data:text/html;base64,AAAA'] }).ok, false);
  ok(g.call({ ...REQ, name: '=IMPORTXML("x")', notes: '<img src=x>' }));
  assert.ok(!g.store.mails.some(m => m.htmlBody.includes('<img src=x>')));
});
test('walang downpayment: bayad lang pagkatapos ma-confirm, at nakikita ang account sa confirmed booking lang', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  assert.match(g.store.mails.at(-1).body, /No downpayment\. Please pay by GCash after the service, before the team leaves\. No cash/);
  assert.equal(ok(g.call({ action: 'quote.get', ...q })).payMethods, undefined);
  assert.equal(g.call({ action: 'quote.pay', ...q, proof: IMG }).code, 'stale');
  ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(yes(g, q.id, '2026-12-29', '1:00 PM'));
  assert.match(g.store.mails.at(-1).body, /To pay after the service: ₱2,500/);
  assert.match(Object.values(g.store.events)[0].description, /GCash only, no cash\): ₱2,500/);
  const v = ok(g.call({ action: 'quote.get', ...q })); assert.deepEqual(v.payMethods.map(m => m.name), ['GCash']); assert.equal(v.paid, false); // blangkong Maya: hindi lalabas
  assert.equal(v.techPhone, undefined);
  ok(g.call({ action: 'quote.pay', ...q, proof: IMG, payRef: '123' }));
  assert.equal(rowOf(g, q.id).status, 'Confirmed'); assert.match(g.store.mails.at(-1).subject, /PAYMENT SENT/);
  assert.equal(g.call({ action: 'quote.pay', ...q, proof: IMG }).code, 'stale');
});
const LINKS = { settings: { REVIEW_LINKS: { Facebook: 'https://facebook.com/x/reviews', Google: 'https://g.page/r/x/review' } } };
test('JOB DONE tick sa Sheet: isang review request, parehong link; hindi na mauulit', () => {
  const g = boot('2026-12-28T10:00:00+08:00', LINKS); const q = quoted(g);
  g.tick(2); assert.equal(g.store.ticks.Requests[2], false); assert.equal(rowOf(g, q.id).status, 'Quoted'); // hindi pa puwede: tinatanggal ang tick
  ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(yes(g, q.id, '2026-12-29', '1:00 PM'));
  g.tick(2, 'FALSE'); g.tick(2, 'TRUE', 3); assert.equal(rowOf(g, q.id).status, 'Confirmed');
  g.tick(2); const m = g.store.mails.at(-1);
  assert.equal(rowOf(g, q.id).status, 'Done'); assert.equal(m.to, 'ana@example.com');
  assert.match(m.body, /facebook\.com\/x\/reviews[\s\S]*g\.page\/r\/x/); assert.match(m.htmlBody, /href="https:\/\/facebook/);
  const n = g.store.mails.length; g.tick(2); assert.equal(g.store.mails.length, n);
  assert.equal(ok(g.call({ action: 'quote.get', ...q })).reviews.length, 2);
});
test('done nang walang review link: pasasalamat lang; SMS: walang link at 1 text', () => {
  for (const [o, re] of [[{ settings: { REVIEW_LINKS: { Facebook: '', Google: '' } } }, /Naay problema/], [LINKS, /honest review/]]) {
    const g = boot('2026-12-28T10:00:00+08:00', o); const { id } = ok(g.call({ ...REQ, email: '', channel: 'SMS' }));
    ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'a', amount: 12500 }] }));
    const q = ok(g.call({ action: 'quote.find', id, phone: REQ.phone })); ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(yes(g, id, '2026-12-29', '1:00 PM'));
    ok(g.call({ action: 'admin.done', key: g.key, id })); const m = rowOf(g, id).message;
    assert.match(m, re); assert.ok(m.length <= 160, m.length + ''); assert.doesNotMatch(m, /http/); assert.equal(g.store.ticks.Requests[2], true);
  }
});
test('paalala isang araw bago: isang beses lang, at hindi binubura ang message na hindi pa naipapadala', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  const { id } = ok(g.call({ ...REQ, email: '', channel: 'SMS' })); ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'a', amount: 900 }] }));
  ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(yes(g, q.id, '2026-12-29', '1:00 PM'));
  ok(pay(g, ok(g.call({ action: 'quote.find', id, phone: REQ.phone })), '2026-12-29', '3:30 PM')); ok(yes(g, id, '2026-12-29', '3:30 PM'));
  const before = rowOf(g, id).message; g.at('2026-12-28T17:00:00+08:00'); g.remind();
  const r = g.store.mails.filter(m => /^Reminder/.test(m.subject)); assert.equal(r.length, 1); assert.match(r[0].body, /reply YES/);
  assert.equal(rowOf(g, id).message, before); assert.match(g.store.mails.at(-1).subject, /TOMORROW: 2 job/); assert.match(g.store.mails.at(-1).body, /Job Order not sent/);
  ok(g.call({ action: 'admin.sent', key: g.key, id })); g.remind(); assert.match(rowOf(g, id).message, /Ugma na.*YES/); assert.ok(rowOf(g, id).message.length <= 160);
  assert.equal(g.store.mails.filter(m => /^Reminder/.test(m.subject)).length, 1);
  const n = g.store.mails.length; g.at('2026-12-29T17:00:00+08:00'); g.remind(); assert.equal(g.store.mails.length, n); // walang job bukas
});
test('3 araw bago due ang cleaning: isang email sa admin bawat customer; ang button ang nagpapadala sa customer, isang beses', () => {
  const g = boot('2026-12-28T10:00:00+08:00'), due = () => g.store.mails.filter(m => /^CLEANING DUE/.test(m.subject)), client = () => g.store.mails.filter(m => /next cleaning/.test(m.subject));
  const done = (phone, o = {}) => { const { id } = ok(g.call({ ...REQ, phone, email: phone + '@x.com', ...o })); ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'a', amount: 900 }] }));
    const q = ok(g.call({ action: 'quote.find', id, phone })), s = ok(g.call({ action: 'quote.get', ...q })).schedule.days.flatMap(d => d.times.filter(t => t.open).map(t => [d.date, t.time]))[0];
    ok(pay(g, q, ...s)); ok(yes(g, id, ...s)); ok(g.call({ action: 'admin.done', key: g.key, id })); return q; };
  const a = done('09170000001'), s = done('09170000002', { channel: 'SMS', email: '' }), v = done('09170000003', { channel: 'Viber', email: '' }), st = done('09170000004'); done('09170000005', { service: 'Repair' }); done('09170000006');
  g.store.sheets.Requests.find(r => r[0] === st.id)[28] = 'STOP';
  const send = q => g.call({ action: 'remind.send', ...q }); assert.equal(send(a).ok, false);
  g.at('2027-04-24T17:00:00+08:00'); g.remind(); assert.equal(due().length, 0);
  ok(g.call({ ...REQ, phone: '09170000006' }));
  g.at('2027-04-25T17:00:00+08:00'); g.remind(); assert.equal(due().length, 3); assert.equal(client().length, 0);
  const m = due()[0]; assert.match(m.subject, /Apr 28, 2027: Ana/); assert.match(m.body, /Send email to client: .*#remind-AC\d+-[0-9a-f]+$/); assert.equal((m.htmlBody.match(/<a /g) || []).length, 1);
  assert.equal(send({ id: a.id, token: 'abc' }).ok, false); assert.equal(send(s).ok, false);
  ok(send(a)); assert.equal(client().length, 1); assert.equal(client()[0].to, '09170000001@x.com'); assert.match(client()[0].body, /almost 4 months[\s\S]*Book my next cleaning: .*#request/);
  assert.equal(ok(send(a)).already, true); assert.equal(client().length, 1);
  const t = rowOf(g, s.id).message; assert.ok(t.length <= 160, t.length + ''); assert.doesNotMatch(t, /http/); assert.match(rowOf(g, v.id).message, /#request[\s\S]*STOP/);
  g.at('2027-04-26T17:00:00+08:00'); g.remind(); assert.equal(due().length, 3);
});
test('susunod na cleaning: huling araw ng buwan kung walang ganoong petsa', () => {
  const g = boot('2026-10-30T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-10-31', '1:00 PM')); ok(yes(g, q.id, '2026-10-31', '1:00 PM')); ok(g.call({ action: 'admin.done', key: g.key, id: q.id }));
  g.at('2027-02-24T17:00:00+08:00'); g.remind(); assert.equal(g.store.mails.filter(m => /^CLEANING/.test(m.subject)).length, 0);
  g.at('2027-02-25T17:00:00+08:00'); g.remind(); assert.match(g.store.mails.at(-1).subject, /CLEANING DUE .*Feb 28/);
});
test('Job Order: natatandaan ang number ng technician; bagong schedule = kailangang ipadala ulit; number lang = walang message sa customer', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-12-29', '1:00 PM'));
  assert.equal(yes(g, q.id, '2026-12-29', '1:00 PM', { techPhone: '123' }).ok, false);
  ok(yes(g, q.id, '2026-12-29', '1:00 PM')); const n = g.store.mails.length;
  assert.equal(ok(yes(g, q.id, '2026-12-29', '1:00 PM', { techPhone: '0917 111 2222' })).quiet, true); assert.equal(g.store.mails.length, n);
  ok(g.call({ action: 'admin.joborder', key: g.key, id: q.id })); assert.ok(rowOf(g, q.id).jobOrder);
  ok(yes(g, q.id, '2026-12-30', '1:00 PM', { techPhone: '0917 111 2222' })); assert.equal(rowOf(g, q.id).jobOrder, '');
});
test('kapag palpak ang email ng quote, hindi mamarkahang Quoted', () => {
  let bad = false; const g = boot('2026-12-28T10:00:00+08:00', { failMail: () => bad });
  const { id } = ok(g.call(REQ)); bad = true;
  assert.equal(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'a', amount: 1 }] }).ok, false);
  assert.equal(g.store.sheets.Requests[1][2], 'New');
});
test('Viber at SMS: walang email na kailangan, may message na ise-send, at 1 text lang ang SMS na walang link', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  const flow = channel => {
    const { id } = ok(g.call({ ...REQ, name: 'Maria Niña Dela Cruz', email: '', channel }));
    ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'Split', amount: 12500 }] }));
    const row = () => ok(g.call({ action: 'admin.list', key: g.key })).rows.find(r => r.id === id);
    const f = ok(g.call({ action: 'quote.find', id: id.toLowerCase(), phone: '+63 917 123 4567' }));
    return { id, f, row };
  };
  const v = flow('Viber'); assert.match(v.row().message, new RegExp('#quote-' + v.id + '-' + v.f.token));
  const s = flow('SMS'); const m = s.row().message;
  assert.ok(m.length <= 160, m.length + ''); assert.ok(/^[\x20-\x7e]+$/.test(m)); assert.ok(!/http|\.com|#/.test(m)); assert.match(m, /P12,500/);
  ok(g.call({ action: 'admin.sent', key: g.key, id: s.id })); assert.equal(s.row().message, '');
  ok(pay(g, s.f, '2026-12-29', '8:00 AM'));
  ok(g.call({ action: 'admin.confirm', key: g.key, id: s.id, date: '2026-12-29', time: '8:00 AM', technician: 'Juanito Dela Cruz' }));
  assert.ok(s.row().message.length <= 160, s.row().message); assert.match(s.row().message, /Confirmed.*Pay P12,500 after the job/);
  assert.ok(g.store.mails.every(x => x.to === 'admin@example.com'));
});
test('Check my quotation: kailangan ang tamang mobile number; Email channel: kailangan ang email', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  assert.equal(g.call({ action: 'quote.find', id: q.id, phone: '09170000000' }).code, 'missing');
  assert.equal(g.call({ action: 'quote.find', id: q.id, phone: '' }).code, 'missing');
  assert.equal(g.call({ ...REQ, email: '' }).ok, false);
  assert.equal(g.call({ ...REQ, channel: 'Fax' }).ok, false);
});
test('ilipat ang confirmed na booking: isang calendar event lang, bakante ulit ang dating oras, may bilang', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  ok(pay(g, q, '2026-12-29', '1:00 PM'));
  const c = (date, time, technician) => g.call({ action: 'admin.confirm', key: g.key, id: q.id, date, time, technician });
  ok(c('2026-12-29', '1:00 PM', 'Jun'));
  assert.equal(c('2026-12-29', '1:00 PM', 'Jun').ok, false);
  ok(c('2026-12-30', '8:00 AM', 'Jun'));
  assert.equal(Object.keys(g.store.events).length, 1);
  assert.match(g.store.mails.at(-1).body, /updated[\s\S]*Dec 30/); assert.doesNotMatch(g.store.mails.at(-1).body, /move it once/);
  const r = ok(g.call({ action: 'admin.list', key: g.key })).rows.find(x => x.id === q.id);
  assert.equal(r.moves, '1'); assert.equal(r.status, 'Confirmed');
  const q2 = quoted(g); ok(pay(g, q2, '2026-12-29', '1:00 PM'));
  assert.equal(c('2026-12-29', '1:00 PM', 'Jun').ok, false);
});
test('walang tao pagkatapos ng 30 minutes: bakante ang oras, may bilang, rebook na hindi binibilang na lipat', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  const { id } = ok(g.call({ ...REQ, email: '', channel: 'SMS' })); ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'Split', amount: 25000 }] }));
  const q = ok(g.call({ action: 'quote.find', id, phone: REQ.phone })), no = () => g.call({ action: 'admin.noshow', key: g.key, id });
  assert.equal(no().ok, false); ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(yes(g, id, '2026-12-29', '1:00 PM'));
  g.at('2026-12-29T13:29:00+08:00'); assert.equal(no().ok, false);
  g.at('2026-12-29T13:31:00+08:00'); ok(no());
  const l = ok(g.call({ action: 'admin.list', key: g.key })), r = l.rows.find(x => x.id === id);
  assert.equal(r.status, 'Rebooking'); assert.equal(r.noShows, '1'); assert.ok(r.message.length <= 160, r.message.length + ''); assert.equal(Object.keys(g.store.events).length, 0);
  assert.equal(l.next.date, '2026-12-30'); ok(yes(g, id, l.next.date, l.next.time));
  assert.equal(rowOf(g, id).status, 'Confirmed'); assert.equal(rowOf(g, id).moves, ''); assert.equal(Object.keys(g.store.events).length, 1);
});
test('cancel: natatanggal sa calendar', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-12-29', '1:00 PM'));
  ok(g.call({ action: 'admin.confirm', key: g.key, id: q.id, date: '2026-12-30', time: '1:00 PM', technician: 'Jun' }));
  ok(g.call({ action: 'admin.cancel', key: g.key, id: q.id }));
  assert.equal(Object.keys(g.store.events).length, 0);
});
test('margin: sa admin lang lumalabas, wala sa customer, messages at emails', () => {
  const g = boot('2026-12-28T10:00:00+08:00', { settings: { MARGIN: { split: 437, window: 1, floor: 1, cassette: 1 } } }), q = quoted(g);
  assert.equal(ok(g.call({ action: 'admin.list', key: g.key })).margins.split, 437);
  assert.equal(g.call({ action: 'admin.list', key: 'x' }).data, undefined);
  const seen = JSON.stringify([ok(g.call({ action: 'quote.get', ...q })), ok(g.call({ action: 'quote.find', id: q.id, phone: REQ.phone })), g.store.mails.map(m => [m.subject, m.body, m.htmlBody.replace(/style="[^"]*"/g, '')])]);
  assert.doesNotMatch(seen, /₱437|\b437\b|\b874\b|2,?063|1,?626|margin/i);
});
const A = (g, action, o) => g.call({ action: 'admin.' + action, key: g.key, ...o });
const INQ = { name: 'Bea', phone: '0917 555 0001', channel: 'Messenger', service: 'Cleaning', units: '', address: '', email: '', notes: '' };
test('dashboard: inquiry, presyo, oo sa chat, edit, tapos, undo, bura; walang Sheet', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  assert.equal(A(g, 'add', { ...INQ, phone: '12' }).ok, false); assert.equal(A(g, 'add', { ...INQ, channel: 'Email' }).ok, false); assert.equal(g.call({ action: 'admin.add', ...INQ }).code, 'auth');
  const { id } = ok(A(g, 'add', INQ)); assert.equal(g.store.mails.length, 0); assert.equal(rowOf(g, id).status, 'New');
  const go = { id, date: '2026-12-31', time: '1:00 PM', technician: 'Jun' };
  assert.equal(A(g, 'confirm', go).ok, false);
  ok(A(g, 'quote', { id, items: [{ label: 'Split', amount: 2800 }] }));
  assert.match(A(g, 'confirm', go).error, /address/); ok(A(g, 'edit', { ...INQ, id, address: 'Carmen' }));
  assert.match(A(g, 'confirm', { ...go, date: '2026-12-27' }).error, /over/);
  ok(A(g, 'confirm', go)); let r = rowOf(g, id); assert.equal(r.status, 'Confirmed'); assert.doesNotMatch(r.message, /changed the time/); assert.match(r.message, /Confirmed na/);
  assert.match(A(g, 'edit', { ...INQ, id, address: 'Gusa', channel: 'Viber' }).error, /waiting message/); ok(A(g, 'sent', { id }));
  assert.equal(A(g, 'edit', { ...INQ, id }).ok, false); ok(A(g, 'edit', { ...INQ, id, address: 'Gusa' }));
  assert.equal(Object.keys(g.store.events).length, 1); assert.equal(Object.values(g.store.events)[0].location, 'Gusa');
  assert.equal(A(g, 'delete', { id }).ok, false); ok(A(g, 'done', { id, payRef: 'R1' })); r = rowOf(g, id); assert.equal(r.payRef, 'R1');
  ok(A(g, 'reopen', { id })); r = rowOf(g, id); assert.equal(r.status, 'Confirmed'); assert.equal(r.doneOn, ''); ok(A(g, 'done', { id }));
  const other = ok(A(g, 'add', { ...INQ, phone: '09175550002' })).id; ok(A(g, 'delete', { id })); assert.equal(rowOf(g, id), undefined); assert.equal(rowOf(g, other).name, 'Bea'); assert.equal(Object.keys(g.store.events).length, 0);
  ok(A(g, 'cancel', { id: other })); ok(A(g, 'reopen', { id: other })); assert.equal(rowOf(g, other).status, 'New');
});
test('dashboard: isara at buksan ang petsa', () => {
  const g = boot('2026-12-28T10:00:00+08:00'), days = () => g.schedule().days.map(d => d.date);
  ok(A(g, 'block', { date: '2026-12-29', reason: '=HYPERLINK(1)' })); assert.ok(!days().includes('2026-12-29')); assert.equal(A(g, 'block', { date: '2026-12-29' }).ok, false); assert.equal(A(g, 'block', { date: '2026-12-01' }).ok, false);
  assert.deepEqual(ok(A(g, 'list')).blocked.map(x => x.date), ['2026-12-29']); ok(A(g, 'unblock', { date: '2026-12-29' })); assert.ok(days().includes('2026-12-29'));
});
test('dashboard: reminder, stop, at litrato', () => {
  const g = boot('2026-12-28T10:00:00+08:00'), fin = o => { const { id } = ok(A(g, 'add', { ...INQ, address: 'x', ...o })); ok(A(g, 'quote', { id, items: [{ label: 'a', amount: 900 }] })); ok(A(g, 'confirm', { id, date: o.date, time: '1:00 PM', technician: 'J' })); ok(A(g, 'done', { id })); ok(A(g, 'sent', { id })); return id; };
  const id = fin({ date: '2026-12-29' }), m = fin({ date: '2026-12-30', phone: '09175550009', email: 'b@b.co' });
  assert.equal(ok(A(g, 'remind', { id })).manual, true); assert.match(rowOf(g, id).message, /Book here/); ok(A(g, 'sent', { id })); assert.match(rowOf(g, id).reminded, /^sent/); assert.equal(A(g, 'remind', { id }).ok, false);
  ok(A(g, 'stop', { phone: '9175550009', on: '1' })); assert.match(A(g, 'remind', { id: m }).error, /stop/); ok(A(g, 'stop', { phone: '9175550009', on: '' }));
  assert.equal(ok(A(g, 'remind', { id: m })).manual, false); assert.equal(g.store.mails.at(-1).to, 'b@b.co');
  const p = ok(g.call({ ...REQ, photos: [IMG] })).id; assert.equal(ok(A(g, 'picture', { id: p, n: '0' })).src, IMG); assert.equal(A(g, 'picture', { id: p, n: '1' }).ok, false);
});
test('cancel: sasabihan ang customer kapag naka-tick lang', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-12-29', '1:00 PM')); let n = g.store.mails.length;
  assert.equal(ok(A(g, 'cancel', { id: q.id, tell: true })).told, true); const m = g.store.mails.at(-1); assert.equal(g.store.mails.length, n + 1); assert.equal(m.to, REQ.email); assert.match(m.body, /booking is cancelled[\s\S]*Dec 29[\s\S]*Wala kay bayran/);
  const q2 = quoted(g); n = g.store.mails.length; assert.equal(ok(A(g, 'cancel', { id: q2.id, tell: false })).told, false); assert.equal(g.store.mails.length, n);
  const { id } = ok(A(g, 'add', { ...INQ, channel: 'SMS' })); ok(A(g, 'cancel', { id, tell: true })); let r = rowOf(g, id); assert.match(r.message, /request AC\d+ is cancelled/); assert.ok(r.message.length <= 160, '' + r.message.length);
  ok(A(g, 'reopen', { id })); r = rowOf(g, id); assert.equal(r.message, ''); assert.equal(r.status, 'New');
  const h = boot('2026-12-28T10:00:00+08:00', { failMail: x => /^Cancelled/.test(x.subject) }), qq = quoted(h); const w = ok(A(h, 'cancel', { id: qq.id, tell: true })); assert.equal(w.told, false); assert.match(w.warning, /not sent/); assert.equal(rowOf(h, qq.id).status, 'Cancelled');
});
test('units: bilang bawat type para sa margin', () => {
  const g = boot('2026-12-28T10:00:00+08:00'), zero = { split: 0, window: 0, floor: 0, cassette: 0 };
  const read = units => { const { id } = ok(A(g, 'add', { ...INQ, units })); return [id, { ...rowOf(g, id).counts }]; };
  for (const [t, want] of [['2 x Split type, 1 x Window type, Inverter (split 1.5 HP)', { split: 2, window: 1 }], ['1.5HP split', { split: 1 }], ['2 hp split', { split: 1 }], ['3 split, 2 window', { split: 3, window: 2 }],
    ['2 pcs 1.5HP Split type', { split: 2 }], ['2 units non-inverter split', { split: 2 }], ['12 x Cassette', { cassette: 12 }], ['1 x Floor type', { floor: 1 }], ['1 casette', { cassette: 1 }], ['Carrier', {}], ['', {}]]) assert.deepEqual(read(t)[1], { ...zero, ...want }, t);
  const send = (units, counts) => { const [id] = read(units); ok(A(g, 'quote', { id, counts, items: [{ label: 'x', amount: 3000 }] })); return rowOf(g, id).units; };
  assert.equal(send('2 x Split type, Inverter (Carrier, 1.5 HP)', { ...zero, split: 3, window: 1 }), '3 x Split type, 1 x Window type, Inverter (Carrier, 1.5 HP)');
  assert.equal(send('', { split: 2 }), '2 x Split type'); assert.equal(send('2 split', { split: 2 }), '2 split');
  const [id] = read(''); for (const split of [-1, 1.5, 51]) assert.equal(A(g, 'quote', { id, counts: { split }, items: [{ label: 'x', amount: 1 }] }).ok, false);
});
test('mga picture: naka-attach sa email ng admin lang; tuloy ang email kahit ayaw ng picture', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); ok(g.call({ ...REQ, photos: [IMG, IMG] })); const [client, mine] = g.store.mails.slice(-2);
  assert.equal(client.to, REQ.email); assert.equal(client.attachments.length, 0); assert.deepEqual(mine.attachments.map(a => a.name), ['AC1001-aircon-1.jpg', 'AC1001-aircon-2.jpg']); assert.match(mine.body, /Pictures: 2 \(attached\)/);
  const h = boot('2026-12-28T10:00:00+08:00', { failMail: m => m.attachments.length }); ok(h.call({ ...REQ, photos: [IMG] })); assert.match(h.store.mails.at(-1).subject, /^NEW REQUEST/);
});
