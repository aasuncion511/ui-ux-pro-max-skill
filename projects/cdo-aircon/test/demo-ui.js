(function () {
  const bar = document.createElement('div'), css = document.createElement('style');
  css.textContent = '.demo{background:#0d2c3a;color:#fff;font-size:.95rem;padding:8px 16px;display:flex;flex-wrap:wrap;gap:2px 18px;align-items:center;justify-content:center}.demo a{color:#fff;font-weight:700;padding:8px 0}.mail{border-top:2px solid var(--cool)}.mail p{max-width:none}.mail table p{margin:0}';
  document.head.append(css); bar.className = 'demo'; document.body.prepend(bar);
  let skew = 0; // sa preview lang: tumatalon ang oras para masubukan ang 'No one home'
  const g = makeGas(DEMO_SRC, { now: () => Date.now() + skew, settings: { SITE_URL: '', PAY_METHODS: window.DEMO_PAY || [{ name: 'GCash', number: '0900 000 0000', holder: 'Sample Account Name' }], REVIEW_LINKS: { Facebook: 'https://www.facebook.com/freshstartcleaningservicescdo/reviews', Google: 'https://www.google.com/maps' } }, onMail: draw });
  let sent = 0;
  window.DEMO = { key: g.store.props.ADMIN_KEY, call: b => new Promise(r => setTimeout(() => { if (b.action === 'admin.noshow') jump(b); r(g.call(b)); }, 350)), file: u => g.store.files[u] || '' };
  function jump(b) {
    const x = g.call({ action: 'admin.list', key: b.key }), row = x.ok && x.data.rows.find(r => r.id === b.id); if (!row || !row.date) return;
    const m = /(\d+):(\d+) (AM|PM)/.exec(row.time), h = m[1] % 12 + (m[3] === 'PM' ? 12 : 0);
    skew = Math.max(skew, Date.parse(row.date + 'T' + String(h).padStart(2, '0') + ':' + m[2] + ':00+08:00') + 31 * 6e4 - Date.now());
  }
  function draw() { bar.innerHTML = '<span>Preview</span><a href="#home">Website</a><a href="#admin">Admin</a><a href="#inbox">Emails (' + (sent = g ? g.store.mails.length : 0) + ')</a>'; }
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
  // sample request para may laman ang admin
  g.call({ action: 'request', name: 'Sample Customer', phone: '0900 000 0000', email: 'sample@example.com', address: 'Sample St., Carmen, Cagayan de Oro', service: 'Cleaning', channel: 'Viber', units: '2 x Split type, Inverter (1.5 HP)', notes: 'Naa sa 2nd floor ang usa' });
  draw();
})();
