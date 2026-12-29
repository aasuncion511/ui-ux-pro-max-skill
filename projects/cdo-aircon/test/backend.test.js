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
const pay = (g, q, date, time) => g.call({ action: 'quote.pay', ...q, proof: IMG, payRef: '123', date, time });

test('buong flow: request, quote, bayad, confirm, done', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); // Lunes
  const q = quoted(g);
  const v = ok(g.call({ action: 'quote.get', ...q }));
  assert.equal(v.total, 2500); assert.deepEqual(v.schedule.days.map(d => d.date), ['2026-12-29', '2026-12-30']);
  ok(pay(g, q, '2026-12-29', '8:00 AM'));
  assert.equal(Object.keys(g.store.events).length, 0, 'walang calendar event bago ma-verify');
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
  assert.equal(g.store.sheets.Requests[1][2], 'For verification'); assert.equal(Object.keys(g.store.events).length, 0);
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
test('walang double booking, at mababakante kapag ni-reject', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const a = quoted(g), b = quoted(g);
  ok(pay(g, a, '2026-12-29', '8:00 AM'));
  assert.equal(pay(g, b, '2026-12-29', '8:00 AM').code, 'slot');
  ok(g.call({ action: 'admin.reject', key: g.key, id: a.id }));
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
test('gabi nagbayad: sarado ang unang slot bukas', () => {
  const g = boot('2026-12-28T23:00:00+08:00');
  assert.deepEqual(g.schedule().days[0].times.map(t => t.open), [false, false, true, true]);
});
test('puno ang 2 araw: lalabas ang susunod na may bakante', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  for (const d of ['2026-12-29', '2026-12-30']) for (const t of g.settings.SLOTS) ok(pay(g, quoted(g), d, t));
  const s = g.schedule(); assert.equal(s.days.length, 3); assert.equal(s.days[2].date, '2026-12-31');
});
test('expired na quote ay hindi mababayaran', () => {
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
test('50% downpayment: nakikita sa quotation, confirmation at calendar; puwede pa ring 100%', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g);
  assert.equal(ok(g.call({ action: 'quote.get', ...q })).payNow, 1250);
  assert.match(g.store.mails.at(-1).body, /Downpayment to book \(50%\): ₱1,250[\s\S]*Balance after the service: ₱1,250/);
  ok(pay(g, q, '2026-12-29', '1:00 PM'));
  ok(g.call({ action: 'admin.confirm', key: g.key, id: q.id, date: '2026-12-29', time: '1:00 PM', technician: 'Jun' }));
  assert.match(g.store.mails.at(-1).body, /downpayment[\s\S]*Balance after the service: ₱1,250/);
  assert.match(Object.values(g.store.events)[0].description, /not cash to the team\): ₱1,250/);
  const f = boot('2026-12-28T10:00:00+08:00', { settings: { PAY_PERCENT: 100 } });
  assert.equal(ok(f.call({ action: 'quote.get', ...quoted(f) })).payNow, 2500);
  assert.doesNotMatch(f.store.mails.at(-1).body, /Downpayment|Balance/);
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
  assert.ok(s.row().message.length <= 160, s.row().message); assert.match(s.row().message, /Confirmed.*Balance after service: P6,250/);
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
test('nag-cancel ang customer: walang refund, bakante ang oras, tapos rebook gamit ang parehong bayad', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  const mk = channel => { const { id } = ok(g.call({ ...REQ, email: channel === 'Email' ? REQ.email : '', channel })); ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'Split', amount: 12500 }] })); return { id, token: ok(g.call({ action: 'quote.find', id, phone: REQ.phone })).token }; };
  const row = id => ok(g.call({ action: 'admin.list', key: g.key })).rows.find(x => x.id === id);
  const c = (id, date, time) => g.call({ action: 'admin.confirm', key: g.key, id, date, time, technician: 'Jun' });
  const q = mk('SMS'); assert.equal(g.call({ action: 'admin.hold', key: g.key, id: q.id }).ok, false);
  ok(pay(g, q, '2026-12-29', '1:00 PM')); ok(c(q.id, '2026-12-29', '1:00 PM'));
  ok(g.call({ action: 'admin.hold', key: g.key, id: q.id }));
  assert.equal(Object.keys(g.store.events).length, 0);
  assert.equal(row(q.id).status, 'Rebooking'); assert.equal(row(q.id).payNow, '6250');
  assert.ok(row(q.id).message.length <= 160); assert.match(row(q.id).message, /No refund.*P6,250/);
  const q2 = mk('Email'); ok(pay(g, q2, '2026-12-29', '1:00 PM')); // bakante na ulit
  ok(c(q.id, '2026-12-30', '8:00 AM'));
  assert.equal(row(q.id).status, 'Confirmed'); assert.equal(row(q.id).moves, '1'); assert.equal(Object.keys(g.store.events).length, 1);
});
test('walang tao pagkatapos ng 30 minutes: 30% bawas sa downpayment, tama ang bagong balance, may susunod na bakante', () => {
  const g = boot('2026-12-28T10:00:00+08:00');
  const { id } = ok(g.call({ ...REQ, email: '', channel: 'SMS' })); ok(g.call({ action: 'admin.quote', key: g.key, id, items: [{ label: 'Split', amount: 25000 }] }));
  const q = { id, token: ok(g.call({ action: 'quote.find', id, phone: REQ.phone })).token };
  ok(pay(g, q, '2026-12-29', '1:00 PM'));
  ok(g.call({ action: 'admin.confirm', key: g.key, id, date: '2026-12-29', time: '1:00 PM', technician: 'Jun' }));
  const no = () => g.call({ action: 'admin.hold', noShow: true, key: g.key, id });
  g.at('2026-12-29T13:29:00+08:00'); assert.equal(no().ok, false);
  g.at('2026-12-29T13:31:00+08:00'); ok(no());
  const l = ok(g.call({ action: 'admin.list', key: g.key })), r = l.rows.find(x => x.id === id);
  assert.equal(r.fee, '3750'); assert.equal(r.status, 'Rebooking'); assert.ok(r.message.length <= 160, r.message.length + ''); assert.match(r.message, /P3,750 deducted, P8,750 left/);
  assert.equal(l.next.date, '2026-12-30');
  ok(g.call({ action: 'admin.confirm', key: g.key, id, ...l.next, technician: 'Jun' }));
  assert.match(ok(g.call({ action: 'admin.list', key: g.key })).rows.find(x => x.id === id).message, /P16,250/); // 25,000 - 8,750
});
test('cancel: natatanggal sa calendar', () => {
  const g = boot('2026-12-28T10:00:00+08:00'); const q = quoted(g); ok(pay(g, q, '2026-12-29', '1:00 PM'));
  ok(g.call({ action: 'admin.confirm', key: g.key, id: q.id, date: '2026-12-30', time: '1:00 PM', technician: 'Jun' }));
  ok(g.call({ action: 'admin.cancel', key: g.key, id: q.id }));
  assert.equal(Object.keys(g.store.events).length, 0);
});
