(function () {
  'use strict';
  const C = window.CONFIG, $ = id => document.getElementById(id), view = $('view'), home = $('home');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const day = (ymd, o) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-PH', { timeZone: 'UTC', ...o });
  const LONG = { weekday: 'long', month: 'long', day: 'numeric' };
  const addDay = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  async function api(body) {
    if (window.DEMO) return done(await window.DEMO.call(body));
    if (!C.API_URL) throw new Error('The booking system is not connected yet. Add the API_URL in config.js.');
    let r;
    try { r = await (await fetch(C.API_URL, { method: 'POST', body: JSON.stringify(body) })).json(); }
    catch { throw new Error('Cannot connect. Please check your internet and try again.'); }
    return done(r);
  }
  function done(r) { if (r.ok) return r.data; const e = new Error(r.error); e.code = r.code; throw e; }

  async function busy(btn, label, fn) {
    const old = btn.textContent, had = document.activeElement === btn; btn.disabled = true; btn.textContent = label;
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; if (had && btn.isConnected) btn.focus({ preventScroll: true }); }
  }
  // Paliitin ang picture bago ipadala para mabilis kahit mobile data.
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', .8);
    } catch { throw new Error('We cannot open "' + file.name + '". Please try a screenshot or a JPG.'); }
    finally { URL.revokeObjectURL(url); }
  }

  // ---------- home ----------
  document.querySelectorAll('[data-biz]').forEach(e => e.textContent = C.BUSINESS);
  document.querySelectorAll('[data-by]').forEach(e => { e.textContent = C.BY ? 'by ' + C.BY : ''; e.hidden = !C.BY; });
  const TITLE = document.title = C.BUSINESS + ' | Aircon cleaning and repair in Cagayan de Oro';
  $('skip').addEventListener('click', e => { if (home.hidden) { e.preventDefault(); view.querySelector('h1')?.focus(); } });
  const contacts = [
    C.PHONE && `<a href="tel:${esc(C.PHONE.replace(/[^\d+]/g, ''))}">Call or text ${esc(C.PHONE)}</a>`,
    C.VIBER && `<a href="viber://chat?number=${encodeURIComponent('+63' + C.VIBER.replace(/\D/g, '').slice(-10))}">Message us on Viber</a>`,
    C.MESSENGER && `<a href="${esc(C.MESSENGER)}">Message us on Messenger</a>`,
    C.FACEBOOK && `<a href="${esc(C.FACEBOOK)}">See our Facebook Page</a>`,
    C.EMAIL && `<a href="mailto:${esc(C.EMAIL)}">${esc(C.EMAIL)}</a>`].filter(Boolean).join('');
  document.querySelectorAll('.contacts').forEach(p => { p.innerHTML = contacts; });
  document.querySelectorAll('[data-svc]').forEach(a => a.addEventListener('click', () => { const r = document.querySelector(`[name=service][value="${a.dataset.svc}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }));

  const TYPES = [ // key = pangalan ng litrato: img/type-<key>.webp
    ['window', 'Window type', 'Usa ka box sa bungbong'],
    ['split', 'Split type', 'Taas nga unit, naay lain sa gawas'],
    ['floor', 'Floor type', 'Stands on the floor'],
    ['cassette', 'Cassette', 'Square, sa kisame']
  ];
  const qty = {}; let photos = [];
  const inverter = () => document.querySelector('[name=inverter]:checked')?.value || '';
  const drawInverter = () => { // "Mixed" ay may saysay lang kung higit sa isa ang aircon
    const many = Object.values(qty).reduce((a, b) => a + b, 0) > 1, m = $('mixed').querySelector('input');
    $('mixed').hidden = !many; if (!many) m.checked = false; $('mixhint').hidden = !m.checked;
  };
  $('inverter').addEventListener('change', drawInverter);
  $('types').innerHTML = TYPES.map(([k, n, d]) => { const p = C.FROM_PRICE[k];
      return `<div class="type" data-type="${k}"><button type="button" data-add="${k}" aria-pressed="false"><img src="img/type-${k}.webp" width="420" height="420" loading="lazy" alt=""><b>${n}</b><small>${d}</small>${p ? `<small>From ${peso(p)}</small>` : ''}</button>
      <div class="qty"><button type="button" data-q="${k}" data-d="-1" aria-label="Less ${n}" disabled>−</button><span aria-live="polite">0</span><button type="button" data-q="${k}" data-d="1" aria-label="Add ${n}">+</button></div></div>`; }).join('');
  const drawTypes = () => { // i-update lang, huwag buuin ulit, para mabasa ng screen reader ang bagong bilang
    document.querySelectorAll('.type').forEach(t => { const q = qty[t.dataset.type] || 0, out = t.querySelector('.qty span');
      t.classList.toggle('on', !!q); t.firstElementChild.setAttribute('aria-pressed', !!q);
      t.querySelector('[data-d="-1"]').disabled = !q; if (out.textContent !== String(q)) out.textContent = q; });
    drawInverter();
  };
  drawTypes();
  $('types').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const sel = b.dataset.add ? `[data-add=${b.dataset.add}]` : `[data-q=${b.dataset.q}][data-d="${b.dataset.d}"]`;
    if (b.dataset.add) qty[b.dataset.add] = qty[b.dataset.add] ? 0 : 1;
    else qty[b.dataset.q] = Math.max(0, Math.min(20, (qty[b.dataset.q] || 0) + Number(b.dataset.d)));
    drawTypes(); clear('types'); const n = $('types').querySelector(sel); (n.disabled ? n.closest('.type').firstElementChild : n).focus();
  });
  const service = () => document.querySelector('[name=service]:checked').value;
  $('service').addEventListener('change', () => { $('issues').hidden = service() === 'Cleaning'; });

  const drawThumbs = () => { $('thumbs').innerHTML = photos.map((p, i) => `<div class="thumb"><img src="${p}" alt="Aircon picture ${i + 1}"><button type="button" data-x="${i}" aria-label="Remove picture ${i + 1}">Remove</button></div>`).join('');
    $('photos').closest('.drop').hidden = photos.length >= 3; };
  $('thumbs').addEventListener('click', e => { const x = e.target.dataset.x; if (x != null) { photos.splice(x, 1); drawThumbs(); ($('thumbs').querySelector('button') || $('photos')).focus(); } });
  $('photos').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; $('formerr').textContent = '';
    for (const f of files.slice(0, 3 - photos.length)) { try { photos.push(await shrink(f)); } catch (x) { $('formerr').textContent = x.message; } }
    drawThumbs(); if (photos.length) { clear('types'); clear('inverter'); }
  });

  // ---------- saan ipapadala ang quotation ----------
  const HINT = { Messenger: 'After you send this form, tap the Messenger button and send us your request number para ma-reply-an ka namo.',
    Viber: 'We will message the Viber account of your mobile number.',
    SMS: 'We text the price to your mobile number. You can open the full quotation here on our website.',
    Email: '' };
  const channel = () => document.querySelector('[name=channel]:checked')?.value || '';
  const drawChannel = () => { const c = channel(); $('emailbox').hidden = c !== 'Email'; $('chanhint').hidden = !HINT[c]; $('chanhint').textContent = HINT[c] || ''; };
  $('msgr').hidden = !C.MESSENGER;
  $('channel').addEventListener('change', drawChannel);

  // Ang error ay nasa tabi mismo ng field, hindi lang sa ibaba ng form.
  const GROUPS = ['types', 'inverter', 'channel'];
  function clear(id) { const p = $('e-' + id); if (!p) return; p.remove(); const t = GROUPS.includes(id) ? $(id).closest('fieldset') : $(id); t.removeAttribute('aria-invalid'); t.removeAttribute('aria-describedby'); if (!document.querySelector('#form .err[id^=e-]')) $('formerr').textContent = ''; }
  function flag(id, msg) {
    clear(id); const el = $(id), group = GROUPS.includes(id), p = document.createElement('p');
    p.className = 'err'; p.id = 'e-' + id; p.textContent = msg;
    if (group) { el.before(p); el.closest('fieldset').setAttribute('aria-describedby', p.id); }
    else { el.closest('.field').after(p); el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', p.id); }
    return group ? el.querySelector('label:not([hidden]) input, button') : el;
  }

  function check() {
    const bad = [];
    const need = (id, ok, msg) => { clear(id); if (!ok) bad.push(flag(id, msg)); };
    const units = TYPES.filter(t => qty[t[0]]);
    need('types', units.length || photos.length, 'Please choose your aircon type or add a picture.');
    need('inverter', !units.length || inverter(), 'Please choose if your aircon is inverter. Pwede ra “Not sure”.');
    need('channel', channel(), 'Please choose where we will send your quotation.');
    need('email', channel() !== 'Email' || /^\S+@\S+\.\S+$/.test($('email').value.trim()), 'Please enter a correct email.');
    need('name', $('name').value.trim(), 'Please enter your name.');
    need('phone', /^(0|63)?9\d{9}$/.test($('phone').value.replace(/\D/g, '')), 'Please enter a correct mobile number, like 0917 123 4567.');
    need('address', $('address').value.trim(), 'Please enter the address, asa moadto ang team.');
    return bad;
  }
  $('form').addEventListener('input', e => { const t = e.target; if (t.value) clear(['inverter', 'channel'].includes(t.name) ? t.name : t.id); });
  $('form').addEventListener('submit', async e => {
    e.preventDefault(); const bad = check(), err = $('formerr');
    err.textContent = bad.length ? (bad.length === 1 ? 'One item is missing or incorrect.' : bad.length + ' items are missing or incorrect.') + ' Please check the red text above.' : '';
    if (bad.length) { bad[0].focus({ preventScroll: true }); document.querySelector('#form .err[id^=e-]').scrollIntoView({ block: 'center' }); return; }
    const brand = $('brand').value.trim(), issues = service() === 'Cleaning' ? [] : [...document.querySelectorAll('[name=issue]:checked')].map(i => i.value);
    const units = TYPES.filter(t => qty[t[0]]).map(t => qty[t[0]] + ' x ' + t[1]).concat(inverter() || []).join(', ') + (brand ? ' (' + brand + ')' : '');
    try {
      const r = await busy($('send'), 'Sending…', () => api({ action: 'request', service: service(), units: units.trim(), photos,
        notes: [issues.join(', '), $('notes').value.trim()].filter(Boolean).join('. '), name: $('name').value, phone: $('phone').value, email: channel() === 'Email' ? $('email').value : '', channel: channel(), address: $('address').value, website: $('website').value }));
      $('form').reset(); for (const k in qty) delete qty[k]; photos = []; drawTypes(); drawThumbs(); drawChannel(); $('issues').hidden = true;
      try { sessionStorage.setItem('aircon-thanks', JSON.stringify({ id: r.id, email: r.email, channel: r.channel })); } catch {}
      thanksPage(r);
      history.replaceState(null, '', '#thanks');
    } catch (x) { err.textContent = x.message; }
  });

  // ---------- views ----------
  function thanksPage(r) { // naka-save sa tab na ito, para hindi mawala ang request number sa refresh o Back
    show(`<h1>Salamat! We got your request</h1><p>Request number: <b>${esc(r.id)}</b></p>
        <p>${{ Email: `We will email your quotation to <b>${esc(r.email)}</b>. Kung wala sa inbox, please check Spam or Promotions.`, Viber: 'We will send your quotation to your Viber.', SMS: 'We will text you the price.', Messenger: 'One more step: open our Messenger and send us your request number. Dili mi maka-message sa imo unless you message us first.' }[r.channel] || ''}</p>
        ${r.channel === 'Messenger' ? `<a class="btn" href="${esc(C.MESSENGER)}" data-copynow="Hi! My request number is ${esc(r.id)}">Copy my number and open Messenger</a>` : ''}
        <p>Keep your request number. You can open your quotation anytime sa <a href="#check">Check my quotation</a>.</p>
        <p class="note">Wala pa kay bayran. Mobayad ra ka if okay ka sa quotation.</p><a class="btn ghost" href="#home">Back to home</a>`);
  }
  function show(html, big) {
    home.hidden = $('cta').hidden = true; view.hidden = false;
    view.innerHTML = `<div class="sheet ${big ? 'big' : ''}">${html}</div>`;
    const h = view.querySelector('h1'); if (h) { document.title = h.textContent + ' | ' + C.BUSINESS; h.tabIndex = -1; h.focus({ preventScroll: true }); }
    scrollTo({ top: 0, behavior: 'instant' });
  }
  const lines = rows => `<dl class="lines">${rows.filter(r => r[1]).map(([a, b, c]) => `<div class="${c || ''}"><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
  const quoteLines = q => lines([...q.items.map(i => [i.label, peso(i.amount), 'amt']), ['Total', peso(q.total), 'amt total']]);

  async function quotePage(id, token) {
    show('<p role="status">Opening your quotation…</p>');
    let q; try { q = await api({ action: 'quote.get', id, token }); }
    catch (x) { return show(`<h1>We cannot open this quotation</h1><p>${esc(x.message)}</p><a class="btn ghost" href="#home">Back to home</a>`); }
    const sched = q.date ? day(q.date, LONG) + ', ' + q.time : '', info = lines([['Request', q.id], ['Service', q.service], ['Aircon', q.units], ['Address', q.address], ['Schedule', sched], ['Technician', q.technician]]);
    const simple = { 'New': ['We are preparing your quotation', 'I-message ka namo when it is ready.'],
      'To confirm': ['We got your schedule', 'Wala pa kay bayran. We are checking the team’s availability. Hulata lang ang among confirmation. Your schedule is final once you receive it.'],
      'Confirmed': ['Confirmed na imong schedule', 'Moabot ang team on the date and time below.'],
      'Rebooking': ['Ready for rebooking', 'Our team waited, pero walay tawo sa balay. Message us and we will set the next available date and time.'],
      'Done': ['Your service is done', 'Salamat kaayo! Naay problema sa aircon after the service? Just message us.'],
      'Cancelled': ['This request is cancelled', 'If you still need the service, please send a new request.'] }[q.status];
    if (simple) {
      show(`<h1>${simple[0]}</h1><p>${simple[1]}</p>${q.reviews?.length ? `<section><h2>Kumusta ang service?</h2><p>Your honest review, good or bad, helps other homeowners in CDO.</p><div class="acts">${q.reviews.map(l => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">Review on ${esc(l.name)}</a>`).join('')}</div></section>` : ''}${info}${q.items.length ? quoteLines(q) : ''}${q.status === 'Confirmed' ? `
        <section><h2>Pay after the service</h2><p>Check the work first. Then pay by ${esc(q.payMethods.map(m => m.name).join(' or '))} before the team leaves. No cash.</p>
          <div class="pay"><span>Amount to pay</span><strong>${peso(q.total)}</strong>${accts(q)}</div>
          ${q.paid ? '<p class="note" role="status">We got your proof of payment. We are checking it in our account. Salamat!</p>' : `<div class="photos"><div id="pthumb"></div><label class="drop"><input type="file" id="proof" accept="image/*"><span id="plabel">Human na ka nagbayad? Upload your screenshot</span></label></div>
          <label class="field">Reference number <small>Optional. Naa sa receipt sa app</small><input id="payref" maxlength="60" autocomplete="off"></label><p class="err" id="payerr" role="alert"></p><button class="btn wide" id="paybtn">Send proof of payment</button>`}</section>
        <ul class="rules">${q.moved ? '' : '<li>Need to move or cancel? Tell us before the day of service. You can move it once.</li>'}<li>Please be home at your schedule. The team waits up to ${q.wait} minutes. After that, we rebook you on the next available date and time.</li></ul>` : ''}`);
      if ($('paybtn')) {
        let proof = '';
        $('proof').onchange = async e => {
          try { proof = await shrink(e.target.files[0]); $('payerr').textContent = ''; $('pthumb').innerHTML = `<div class="thumb"><img src="${proof}" alt="Proof of payment"></div>`; $('plabel').textContent = 'Change picture'; }
          catch (x) { $('payerr').textContent = x.message; }
        };
        $('paybtn').onclick = async e => {
          $('payerr').textContent = proof ? '' : 'Please upload your screenshot first.'; if (!proof) return $('proof').focus();
          try { await busy(e.target, 'Sending…', () => api({ action: 'quote.pay', id, token, proof, payRef: $('payref').value })); quotePage(id, token); }
          catch (x) { if (x.code === 'stale') return quotePage(id, token); $('payerr').textContent = x.message; }
        };
      }
      return;
    }
    if (q.expired) return show(`<h1>This quotation has expired</h1><p>It was valid until ${day(q.validUntil, LONG)}. Please send a new request to get the updated price.</p><a class="btn" href="#request">Send a new request</a>`);

    let date = '', time = '';
    const days = q.schedule.days, late = days.length > 2;
    show(`<div><h1>Quotation for ${esc(q.name)}</h1></div>
      <section>${info}${quoteLines(q)}${q.note ? `<p class="note">${esc(q.note)}</p>` : ''}<p class="fine">Valid until ${day(q.validUntil, LONG)}.</p></section>
      <section><h2>Pick your schedule</h2><p>${late ? 'Puno na the next 2 working days. This is the earliest available.' : 'Kung okay ka sa price, pick a day and time. Walay downpayment.'}</p>
        <div class="cal" id="cal" role="group" aria-label="Day"></div><div class="pick times" id="times" role="group" aria-label="Time"></div></section>
      <section><p class="err" id="payerr" role="alert"></p><button class="btn wide" id="bookbtn">Book this schedule</button><p class="fine">We check with the team first, then we send your confirmation.</p></section>
      <section><h2>Before you book</h2><ul class="rules"><li><b>Pay after the service, by ${esc(q.pay)}. No cash.</b> Please prepare your payment before the team leaves.</li><li>Pwede ilipat ang schedule once, basta tell us before the day of service.</li><li>Please be home at your schedule. The team waits up to ${q.wait} minutes. After that, we rebook you on the next available date and time.</li></ul></section>`);

    const drawCal = () => {
      const t0 = q.schedule.today, start = addDay(t0, -new Date(t0 + 'T00:00:00Z').getUTCDay()), last = days[days.length - 1]?.date || t0;
      let h = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<small>${d}</small>`).join('');
      for (let i = 0; i % 7 || addDay(start, i) <= last || i < 7; i++) {
        const d = addDay(start, i), o = days.find(x => x.date === d), free = o && o.times.some(t => t.open), first = !i || d.endsWith('-01');
        h += `<button type="button" data-d="${d}" aria-pressed="${d === date}" ${free ? '' : 'disabled'}>${+d.slice(8)}<i>${o && !free ? 'Full' : d === t0 ? 'Today' : first || free ? day(d, { month: 'short' }) : ''}</i><span class="sr">, ${day(d, { weekday: 'long' })}${free ? '' : ', not available'}</span></button>`;
      }
      $('cal').innerHTML = h;
      $('times').innerHTML = date ? days.find(x => x.date === date).times.map(t => `<label><input type="radio" name="time" value="${t.time}" ${t.time === time ? 'checked' : ''} ${t.open ? '' : 'disabled'}><span>${t.time}${t.open ? '' : ' (not available)'}</span></label>`).join('') : '';
    };
    const auto = days.find(d => d.times.some(t => t.open)); if (auto) date = auto.date;
    drawCal();
    $('cal').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; date = b.dataset.d; time = ''; drawCal(); $('cal').querySelector(`[data-d="${date}"]`).focus(); };
    $('times').onchange = e => { time = e.target.value; };
    $('bookbtn').onclick = async e => {
      if (!(date && time)) { $('payerr').textContent = 'Please pick a day and time.'; ($('times').querySelector('input:enabled') || $('cal').querySelector('button:enabled'))?.focus(); return; }
      $('payerr').textContent = '';
      try { await busy(e.target, 'Sending…', () => api({ action: 'quote.book', id, token, date, time })); quotePage(id, token); }
      catch (x) {
        if (x.code === 'stale') return quotePage(id, token);
        if (x.code === 'slot') { // i-refresh lang ang calendar
          const f = await api({ action: 'quote.get', id, token }).catch(() => null);
          if (f && f.schedule) { days.splice(0, days.length, ...f.schedule.days); time = ''; if (!days.some(d => d.date === date && d.times.some(t => t.open))) date = days.find(d => d.times.some(t => t.open))?.date || ''; drawCal(); }
        }
        $('payerr').textContent = x.message;
      }
    };
  }

  const accts = q => q.payMethods.map(m => `<div class="acct"><span>${esc(m.name)}<b>${esc(m.number)}</b>${esc(m.holder)}</span><button type="button" class="btn small ghost" data-copy="${esc(m.number)}">Copy number</button></div>`).join('');

  function checkPage() {
    show(`<h1>Check my quotation</h1><form id="find" novalidate style="padding:0;gap:18px"><label class="field">Request number <input id="fid" aria-describedby="finderr" maxlength="12" placeholder="Example: AC1002" autocomplete="off"></label>
      <label class="field">Mobile number <small>The one you used in your request</small><input id="fphone" aria-describedby="finderr" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" placeholder="09XX XXX XXXX"></label><p class="err" id="finderr" role="alert"></p><button class="btn">Open my quotation</button></form>`);
    $('find').onsubmit = async e => {
      e.preventDefault(); const err = view.querySelector('.err'); err.textContent = '';
      const badId = !/\d/.test($('fid').value), badPh = $('fphone').value.replace(/\D/g, '').length < 10;
      $('fid').setAttribute('aria-invalid', badId); $('fphone').setAttribute('aria-invalid', badPh);
      if (badId || badPh) { $(badId ? 'fid' : 'fphone').focus(); err.textContent = 'Please enter your request number and complete mobile number.'; return; }
      try { const r = await busy(e.submitter || view.querySelector('.btn'), 'Please wait…', () => api({ action: 'quote.find', id: $('fid').value, phone: $('fphone').value })); location.hash = 'quote-' + r.id + '-' + r.token; }
      catch (x) { err.textContent = x.message; }
    };
  }

  // ---------- admin ----------
  const KEY = 'aircon-admin'; let key = ''; try { key = localStorage.getItem(KEY) || ''; } catch {}
  const me = () => document.documentElement.classList.toggle('me', !!key); me(); // naka-login sa device na ito: lalabas ang Admin sa itaas kahit sa phone
  let tab = '', page = '', opened = null; const pics = new Map();
  const TABS = [['New', 'New'], ['Quoted', 'Waiting for customer'], ['To confirm', 'To confirm'], ['Confirmed', 'Scheduled'], ['Rebooking', 'For rebooking'], ['Done', 'Done'], ['Cancelled', 'Cancelled']];
  function login(msg) {
    show(`<h1>Admin</h1><form id="login" style="padding:0;gap:16px"><div class="pass"><label class="field">Passcode <input id="passcode" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false"></label><button type="button" class="btn ghost" id="see" aria-label="Show passcode" aria-controls="passcode">Show</button></div><p class="err" role="alert">${esc(msg || '')}</p><button class="btn">Log in</button></form>`);
    $('see').onclick = () => { const p = $('passcode'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; $('see').textContent = on ? 'Hide' : 'Show'; $('see').setAttribute('aria-label', (on ? 'Hide' : 'Show') + ' passcode'); };
    $('login').onsubmit = e => { e.preventDefault(); key = $('passcode').value.trim(); $('passcode').type = 'password'; admin(); };
  }
  async function admin(flash, goTab, focus) {
    if (window.DEMO) key = window.DEMO.key;
    if (!key) return login();
    if (view.hidden || !$('adm')) show('<p role="status">Opening…</p>', true);
    let d; try { d = await api({ action: 'admin.list', key }); } catch (x) { if (x.code === 'auth') { key = ''; try { localStorage.removeItem(KEY); } catch {} me(); } return login(x.message); }
    try { if (!window.DEMO) localStorage.setItem(KEY, key); } catch {}
    me();
    const count = s => d.rows.filter(r => r.status === s).length;
    if (!tab || flash) tab = ['To confirm', 'New', 'Quoted', 'Confirmed'].find(count) || 'New';
    if (goTab) tab = goTab;
    const NEW = !!d.blocked; // false = lumang Code.gs pa ang naka-deploy
    if ((flash || goTab) && !(NEW && page)) page = 'requests';
    if (!page) page = 'home';
    RATE = d.margins || (d.margin ? { job: d.margin } : {}); MARGIN = Math.max(0, ...Object.values(RATE).map(Number)); // margin = lumang Code.gs, isang halaga bawat job
    const D = summary(d.rows), PAGES = [['home', 'Dashboard'], ['requests', 'Requests'], ['clients', 'Clients']];
    const frame = html => { show(`<div class="adm" id="adm"><div class="side" role="navigation" aria-label="Admin">${PAGES.map(([k, l]) => `<button type="button" data-page="${k}" ${k === page ? 'aria-current="page"' : ''}>${l}${k === 'home' && D.todo.length ? ` <b>${D.todo.length}<span class="sr"> to do</span></b>` : ''}</button>`).join('')}</div><div class="pane">${html}</div></div>`, true); };
    const file = (u, label, n) => NEW ? `<button type="button" class="btn small ghost" data-pic="${n}">Show ${label}</button>` : window.DEMO ? `<img src="${esc(window.DEMO.file(u))}" alt="${label}">` : `<a href="${esc(u)}" target="_blank" rel="noopener">Open ${label}</a>`;
    const paint = () => {
      const note = flash ? `<p class="note" role="status">${esc(flash)}</p>` : '', tl = `<datalist id="techs">${Object.keys(techs).map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
      if (page === 'home') { frame(dashboard(D, card, note, NEW ? tools(d, preset) : '', focus) + tl); preset = null; return; }
      if (page === 'clients') return frame(`<h1>Clients</h1>${note}<label class="field">Find a client <input id="find" type="search" placeholder="Name, mobile number or address" autocomplete="off"></label><div id="people">${people(D.clients, NEW)}</div>`);
      const list = d.rows.filter(r => r.status === tab);
      frame(`<h1>Requests</h1>${note}
        <div class="tabs" role="group" aria-label="Request status">${TABS.map(([s, l]) => `<button type="button" data-tab="${s}" aria-pressed="${s === tab}">${l} (${count(s)})</button>`).join('')}</div>
        <div id="list">${list.map((r, i) => `<details class="req" data-id="${r.id}" ${(focus ? r.id === focus : !i || r.message) ? 'open' : ''}><summary>${esc(r.name)}${r.message ? ' (message not sent yet)' : ''} <span>${esc(r.id)}, ${esc(r.service)}${r.date ? ', ' + day(r.date, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' + esc(r.time) : ''}</span></summary><div class="body">${card(r)}</div></details>`).join('') || '<p>No requests here.</p>'}</div>${tl}`);
    };
    let preset = null;
    const open = id => { const r = d.rows.find(x => x.id === id); page = 'requests'; tab = r.status; flash = ''; paint(); view.querySelectorAll('.req').forEach(x => { x.open = x.dataset.id === id; }); const x = view.querySelector(`.req[data-id="${id}"]`); x.scrollIntoView({ block: 'start', behavior: 'instant' }); x.querySelector('summary').focus({ preventScroll: true }); };
    const itemRow = (l, a) => `<div class="item"><input class="il" aria-label="Item" maxlength="120" value="${esc(l)}" placeholder="Item"><input class="ia" aria-label="Price" inputmode="decimal" value="${esc(a)}" placeholder="₱"></div>`;
    const techs = {}; d.rows.forEach(r => { if (r.technician && r.techPhone && !techs[r.technician]) techs[r.technician] = r.techPhone; }); // kilalang technician: kusang lalabas ang number
    const job = r => `JOB ORDER ${r.id}\n\nWHEN: ${day(r.date, LONG)}, ${r.time}\nTECHNICIAN: ${r.technician}\n\nJOB: ${r.service}\nAIRCON: ${r.units || 'See picture'}${r.items.length ? '\nQUOTED: ' + r.items.map(i => i.label).join('; ') : ''}${r.notes ? '\nNOTES: ' + r.notes : ''}\n\nCUSTOMER: ${r.name}\nPHONE: ${r.phone}\nADDRESS: ${r.address}\n\n${MARGIN ? `YOUR PAY: ${peso(r.total - mine(r))}\n\nPAYMENT: The client pays the office by ${d.pay}. Do not accept cash.` : `TO COLLECT: ${peso(r.total)}, ${d.pay} to the office. Do not accept cash.`}\n\nREMINDERS\n1. Before you leave, call us and wait for our OK that the payment is in.\n2. Naay dugang nga sira? Call us first for a new quotation.\n3. Walay tawo sa balay? Wait ${d.wait} minutes, then call us.\n\nReply OK if you got this Job Order.`;
    const jobBox = r => { const tel = r.techPhone.replace(/\D/g, '').slice(-10);
      return `<div class="send"><h2>Job Order for ${esc(r.technician)}</h2><p class="fine jo" role="status">${r.jobOrder ? 'Marked as sent ' + esc(r.jobOrder) + '.' : 'Not sent yet.'}${r.photos ? ' The customer’s pictures are not included, so please send them in the chat too.' : ''}</p>
        <details><summary>See the Job Order</summary><textarea readonly rows="14" aria-label="Job Order">${esc(job(r))}</textarea></details>
        <div class="acts">${tel ? `<a class="btn" href="viber://chat?number=${encodeURIComponent('+63' + tel)}" data-copynow="${esc(job(r))}" data-jo>Copy and open Viber</a>` : ''}<button type="button" class="btn ghost" data-act="copyjob">Copy Job Order</button></div>${tel ? '<p class="fine">Paste it in the chat, then send.</p>' : '<p class="fine">To open Viber directly, add the technician’s number below in Change schedule or technician.</p>'}</div>`; };
    const card = r => {
      let h = lines([['Aircon', r.units || 'See picture'], ['Notes', r.notes], ['Send by', r.channel], ['Phone', r.phone], ['Email', r.email], ['Address', r.address], ['Received', r.created], ['Technician', r.technician], ['No one home', Number(r.noShows) ? r.noShows + ' time(s)' : ''], ['Done', r.doneOn]]);
      if (r.message) { // libre: galing sa sarili mong phone ang message
        const to = '+63' + r.phone.replace(/\D/g, '').slice(-10), go = { Viber: ['viber://chat?number=' + encodeURIComponent(to), 'Copy and open Viber'], SMS: ['sms:' + to + '?&body=' + encodeURIComponent(r.message), 'Open in text messages'], Messenger: ['https://business.facebook.com/latest/inbox', 'Copy and open Page inbox'] }[r.channel];
        h = `<div class="send"><h2>Send this by ${esc(r.channel)}</h2><textarea readonly rows="${r.channel === 'SMS' ? 4 : 9}" aria-label="Message">${esc(r.message)}</textarea>${r.channel === 'SMS' ? `<p class="fine">${r.message.length} characters, ${r.message.length > 160 ? '2 texts' : '1 text'}. No link inside, because telcos block texts with links.</p>` : r.channel === 'Messenger' ? `<p class="fine">In your Page inbox, find the chat with ${esc(r.id)}.</p>` : ''}
          <div class="acts"><a class="btn" href="${esc(go[0])}" data-copynow="${esc(r.message)}" ${r.channel === 'Messenger' ? 'target="_blank" rel="noopener"' : ''}>${go[1]}</a><button type="button" class="btn ghost" data-act="sent">Mark as sent</button></div></div>` + h;
      }
      if (r.photos) h += `<div class="shots">${r.photos.split('\n').map((u, i) => file(u, 'picture ' + (i + 1), i)).join('')}</div>`;
      if (r.status === 'New' || r.status === 'Quoted') h += `<div><h2>${r.status === 'New' ? 'Create quotation' : 'Edit quotation'}</h2></div>
        ${perUnit() ? `<fieldset class="units"><legend>How many units?</legend>${Object.entries(KIND).map(([k, n]) => `<label class="field">${n}<input class="cnt" data-kind="${k}" type="number" inputmode="numeric" min="0" max="50" value="${r.counts[k]}"></label>`).join('')}</fieldset>` : ''}
        <div class="items">${(r.items.length ? r.items : [{ label: r.service + (r.units ? ': ' + r.units : ''), amount: '' }]).map(i => itemRow(i.label, i.amount)).join('')}</div>
        <button type="button" class="link" data-act="additem">Add another item</button>
        <label class="field">Note to customer <small>Optional</small><textarea class="qn" rows="2" maxlength="600">${esc(r.quoteNote)}</textarea></label>${MARGIN ? `<div class="mine" role="status">${split(r)}</div><p class="fine">The client only sees the price, not your margin.</p>` : ''}`;
      else if (r.items.length) h += quoteLines(r) + (MARGIN ? `<div class="mine"><p class="fine">Only you can see this.</p>${split(r)}</div>` : '');
      if (r.status === 'Confirmed') h += jobBox(r) + `<div class="pay"><span>Should be in your ${esc(d.pay)} after the job</span><strong>${peso(r.total)}</strong>${r.proof ? `<span>Reference: ${esc(r.payRef || 'none given')}, sent ${esc(r.paidOn)}</span>` : ''}</div>
        ${r.proof ? `<div class="shots">${file(r.proof, 'proof of payment', 'proof')}</div>` : ''}<p class="note">Open your ${esc(d.pay)} app and make sure the money is there before the team leaves. A screenshot is easy to edit.${d.reviews ? '' : ' No review link yet: add your Facebook or Google link in SETTINGS.'}</p>
        <details class="move"><summary>Change schedule or technician</summary>${r.moves ? `<p class="note">Already moved ${esc(r.moves)} time(s). The website allows the customer to move it once.</p>` : ''}${when(r)}<button type="button" class="btn ghost" data-act="confirm">Save new schedule</button></details>`;
      if (r.status === 'Rebooking') h += `<p class="note">No one was home. Agree on a new date with the customer first. The next available schedule is filled in below.</p>${when({ ...r, ...d.next })}`;
      if (NEW && r.status === 'Quoted') h += `<details class="move"><summary>Client already said yes? Set the schedule</summary><p class="note">Use this when they agreed by call or chat. We will prepare the confirmation message.</p>${when({ ...r, ...d.next })}<button type="button" class="btn" data-act="confirm">Confirm booking</button></details>`;
      if (NEW) h += `<details class="move"><summary>Edit client details</summary><div class="fields" data-form>${fields(r)}<p class="err" role="alert"></p><button type="button" class="btn ghost" data-do="edit" data-id="${r.id}">Save details</button></div></details>`;
      if (NEW && r.status === 'Confirmed') h += `<label class="field">Payment reference number <small>Optional</small><input class="ref" maxlength="60" value="${esc(r.payRef)}"></label>`;
      if (r.status === 'To confirm') h += '<p class="note">The customer picked this schedule. Ask the technician first. You can change the time here.</p>' + when(r);
      h += (NEW && r.status !== 'Done' && r.status !== 'Cancelled' ? '<label class="tick"><input type="checkbox" class="tell" checked> If I cancel, tell the customer</label>' : '') + '<p class="err" role="alert"></p><div class="acts">';
      if (r.status === 'New' || r.status === 'Quoted') h += `<button type="button" class="btn" data-act="quote">${r.channel === 'Email' ? 'Email the quotation' : 'Create ' + esc(r.channel) + ' message'}</button>`;
      if (r.status === 'To confirm') h += '<button type="button" class="btn" data-act="confirm">Confirm booking</button>';
      if (r.status === 'Rebooking') h += '<button type="button" class="btn" data-act="confirm">Save new schedule</button>';
      if (r.status === 'Confirmed') h += `<button type="button" class="btn" data-act="done" data-sure>Paid and job done</button><button type="button" class="btn bad" data-act="noshow" data-sure>No one home after ${d.wait} minutes</button>`;
      if (r.status !== 'Done' && r.status !== 'Cancelled') h += '<button type="button" class="btn bad" data-act="cancel" data-sure>Cancel</button>';
      else if (NEW) h += `<button type="button" class="btn ghost" data-act="reopen" data-sure>${r.status === 'Done' ? 'Undo, not done yet' : 'Open again'}</button><button type="button" class="btn bad" data-act="delete" data-sure>Delete</button>`;
      return h + '</div>';
    };
    const when = r => `<div class="two"><label class="field">Date <input type="date" class="cd" value="${r.date}"></label><label class="field">Time <select class="ct">${d.slots.map(s => `<option ${s === r.time ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
        <label class="field">Technician <small>The customer will see this name</small><input class="tech" maxlength="80" list="techs" placeholder="Who is going?" value="${esc(r.technician || '')}"></label><label class="field">Technician’s Viber number <small>For the Job Order. The customer will not see this</small><input class="techtel" type="tel" inputmode="tel" maxlength="30" placeholder="09XX XXX XXXX" value="${esc(r.techPhone || '')}"></label>`;
    paint();
    view.oninput = e => {
      const bx = e.target.matches('.ia, .cnt') && e.target.closest('.req'), x = bx && bx.querySelector('.mine');
      if (e.target.matches('.cnt')) { // sumusunod ang pangalan ng item sa bilang, maliban kung binago mo na ito
        const r = d.rows.find(y => y.id === bx.dataset.id), l = bx.querySelector('.il'), auto = r.service + (r.units ? ': ' + r.units : '');
        if (l && [auto, bx.dataset.auto].includes(l.value)) l.value = bx.dataset.auto = r.service + ': ' + Object.entries(counted(bx)).filter(c => c[1]).map(([k, n]) => n + ' x ' + KIND[k]).join(', ');
      }
      if (x) x.innerHTML = split({ total: [...bx.querySelectorAll('.ia')].reduce((t, i) => t + (parseFloat(i.value.replace(/[₱,\s]/g, '')) || 0), 0), counts: counted(bx) });
      if (e.target.id === 'find') { const q = e.target.value.trim().toLowerCase(), n = q.replace(/\D/g, '').replace(/^(63|0)/, ''); $('people').innerHTML = people(D.clients.filter(c => (c.name + ' ' + c.address).toLowerCase().includes(q) || (n.length > 2 && c.key.includes(n))), NEW); return; } if (e.target.matches('.tech') && techs[e.target.value]) e.target.closest('.req').querySelector('.techtel').value = techs[e.target.value]; };
    const picture = async b => { // kusang binubuksan kapag binuksan ang request; ang button ay para sa pag-ulit kung mahina ang internet
      const bx = b.closest('.req'), n = b.dataset.pic, id = bx.dataset.id + ' ' + n;
      try {
        const src = pics.get(id) || (await busy(b, 'Loading picture…', () => api({ action: 'admin.picture', key, id: bx.dataset.id, n, proof: n === 'proof' }))).src; pics.set(id, src);
        const im = new Image(); im.src = src; im.alt = n === 'proof' ? 'Proof of payment' : 'Aircon picture ' + (+n + 1); im.className = 'full'; b.replaceWith(im);
      } catch (x) { if (b.isConnected) bx.querySelector('.body > .err').textContent = x.message; }
    };
    const showPics = bx => { if (bx.open) bx.querySelectorAll('[data-pic]:not([disabled])').forEach(picture); };
    if (opened) view.removeEventListener('toggle', opened, true);
    view.addEventListener('toggle', opened = e => { if (e.target.matches('.req')) showPics(e.target); }, true); // hindi nagbu-bubble ang toggle
    view.querySelectorAll('.req[open]').forEach(showPics);
    view.onclick = async e => {
      const jo = e.target.closest('[data-jo]');
      if (jo) { const bx = jo.closest('.req'), out = bx.querySelector('.jo'); api({ action: 'admin.joborder', key, id: bx.dataset.id }).then(x => { const row = d.rows.find(r => r.id === bx.dataset.id); if (row) row.jobOrder = x.at; out.textContent = 'Marked as sent. Please paste and send it in Viber.'; }, x => { out.textContent = x.message; }); return; }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.out) { key = ''; try { localStorage.removeItem(KEY); } catch {} me(); location.hash = 'home'; return; }
      if (b.dataset.page) { page = b.dataset.page; flash = ''; if (page === 'home') return admin(); paint(); view.querySelector(`[data-page="${page}"]`).focus(); return; }
      if (b.dataset.open) return open(b.dataset.open);
      if (b.dataset.again) { preset = D.clients.find(c => c.key === b.dataset.again).rows[0]; page = 'home'; flash = ''; paint(); view.querySelector('#add [name=units]').focus(); return; }
      if (b.dataset.pic) return picture(b);
      if (b.dataset.do) { const f = b.closest('[data-form]'), k = b.dataset.do, er = f.querySelector('.err'), p = { action: 'admin.' + k, key, ...b.dataset };
        if ('sure' in b.dataset && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Sure? Tap again'; return; }
        f.querySelectorAll('[name]').forEach(i => { p[i.name] = i.value; }); er.textContent = '';
        try { const res = await busy(b, 'Please wait…', () => api(p));
          await admin(res.warning || (res.manual ? 'The reminder is ready. Send it below.' : '') || { add: 'Saved as ' + res.id + '. Now add the price below.', edit: 'Details saved.', block: 'Date closed. Clients cannot book it.', unblock: 'Date is open again.', remind: 'Reminder emailed.', stop: p.on ? 'Reminders stopped for this client.' : 'Reminders are on again.' }[k], k === 'add' ? 'New' : tab, res.id || p.id); } catch (x) { er.textContent = x.message; } return; }
      if (b.dataset.more) { b.closest('section').querySelectorAll('[hidden]').forEach(x => { x.hidden = false; }); b.remove(); return; }
      if (b.dataset.tab) { page = 'requests'; tab = b.dataset.tab; flash = ''; paint(); view.querySelector(`[data-tab="${tab}"]`).focus(); return; }
      const act = b.dataset.act; if (!act) return;
      const box = b.closest('.req'), r = d.rows.find(x => x.id === box.dataset.id), q = s => box.querySelector(s), err = q('.body > .err');
      if (act === 'additem') { q('.items').insertAdjacentHTML('beforeend', itemRow('', '')); q('.items').lastElementChild.firstElementChild.focus(); return; }
      if (act === 'copyjob') return copy(b, job(r));
      if ('sure' in b.dataset && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Sure? Tap again'; return; }
      const p = { action: 'admin.' + act, key, id: r.id };
      if (act === 'quote') { p.note = q('.qn').value; p.items = [...box.querySelectorAll('.item')].map(x => ({ label: x.querySelector('.il').value, amount: parseFloat(x.querySelector('.ia').value.replace(/[₱,\s]/g, '')) })).filter(i => i.label.trim() || i.amount);
        if (!p.items.length || p.items.some(i => !i.label.trim() || !isFinite(i.amount))) { err.textContent = 'Every item needs a name and a price.'; return; }
        if (perUnit()) { p.counts = counted(box); if (!Object.values(p.counts).some(Boolean)) { err.textContent = 'Please enter how many aircon units.'; q('.cnt').focus(); return; } } }
      if (act === 'cancel' && q('.tell')) p.tell = q('.tell').checked;
      if (act === 'done' && q('.ref')) p.payRef = q('.ref').value;
      if (act === 'confirm') { p.date = q('.cd').value; p.time = q('.ct').value; p.technician = q('.tech').value; p.techPhone = q('.techtel').value; }
      try {
        const res = await busy(b, 'Please wait…', () => api(p));
        const manual = !res.quiet && r.channel !== 'Email' && { quote: 'Quoted', confirm: 'Confirmed', noshow: 'Rebooking', done: 'Done', cancel: res.told && 'Cancelled' }[act];
        await admin(res.warning || (res.quiet ? 'Technician’s number saved.' : '') || (manual ? 'Saved. Now send the message to ' + r.name + ' below.' : '') || { quote: 'Quotation sent to ' + r.name + '.', confirm: 'Confirmed. It is in Google Calendar and the customer was emailed.', done: d.reviews ? 'Done. The thank-you email with the review links was sent.' : 'Done. The thank-you email was sent.', noshow: 'Moved to rebooking. The customer was emailed.', cancel: (res.told ? 'Cancelled. The customer was emailed.' : p.tell === false ? 'Cancelled. The customer was not told.' : 'Cancelled. Please tell the customer yourself.') + (r.jobOrder ? ' Please tell the technician too.' : ''), sent: 'Marked as sent.', reopen: 'Open again.', delete: 'Deleted.' }[act], manual || res.quiet && 'Confirmed', r.id);
      } catch (x) { err.textContent = x.message; err.scrollIntoView({ block: 'nearest' }); }
    };
  }
  // ---------- dashboard: lahat ay kinukuwenta mula sa admin.list, kaya walang dagdag sa backend ----------
  const EVERY = 4; // buwan bago due ang susunod na cleaning. Dapat pareho ng CLEAN_EVERY_MONTHS sa Code.gs
  const SHORT = { weekday: 'short', month: 'short', day: 'numeric' }, tail = p => p.replace(/\D/g, '').slice(-10), plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const sum = a => a.reduce((t, r) => t + (Number(r.total) || 0), 0);
  const plusMonths = (ymd, n) => { const [y, m, dd] = ymd.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10); };
  // Galing sa Code.gs ang halaga ng margin, hindi nakasulat dito: nababasa ng kahit sino ang file na ito.
  // Bawat aircon ang margin, ayon sa type. Kung walang bilang ang isang job, 1 unit sa pinakamataas na halaga, para hindi lumabas ang buong presyo sa Job Order.
  let MARGIN = 0, RATE = {}; const KIND = { split: 'Split type', window: 'Window type', floor: 'Floor type', cassette: 'Cassette' }, perUnit = () => MARGIN > 0 && !('job' in RATE);
  const counted = bx => Object.fromEntries([...bx.querySelectorAll('.cnt')].map(i => [i.dataset.kind, Math.max(0, parseInt(i.value, 10) || 0)]));
  const has = r => perUnit() ? Object.entries(r.counts || {}).filter(c => c[1]) : [];
  const full = r => has(r).reduce((t, [k, n]) => t + n * (Number(RATE[k]) || 0), 0) || (has(r).length ? 0 : MARGIN);
  const mine = r => Math.min(full(r), Math.max(0, Number(r.total) || 0)), net = a => a.reduce((t, r) => t + mine(r), 0);
  const split = r => !Number(r.total) ? '' : lines([['Client pays', peso(r.total), 'amt'], ['Pay to service provider', peso(r.total - mine(r)), 'amt'], ['Your margin', peso(mine(r)), 'amt total'], ...has(r).map(([k, n]) => [`${n} x ${KIND[k]}`, peso(RATE[k]) + ' each', 'amt'])])
    + (perUnit() && !has(r).length ? '<p class="err">No number of units yet. Counted as 1 unit for now.</p>' : '') + (r.total <= full(r) ? `<p class="err">This price only covers your ${peso(full(r))} margin. Nothing is left for the service provider.</p>` : '');
  function summary(rows) { // rows: bago hanggang luma
    const now = new Date(), today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }), tom = addDay(today, 1);
    const wait = c => { const h = Math.floor((now - Date.parse(c.replace(' ', 'T') + ':00+08:00')) / 36e5); return h < 1 ? 'just now' : h < 24 ? plural(h, 'hour') + ' ago' : plural(Math.floor(h / 24), 'day') + ' ago'; };
    const at = r => (r.date === today ? 'Today' : r.date === tom ? 'Tomorrow' : day(r.date, SHORT)) + ', ' + r.time;
    const mins = t => { const m = /(\d+):(\d+) (AM|PM)/.exec(t) || [0, 0, 0, 'AM']; return m[1] % 12 * 60 + +m[2] + (m[3] === 'PM' ? 720 : 0); }, bySched = (a, b) => a.date.localeCompare(b.date) || mins(a.time) - mins(b.time);
    const todo = []; // isang gawain lang bawat request: ang pinakauna
    rows.forEach(r => {
      const s = r.status, add = (rank, what, why) => todo.push({ r, rank, what, why });
      if (r.message) add(2, 'Send the ' + r.channel + ' message', 'It is ready. You only need to send it.');
      else if (s === 'Confirmed' && r.proof) add(0, 'Check the payment', peso(r.total) + ', sent ' + r.paidOn);
      else if (s === 'Confirmed' && r.date < today) add(1, 'Close this job', 'It was on ' + day(r.date, SHORT) + '. Paid and done, or no one home?');
      else if (s === 'To confirm') add(3, 'Confirm the schedule', at(r));
      else if (s === 'New') add(4, 'Send the price', 'Asked ' + wait(r.created));
      else if (s === 'Confirmed' && r.date <= tom && !r.jobOrder) add(5, 'Send the Job Order to ' + r.technician, at(r));
      else if (s === 'Rebooking') add(6, 'Agree on a new date', 'No one was home last time');
      else if (s === 'Quoted' && r.validUntil >= today && r.validUntil <= addDay(today, 2)) add(7, 'Follow up on the quotation', peso(r.total) + ', valid until ' + day(r.validUntil, SHORT));
    });
    todo.sort((a, b) => a.rank - b.rank || a.r.created.localeCompare(b.r.created));
    const done = rows.filter(r => r.status === 'Done' && r.doneOn), month = today.slice(0, 7), inMonth = m => done.filter(r => r.doneOn.slice(0, 7) === m), back = n => plusMonths(month + '-01', -n).slice(0, 7);
    const months = [5, 4, 3, 2, 1, 0].map(n => ({ m: back(n), gross: sum(inMonth(back(n))), total: (MARGIN ? net : sum)(inMonth(back(n))), jobs: inMonth(back(n)).length })), first = months.findIndex(x => x.jobs);
    const booked = rows.filter(r => r.status === 'Confirmed'), sched = booked.filter(r => r.date >= today && r.date <= addDay(today, 6)).sort(bySched);
    const recent = rows.filter(r => r.created.slice(0, 10) >= addDay(today, -29)), n = f => recent.filter(f).length;
    const steps = [['Asked for a price', recent.length], ['Got a price', n(r => r.quotedOn)], ['Picked a schedule', n(r => r.date || ['To confirm', 'Confirmed', 'Rebooking', 'Done'].includes(r.status))], ['Job done and paid', n(r => r.status === 'Done')]];
    const map = new Map(); rows.forEach(r => { const k = tail(r.phone); if (!map.has(k)) map.set(k, { key: k, name: r.name, phone: r.phone, address: r.address, email: r.email, rows: [] }); map.get(k).rows.push(r); });
    const clients = [...map.values()].map(c => { // parehong kondisyon ng cleaningDue_ sa Code.gs
      const own = c.rows.filter(r => r.status === 'Done' && r.doneOn), last = c.rows.find(r => r.status !== 'Cancelled');
      const stop = c.rows.some(r => /^stop/i.test(r.reminded)), due = EVERY && !stop && last && last.status === 'Done' && last.doneOn && /cleaning/i.test(last.service) ? plusMonths(last.doneOn.slice(0, 10), EVERY) : '';
      return { ...c, jobs: own.length, paid: sum(own), margin: net(own), last: own.map(r => r.doneOn).sort().pop() || '', due, stop, reminded: last ? last.reminded : '', lastId: last ? last.id : '', lastMsg: last ? last.message : '' };
    });
    return { rows, today, tom, todo, sched, steps, clients, months: first < 0 ? [] : months.slice(first), open: rows.filter(r => r.status === 'Quoted' && r.validUntil >= today).length,
      earned: months[5], before: months[4], collect: sum(booked), collectMine: net(booked), booked: booked.length, repeat: clients.filter(c => c.jobs > 1).length, served: clients.filter(c => c.jobs).length,
      due: clients.filter(c => c.due && c.due <= addDay(today, 30)).sort((a, b) => a.due.localeCompare(b.due)) };
  }
  const more = (list, n, row) => list.map((x, i) => row(x, i >= n)).join(''), moreBtn = (list, n) => list.length > n ? `<button type="button" class="link" data-more="1">Show ${list.length - n} more</button>` : '';
  const CH = [...document.querySelectorAll('#form [name=channel]')].map(i => i.value), SV = [...document.querySelectorAll('#form [name=service]')].map(i => i.value);
  const pickOne = (list, v) => list.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const fields = r => `<div class="two"><label class="field">Name <input name="name" maxlength="80" value="${esc(r.name)}"></label><label class="field">Mobile number <input name="phone" type="tel" inputmode="tel" maxlength="30" placeholder="09XX XXX XXXX" value="${esc(r.phone)}"></label></div>
    <div class="two"><label class="field">Service <select name="service">${pickOne(SV, r.service)}</select></label><label class="field">Send messages by <select name="channel">${pickOne(CH, r.channel || 'Messenger')}</select></label></div>
    <label class="field">Aircon <input name="units" maxlength="500" placeholder="2 x Split type, Inverter (1.5 HP)" value="${esc(r.units)}"></label>
    <label class="field">Address <small>Needed before you confirm the booking</small><input name="address" maxlength="300" value="${esc(r.address)}"></label>
    <label class="field">Email <small>Optional, unless you send by email</small><input name="email" type="email" maxlength="120" value="${esc(r.email)}"></label>
    <label class="field">Notes <small>Optional</small><textarea name="notes" rows="2" maxlength="1000">${esc(r.notes)}</textarea></label>`;
  const tools = (d, p) => `<div class="tools"><details id="add" ${p ? 'open' : ''}><summary>New inquiry</summary><div class="fields" data-form><p>For clients who called, chatted or asked in person. Nothing is sent yet.</p>${fields(p ? { ...p, units: '', notes: '' } : {})}<p class="err" role="alert"></p><button type="button" class="btn" data-do="add">Save and add the price</button></div></details>
    <details><summary>Close a date</summary><div class="fields" data-form><p>Clients cannot pick this date on the website.</p><div class="two"><label class="field">Date <input name="date" type="date" min="${addDay(new Date(Date.now() + 288e5).toISOString().slice(0, 10), 0)}"></label><label class="field">Reason <small>Only you can see this</small><input name="reason" maxlength="80"></label></div><p class="err" role="alert"></p><button type="button" class="btn" data-do="block">Close this date</button></div>
    ${d.blocked.length ? `<ul class="closed">${d.blocked.map(x => `<li data-form><span><b>${day(x.date, SHORT)}</b> ${esc(x.reason)}</span><p class="err" role="alert"></p><button type="button" class="btn small ghost" data-do="unblock" data-date="${esc(x.date)}">Open again</button></li>`).join('')}</ul>` : ''}</details></div>`;
  function dashboard(D, card, note, tools, focus) {
    // Dito na mismo sa dashboard nagagawa ang trabaho: bubukas ang buong request sa ilalim ng bawat linya.
    const fr = focus && D.rows.find(r => r.id === focus), jobs = D.todo.filter(t => t.r.id !== focus);
    if (fr) jobs.unshift(D.todo.find(t => t.r.id === focus) || { r: fr, what: { New: 'Send the price', Quoted: 'Waiting for the client', Confirmed: 'Scheduled', Done: 'Job done', Rebooking: 'Agree on a new date' }[fr.status] || fr.status, why: '' });
    const row = (r, head, cls, on) => `<details class="req ${cls}" data-id="${r.id}" ${on ? 'open' : ''}><summary>${head}<span class="btn small go"><span>Open</span><span>Close</span></span></summary><div class="body">${card(r)}</div></details>`;
    const top = Math.max(1, ...D.months.map(m => m.total)), most = Math.max(1, D.steps[0][1]);
    const groups = [...new Set(D.sched.map(r => r.date))], dayName = x => x === D.today ? 'Today' : x === D.tom ? 'Tomorrow' : day(x, { weekday: 'long' });
    return `<div class="hello"><h1>Dashboard</h1><p>${day(D.today, LONG)} <button type="button" class="link" data-page="home">Refresh</button><button type="button" class="link" data-out="1">Log out</button></p></div>${note}${tools}
      <div class="board"><div>
      <section class="now"><h2>Do now</h2>${jobs.length ? `<ul class="todo">${more(jobs, 5, (t, hide) => `<li ${hide ? 'hidden' : ''}>${row(t.r, `<div><b>${esc(t.what)}</b><span>${esc(t.r.name)}, ${esc(t.r.id)}. ${esc(t.why)}</span></div>`, '', t.r.id === focus)}</li>`)}</ul>${moreBtn(jobs, 5)}` : '<p>Nothing to do right now. New requests will show here.</p>'}</section>
      <section class="o3"><h2>Next 7 days</h2>${groups.length ? groups.map(g => `<h3>${dayName(g)} <span>${day(g, { month: 'short', day: 'numeric' })}</span></h3><ul class="todo">${D.sched.filter(r => r.date === g).map(r => `<li>${row(r, `<b>${esc(r.time)}</b><div><b>${esc(r.name)}</b><span>${esc(r.service)}, ${esc(r.technician)}</span><span>${esc(r.address)}</span></div>`, 'job')}</li>`).join('')}</ul>`).join('') : '<p>No confirmed jobs yet.</p>'}</section>
      <section class="o5"><h2>From request to job</h2><p class="fine">Requests from the last 30 days.</p>${D.steps[0][1] ? `<ol class="bars">${D.steps.map(([l, n]) => `<li><span>${l}</span><b>${n}</b><i style="width:${n / most * 100}%"></i></li>`).join('')}</ol>${D.open ? `<p>${plural(D.open, 'client')} got a price but did not pick a schedule yet. <button type="button" class="link" data-tab="Quoted">See them</button></p>` : ''}` : '<p>No requests in the last 30 days.</p>'}</section>
      </div><div>
      <section class="sums"><h2 class="sr">Money and clients</h2><dl>
        <div class="main"><dt>${MARGIN ? 'Your margin this month' : 'Paid by clients this month'}</dt><dd>${peso(D.earned.total)}</dd><dd>${plural(D.earned.jobs, 'job')} done. Last month: ${peso(D.before.total)}</dd>${MARGIN ? `<dd class="parts"><span>Clients paid <b>${peso(D.earned.gross)}</b></span><span>Service provider <b>${peso(D.earned.gross - D.earned.total)}</b></span></dd>` : ''}</div>
        <div><dt>Still to collect</dt><dd>${peso(D.collect)}</dd><dd>${plural(D.booked, 'scheduled job')}${MARGIN ? '. Your margin: ' + peso(D.collectMine) : ''}</dd></div>
        <div><dt>Repeat clients</dt><dd>${D.repeat}</dd><dd>of ${plural(D.served, 'client')} served</dd></div></dl></section>
      <section class="o4"><h2>Cleaning due</h2><p class="fine">Clients to invite back in the next 30 days.</p>${D.due.length ? `<ul class="plan due">${more(D.due, 6, (c, hide) => `<li ${hide ? 'hidden' : ''}><b>${day(c.due, { month: 'short', day: 'numeric' })}</b><div><button type="button" class="link" data-open="${c.rows.find(r => r.status === 'Done').id}">${esc(c.name)}</button><span>${/^sent/.test(c.reminded) ? 'Reminder sent' : /^due/.test(c.reminded) ? (c.lastMsg ? 'Message is ready to send, see Do now' : 'Not sent yet') : 'Not sent yet'}</span>${tools && !/^sent/.test(c.reminded) && !c.lastMsg ? `<div data-form><p class="err" role="alert"></p><button type="button" class="btn small ghost" data-do="remind" data-id="${c.lastId}">Send reminder</button></div>` : ''}</div></li>`)}</ul>${moreBtn(D.due, 6)}` : `<p>No one is due yet. Clients show here ${EVERY} months after a cleaning.</p>`}</section>
      <section class="o6"><h2>${MARGIN ? 'Your margin by month' : 'Paid by clients, by month'}</h2>${D.months.length ? `<ol class="cols" style="--n:${D.months.length}">${D.months.map(m => `<li><b>${m.total ? peso(Math.round(m.total)) : '₱0'}</b><i style="height:${m.total / top * 150}px"></i><span>${day(m.m + '-01', { month: 'short' })}<small>${plural(m.jobs, 'job')}</small></span></li>`).join('')}</ol>` : '<p>Your first finished job will start this chart.</p>'}</section>
      </div>      </div>`;
  }
  const people = (list, NEW) => list.map(c => `<details class="req"><summary>${esc(c.name)} <span>${c.jobs ? plural(c.jobs, 'job') + ' done, ' + peso(c.paid) : 'No finished job yet'}</span></summary><div class="body">${lines([['Phone', c.phone], ['Email', c.email], ['Address', c.address], ['Total paid', c.jobs ? peso(c.paid) : ''], ['Your margin', MARGIN && c.jobs ? peso(c.margin) : ''], ['Last service', c.last ? day(c.last.slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' }) : ''], ['Next cleaning', c.due ? day(c.due, { month: 'long', day: 'numeric', year: 'numeric' }) : ''], ['Reminders', c.stop ? 'Client asked to stop' : '']])}
      <div class="acts"><a class="btn small" href="tel:+63${c.key}">Call</a>${NEW ? `<button type="button" class="btn small" data-again="${c.key}">New booking</button>` : ''}${c.rows.map(r => `<button type="button" class="btn small ghost" data-open="${r.id}">${esc(r.id)}, ${esc((TABS.find(t => t[0] === r.status) || [0, r.status])[1])}</button>`).join('')}</div>${NEW && c.jobs ? `<div data-form><p class="err" role="alert"></p><button type="button" class="link" data-do="stop" data-phone="${c.key}" data-on="${c.stop ? '' : 1}">${c.stop ? 'Turn cleaning reminders on again' : 'Stop cleaning reminders'}</button></div>` : ''}</div></details>`).join('') || '<p>No client found.</p>';
  async function copy(b, text) {
    const old = b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Cannot copy, please select it'; }
    setTimeout(() => { b.textContent = old; }, 1800);
  }
  // Kopyahin muna, saka hayaang bumukas ang app.
  view.addEventListener('click', e => { const a = e.target.closest('[data-copynow]'); if (a) copy(a, a.dataset.copynow); });
  view.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b, b.dataset.copy.replace(/\s/g, '')); });

  async function remindPage(id, token) { // galing sa button sa email ng admin
    show('<h1>Sending the reminder…</h1>');
    try { const r = await api({ action: 'remind.send', id, token }); show(`<h1>${r.already ? 'Already sent' : 'Reminder sent'}</h1><p>${r.already ? 'You already emailed the cleaning reminder to' : 'We emailed the cleaning reminder to'} <b>${esc(r.name)}</b>.</p><a class="btn ghost" href="#admin">Open Admin</a>`); }
    catch (x) { show(`<h1>The reminder was not sent</h1><p>${esc(x.message)}</p><a class="btn ghost" href="#admin">Open Admin</a>`); }
  }
  function route() {
    const h = location.hash.slice(1), m = /^quote-(AC\d+)-([0-9a-f]+)$/.exec(h);
    const rem = /^remind-(AC\d+)-([0-9a-f]+)$/.exec(h); if (rem) return remindPage(rem[1], rem[2]);
    view.onclick = view.oninput = null;
    if (m) return quotePage(m[1], m[2]);
    if (h === 'admin') { tab = page = ''; return admin(); }
    if (h === 'check') return checkPage();
    if (h === 'thanks') { let r = null; try { r = JSON.parse(sessionStorage.getItem('aircon-thanks')); } catch {} if (r && r.id) return thanksPage(r); }
    const was = home.hidden; home.hidden = $('cta').hidden = false; view.hidden = true; document.title = TITLE; view.innerHTML = '';
    if (was) { const t = h && h !== 'home' && $(h); t ? t.scrollIntoView() : scrollTo({ top: 0, behavior: 'instant' }); }
  }
  addEventListener('hashchange', route);
  route();
})();
