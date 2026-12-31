(function () {
  const bar = document.createElement('div'), css = document.createElement('style');
  css.textContent = '.demo{background:#0d2c3a;color:#fff;font-size:.95rem;padding:8px 16px;display:flex;flex-wrap:wrap;gap:2px 18px;align-items:center;justify-content:center}.demo a{color:#fff;font-weight:700;padding:8px 0}.mail{border-top:2px solid var(--cool)}.mail p{max-width:none}.mail table p{margin:0}';
  document.head.append(css); bar.className = 'demo'; document.body.prepend(bar);
  let skew = 0; // sa preview lang: tumatalon ang oras para masubukan ang 'No one home'
  const g = makeGas(DEMO_SRC, { now: () => Date.now() + skew, settings: { SITE_URL: '', MARGIN: window.DEMO_MARGIN || { split: 500, window: 250, floor: 500, cassette: 500 }, PAY_METHODS: window.DEMO_PAY || [{ name: 'GCash', number: '0900 000 0000', holder: 'Sample Account Name' }], REVIEW_LINKS: { Facebook: 'https://www.facebook.com/freshstartcleaningservicescdo/reviews', Google: 'https://www.google.com/maps' } }, onMail: draw });
  let sent = 0;
  window.DEMO = { key: g.store.props.ADMIN_KEY, call: b => new Promise(r => setTimeout(() => { if (b.action === 'admin.noshow') jump(b); r(g.call(b)); }, 350)), file: u => g.store.files[u] || '' };
  function jump(b) {
    const x = g.call({ action: 'admin.list', key: b.key }), row = x.ok && x.data.rows.find(r => r.id === b.id); if (!row || !row.date) return;
    const m = /(\d+):(\d+) (AM|PM)/.exec(row.time), h = m[1] % 12 + (m[3] === 'PM' ? 12 : 0);
    skew = Math.max(skew, Date.parse(row.date + 'T' + String(h).padStart(2, '0') + ':' + m[2] + ':00+08:00') + 31 * 6e4 - Date.now());
  }
  function draw() { bar.innerHTML = '<span>Preview, sample data only</span><a href="#home">Website</a><a href="#admin">Admin</a><a href="#inbox">Emails (' + (sent = g ? g.store.mails.length : 0) + ')</a>'; }
  draw();
  addEventListener('hashchange', () => setTimeout(inbox)); addEventListener('load', inbox); // pagkatapos ng route() ng app.js
  function inbox() {
    if (location.hash !== '#inbox') return;
    const v = document.getElementById('view'); document.getElementById('home').hidden = true; v.hidden = false;
    const esc = s => s.replace(/[&<>]/g, c => '&#' + c.charCodeAt(0) + ';');
    v.innerHTML = '<div class="sheet"><h1 style="font-size:2.4rem">Emails that will be sent</h1><p>This is what the customer and the admin receive on the real site. The buttons work.</p><div>' +
      (g.store.mails.slice().reverse().map((m, i) => '<details class="mail"' + (i ? '' : ' open') + '><summary>' + esc(m.subject) + '<br><span class="fine" style="font-weight:400">To ' + (m.to === 'admin@example.com' ? 'you (admin)' : esc(m.to)) + '</span></summary>' + m.htmlBody + '</details>').join('') || '<p>None yet. Send a request on the Website first.</p>') + '</div></div>';
    scrollTo({ top: 0, behavior: 'instant' });
  }
  // Sample data na may kasaysayan, para may laman ang dashboard. Diretso sa pekeng Sheet; lahat ay imbento.
  const rows = g.store.sheets.Requests, cols = rows[0].slice(), D0 = Date.now() + 288e5, iso = n => new Date(D0 + n * 864e5).toISOString().slice(0, 10);
  const work = n => { while (new Date(iso(n) + 'T00:00:00Z').getUTCDay() === 0) n++; return n; };
  const who = ['Ana Reyes', 'Ben Cruz', 'Carla Lim', 'Dodong Uy', 'Ella Santos', 'Felix Tan', 'Gina Ramos', 'Hilda Abao', 'Ivan Dela Cruz', 'Joy Mercado', 'Karl Velez', 'Liza Ong'];
  const place = ['Carmen', 'Nazareth', 'Kauswagan', 'Bulua', 'Macasandig', 'Lapasan', 'Gusa', 'Balulang'];
  let id = 1000;
  function put(p, o) { // p = pang-ilang client, o = laman
    const r = { id: 'AC' + (++id), name: who[p], phone: '0900 000 00' + (10 + p), address: 'Sample St., ' + place[p % 8] + ', Cagayan de Oro', service: 'Cleaning', units: '1 x Split type, Inverter (1.5 HP)', channel: 'Email', email: 'sample' + p + '@example.com', token: 'sample' + String(id), ...o };
    if (r.total) { r.items = r.service + ': ' + r.units + ' | ' + r.total; r.quotedOn = r.quotedOn || r.created.slice(0, 10); r.validUntil = r.validUntil || new Date(Date.parse(r.quotedOn) + 6048e5).toISOString().slice(0, 10); }
    rows.push(cols.map(c => String(r[c] ?? '')));
  }
  const did = (p, n, total, o) => { n = work(n); put(p, { created: iso(n - 2) + ' 09:20', status: 'Done', total, date: iso(n), time: '10:30 AM', technician: 'Jun', jobOrder: iso(n - 1) + ' 16:00', doneOn: iso(n) + ' 12:40', ...o }); };
  did(0, -128, 1600, { reminded: 'sent ' + iso(-10) }); did(1, -121, 3200, { units: '2 x Split type' }); did(2, -117, 1200, { units: '1 x Window type' }); did(3, -112, 1600); did(4, -104, 2800, { service: 'Repair' });
  did(5, -92, 1600); did(6, -85, 3200, { units: '2 x Split type' }); did(7, -78, 1200, { units: '1 x Window type' }); did(8, -66, 1600); did(4, -58, 1600); did(9, -51, 4800, { units: '3 x Split type' }); did(10, -44, 1600); did(7, -37, 2500, { service: 'Repair' });
  did(0, -26, 1600); did(11, -21, 3200, { units: '2 x Split type' }); did(8, -14, 1600); did(5, -9, 2400, { service: 'Repair' }); did(6, -5, 1600);
  const go = (p, n, time, o) => put(p, { created: iso(-2) + ' 14:05', status: 'Confirmed', total: 1600, date: iso(work(n)), time, technician: 'Jun', jobOrder: iso(-1) + ' 15:00', ...o });
  put(3, { created: iso(-12) + ' 08:10', status: 'Cancelled', total: 1600 }); put(10, { created: iso(-6) + ' 10:00', status: 'Quoted', total: 3200, units: '2 x Split type' });
  go(9, 0, '8:00 AM'); go(1, 0, '1:00 PM', { total: 3200, units: '2 x Split type', proof: '', jobOrder: '' }); go(2, 1, '10:30 AM', { total: 1200, units: '1 x Window type' }); go(7, 3, '8:00 AM');
  put(11, { created: iso(-1) + ' 17:30', status: 'To confirm', total: 1600, date: iso(work(2)), time: '1:00 PM' }); put(5, { created: iso(-1) + ' 19:12', status: 'Quoted', total: 2800, service: 'Repair' });
  g.store.props.SEQ = String(id);
  g.call({ action: 'request', name: 'Marites Sample', phone: '0900 000 0000', email: 'sample@example.com', address: 'Sample St., Carmen, Cagayan de Oro', service: 'Cleaning', channel: 'Viber', units: '2 x Split type, Inverter (1.5 HP)', notes: 'Naa sa 2nd floor ang usa' });
  draw();
})();
