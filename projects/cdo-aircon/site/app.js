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
    if (!C.API_URL) throw new Error('Hindi pa nakakonekta ang booking system. Ilagay ang API_URL sa config.js.');
    let r;
    try { r = await (await fetch(C.API_URL, { method: 'POST', body: JSON.stringify(body) })).json(); }
    catch { throw new Error('Hindi makakonekta. Tingnan ang internet mo at subukan ulit.'); }
    return done(r);
  }
  function done(r) { if (r.ok) return r.data; const e = new Error(r.error); e.code = r.code; throw e; }

  async function busy(btn, label, fn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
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
    } catch { throw new Error('Hindi mabuksan ang "' + file.name + '". Subukan ang screenshot o JPG.'); }
    finally { URL.revokeObjectURL(url); }
  }

  // ---------- home ----------
  document.querySelectorAll('[data-biz]').forEach(e => e.textContent = C.BUSINESS);
  document.title = C.BUSINESS + ' | Aircon cleaning at repair sa Cagayan de Oro';
  $('contacts').innerHTML = [
    C.PHONE && `<a href="tel:${esc(C.PHONE.replace(/[^\d+]/g, ''))}">${esc(C.PHONE)}</a>`,
    C.MESSENGER && `<a href="${esc(C.MESSENGER)}">Messenger</a>`,
    C.EMAIL && `<a href="mailto:${esc(C.EMAIL)}">${esc(C.EMAIL)}</a>`].filter(Boolean).join('');

  const S = 'fill="#fff" stroke="#0d2c3a" stroke-width="3" stroke-linejoin="round"', L = 'fill="none" stroke="#0d2c3a" stroke-width="2.5" stroke-linecap="round"', A = 'fill="none" stroke="#3a9cc0" stroke-width="3" stroke-linecap="round"';
  const TYPES = [
    ['window', 'Window type', 'Isang kahon sa dingding', `<rect x="22" y="14" width="96" height="66" rx="5" ${S}/><path d="M32 26H84M32 36H84M32 46H84M32 56H84M32 66H84" ${L}/><path d="M92 14V80" ${L}/><circle cx="105" cy="34" r="6" ${L}/><circle cx="105" cy="56" r="6" ${L}/>`],
    ['split', 'Split type', 'Mahaba, may unit sa labas', `<rect x="8" y="10" width="124" height="34" rx="7" ${S}/><path d="M18 34H122" ${L}/><path d="M36 54q-4 8-12 11M70 54v13M104 54q4 8 12 11" ${A}/><rect x="88" y="0" width="0" height="0"/>`],
    ['floor', 'Floor type', 'Nakatayo sa sahig', `<rect x="44" y="4" width="52" height="86" rx="6" ${S}/><path d="M52 16H88M52 24H88M52 32H88" ${L}/><path d="M44 42H96M56 76H84" ${L}/><circle cx="70" cy="54" r="4" ${L}/>`],
    ['cassette', 'Cassette', 'Parisukat sa kisame', `<path d="M6 22H134" ${L}/><path d="M36 22H104L124 58H16Z" ${S}/><path d="M50 32H90L100 48H40Z" ${L}/><path d="M34 68q-4 8-12 11M70 68v13M106 68q4 8 12 11" ${A}/>`]
  ];
  const qty = {}; let photos = [];
  const drawTypes = () => {
    $('types').innerHTML = TYPES.map(([k, n, d, svg]) => { const q = qty[k] || 0, p = C.FROM_PRICE[k];
      return `<div class="type ${q ? 'on' : ''}"><button type="button" data-add="${k}" aria-pressed="${!!q}"><svg viewBox="0 0 140 92" aria-hidden="true">${svg}</svg><b>${n}</b><small>${d}</small>${p ? `<small>Mula ${peso(p)}</small>` : ''}</button>
      <div class="qty"><button type="button" data-q="${k}" data-d="-1" aria-label="Bawasan ang ${n}" ${q ? '' : 'disabled'}>−</button><span aria-live="polite">${q}</span><button type="button" data-q="${k}" data-d="1" aria-label="Dagdagan ang ${n}">+</button></div></div>`; }).join('');
  };
  drawTypes();
  $('types').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const sel = b.dataset.add ? `[data-add=${b.dataset.add}]` : `[data-q=${b.dataset.q}][data-d="${b.dataset.d}"]`;
    if (b.dataset.add) qty[b.dataset.add] = qty[b.dataset.add] ? 0 : 1;
    else qty[b.dataset.q] = Math.max(0, Math.min(20, (qty[b.dataset.q] || 0) + Number(b.dataset.d)));
    drawTypes(); $('formerr').textContent = ''; const n = $('types').querySelector(sel); (n.disabled ? n.closest('.type').firstElementChild : n).focus();
  });
  const service = () => document.querySelector('[name=service]:checked').value;
  $('service').addEventListener('change', () => { $('issues').hidden = service() === 'Cleaning'; });

  const drawThumbs = () => { $('thumbs').innerHTML = photos.map((p, i) => `<div class="thumb"><img src="${p}" alt="Picture ${i + 1} ng aircon"><button type="button" data-x="${i}" aria-label="Alisin ang picture ${i + 1}">Alisin</button></div>`).join('');
    $('photos').closest('.drop').hidden = photos.length >= 3; };
  $('thumbs').addEventListener('click', e => { const x = e.target.dataset.x; if (x != null) { photos.splice(x, 1); drawThumbs(); } });
  $('photos').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; $('formerr').textContent = '';
    for (const f of files.slice(0, 3 - photos.length)) { try { photos.push(await shrink(f)); } catch (x) { $('formerr').textContent = x.message; } }
    drawThumbs();
  });

  function check() {
    const bad = [];
    const need = (id, ok, msg) => { $(id).setAttribute('aria-invalid', !ok); if (!ok) bad.push([$(id), msg]); };
    const units = TYPES.filter(t => qty[t[0]]);
    if (!units.length && !photos.length) bad.push([$('types').querySelector('button'), 'Piliin ang klase ng aircon o magdagdag ng picture.']);
    need('name', $('name').value.trim(), 'Ilagay ang pangalan mo.');
    need('phone', $('phone').value.replace(/\D/g, '').length >= 10, 'Ilagay ang buong mobile number.');
    need('email', /^\S+@\S+\.\S+$/.test($('email').value.trim()), 'Ilagay ang tamang email. Dito darating ang quotation.');
    need('address', $('address').value.trim(), 'Ilagay ang address kung saan pupunta ang team.');
    return bad;
  }
  $('form').addEventListener('input', e => { if (e.target.value) e.target.removeAttribute('aria-invalid'); });
  $('form').addEventListener('submit', async e => {
    e.preventDefault(); const bad = check(), err = $('formerr');
    err.textContent = bad.length ? bad.map(b => b[1]).join(' ') : '';
    if (bad.length) { bad[0][0].focus(); return; }
    const brand = $('brand').value.trim(), issues = service() === 'Cleaning' ? [] : [...document.querySelectorAll('[name=issue]:checked')].map(i => i.value);
    const units = TYPES.filter(t => qty[t[0]]).map(t => qty[t[0]] + ' x ' + t[1]).join(', ') + (brand ? ' (' + brand + ')' : '');
    try {
      const r = await busy($('send'), 'Ipinapadala…', () => api({ action: 'request', service: service(), units: units.trim(), photos,
        notes: [issues.join(', '), $('notes').value.trim()].filter(Boolean).join('. '), name: $('name').value, phone: $('phone').value, email: $('email').value, address: $('address').value, website: $('website').value }));
      $('form').reset(); for (const k in qty) delete qty[k]; photos = []; drawTypes(); drawThumbs(); $('issues').hidden = true;
      show(`<h1>Natanggap namin ang request mo</h1><p>Request number: <b>${esc(r.id)}</b></p>
        <p>Ie-email namin ang quotation sa <b>${esc(r.email)}</b>. Kung wala sa inbox, tingnan din ang Spam o Promotions.</p>
        <p class="note">Wala ka pang kailangang bayaran. Magbabayad ka lang kapag okay sa iyo ang quotation.</p><a class="btn ghost" href="#home">Bumalik sa simula</a>`);
      history.replaceState(null, '', '#salamat');
    } catch (x) { err.textContent = x.message; }
  });

  // ---------- views ----------
  function show(html, big) {
    home.hidden = true; view.hidden = false;
    view.innerHTML = `<div class="sheet ${big ? 'big' : ''}">${html}</div>`;
    const h = view.querySelector('h1'); if (h) { h.style.fontSize = 'clamp(2.1rem,5vw,3rem)'; h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); }
    scrollTo({ top: 0, behavior: 'instant' });
  }
  const lines = rows => `<dl class="lines">${rows.filter(r => r[1]).map(([a, b, c]) => `<div class="${c || ''}"><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
  const quoteLines = q => lines([...q.items.map(i => [i.label, peso(i.amount)]), ['Total', peso(q.total), 'total']]);

  async function quotePage(id, token) {
    show('<p>Binubuksan ang quotation…</p>');
    let q; try { q = await api({ action: 'quote.get', id, token }); }
    catch (x) { return show(`<h1>Hindi mabuksan ang quotation</h1><p>${esc(x.message)}</p><a class="btn ghost" href="#home">Bumalik sa simula</a>`); }
    const sched = q.date ? day(q.date, LONG) + ', ' + q.time : '', info = lines([['Request', q.id], ['Service', q.service], ['Aircon', q.units], ['Address', q.address], ['Schedule', sched]]);
    const simple = { 'New': ['Ginagawa pa ang quotation mo', 'Ie-email namin kapag handa na.'],
      'For verification': ['Natanggap namin ang bayad mo', 'Iche-check namin ang bayad at ang availability ng team. Hintayin ang confirmation email bago ituring na final ang schedule.'],
      'Confirmed': ['Confirmed na ang schedule mo', 'Pupunta ang team sa oras na nasa ibaba.'],
      'Done': ['Tapos na ang service', 'Salamat sa tiwala. Kung may napansin ka pagkatapos ng service, mag-reply lang sa email namin.'],
      'Cancelled': ['Cancelled na ang request na ito', 'Kung kailangan mo pa ng service, gumawa ng bagong request.'] }[q.status];
    if (simple) return show(`<h1>${simple[0]}</h1><p>${simple[1]}</p>${info}${q.items.length ? quoteLines(q) : ''}`);
    if (q.expired) return show(`<h1>Expired na ang quotation na ito</h1><p>Valid lang ito hanggang ${day(q.validUntil, LONG)}. Gumawa ng bagong request para makuha ang updated na presyo.</p><a class="btn" href="#request">Mag-request ulit</a>`);

    let proof = '', date = '', time = '';
    const days = q.schedule.days, late = days.length > 2;
    show(`<div><h1>Quotation para kay ${esc(q.name)}</h1></div>
      <section>${info}${quoteLines(q)}${q.note ? `<p class="note">${esc(q.note)}</p>` : ''}<p class="fine">Valid hanggang ${day(q.validUntil, LONG)}.</p></section>
      <section><h2>Magbayad</h2><p>Kung okay sa iyo ang presyo, ipadala ang bayad dito.</p>
        <div class="pay"><span>${q.payNow < q.total ? 'Bayaran ngayon' : 'Babayaran'}</span><strong>${peso(q.payNow)}</strong>${q.payNow < q.total ? `<span>Balance pagkatapos ng service: ${peso(q.total - q.payNow)}</span>` : ''}
        ${q.payMethods.map(m => `<div class="acct"><span>${esc(m.name)}<b>${esc(m.number)}</b>${esc(m.holder)}</span><button type="button" class="btn small ghost" data-copy="${esc(m.number)}">Kopyahin ang number</button></div>`).join('')}</div>
        <div class="photos"><div id="pthumb"></div><label class="drop"><input type="file" id="proof" accept="image/*"><span id="plabel">I-upload ang proof of payment (screenshot o picture)</span></label></div>
        <label class="field">Reference number <small>Nasa resibo ng GCash o bangko</small><input id="payref" maxlength="60" autocomplete="off"></label></section>
      <section><h2>Pumili ng schedule</h2><p>${late ? 'Puno na ang susunod na 2 araw. Ito ang pinakamaagang bakante.' : 'Ito ang mga bukas na araw sa loob ng 2 araw ng trabaho mula sa bayad mo.'}</p>
        <div class="cal" id="cal"></div><div class="pick times" id="times" role="group" aria-label="Oras"></div></section>
      <section><p class="err" id="payerr" role="alert"></p><button class="btn wide" id="paybtn">Ipadala ang bayad at i-book</button><p class="fine">Iche-check muna namin ang bayad. Makakatanggap ka ng confirmation email.</p></section>`);

    const drawCal = () => {
      const t0 = q.schedule.today, start = addDay(t0, -new Date(t0 + 'T00:00:00Z').getUTCDay()), last = days[days.length - 1]?.date || t0;
      let h = ['Lin', 'Lun', 'Mar', 'Miy', 'Huw', 'Biy', 'Sab'].map(d => `<small>${d}</small>`).join('');
      for (let i = 0; i % 7 || addDay(start, i) <= last || i < 7; i++) {
        const d = addDay(start, i), o = days.find(x => x.date === d), free = o && o.times.some(t => t.open), first = !i || d.endsWith('-01');
        h += `<button type="button" data-d="${d}" aria-pressed="${d === date}" aria-label="${day(d, LONG)}${free ? '' : ', hindi available'}" ${free ? '' : 'disabled'}>${+d.slice(8)}<i>${o && !free ? 'Puno' : d === t0 ? 'Ngayon' : first || free ? day(d, { month: 'short' }) : ''}</i></button>`;
      }
      $('cal').innerHTML = h;
      $('times').innerHTML = date ? days.find(x => x.date === date).times.map(t => `<label><input type="radio" name="time" value="${t.time}" ${t.time === time ? 'checked' : ''} ${t.open ? '' : 'disabled'}><span>${t.time}${t.open ? '' : ' (hindi available)'}</span></label>`).join('') : '';
    };
    const auto = days.find(d => d.times.some(t => t.open)); if (auto) date = auto.date;
    drawCal();
    $('cal').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; date = b.dataset.d; time = ''; drawCal(); $('cal').querySelector(`[data-d="${date}"]`).focus(); };
    $('times').onchange = e => { time = e.target.value; };
    $('proof').onchange = async e => {
      try { proof = await shrink(e.target.files[0]); $('payerr').textContent = ''; $('pthumb').innerHTML = `<div class="thumb"><img src="${proof}" alt="Proof of payment"></div>`; $('plabel').textContent = 'Palitan ang picture'; }
      catch (x) { $('payerr').textContent = x.message; }
    };
    $('paybtn').onclick = async e => {
      const miss = [!proof && 'I-upload ang proof of payment.', !(date && time) && 'Pumili ng araw at oras.'].filter(Boolean);
      $('payerr').textContent = miss.join(' '); if (miss.length) return;
      try { await busy(e.target, 'Ipinapadala…', () => api({ action: 'quote.pay', id, token, proof, payRef: $('payref').value, date, time })); quotePage(id, token); }
      catch (x) {
        if (x.code === 'stale') return quotePage(id, token);
        if (x.code === 'slot') { // huwag burahin ang proof; i-refresh lang ang calendar
          const f = await api({ action: 'quote.get', id, token }).catch(() => null);
          if (f && f.schedule) { days.splice(0, days.length, ...f.schedule.days); time = ''; if (!days.some(d => d.date === date && d.times.some(t => t.open))) date = days.find(d => d.times.some(t => t.open))?.date || ''; drawCal(); }
        }
        $('payerr').textContent = x.message;
      }
    };
  }

  // ---------- admin ----------
  const KEY = 'aircon-admin'; let key = ''; try { key = localStorage.getItem(KEY) || ''; } catch {}
  let tab = '';
  const TABS = [['New', 'Bago'], ['Quoted', 'Naghihintay ng bayad'], ['For verification', 'I-check ang bayad'], ['Confirmed', 'Naka-schedule'], ['Done', 'Tapos'], ['Cancelled', 'Cancelled']];
  function login(msg) {
    show(`<h1>Admin</h1><form id="login" style="padding:0;gap:16px"><label class="field">Passcode <input id="passcode" type="password" autocomplete="current-password"></label><p class="err" role="alert">${esc(msg || '')}</p><button class="btn">Pumasok</button></form>`);
    $('login').onsubmit = e => { e.preventDefault(); key = $('passcode').value.trim(); admin(); };
  }
  async function admin(flash) {
    if (window.DEMO) key = window.DEMO.key;
    if (!key) return login();
    if (view.hidden || !$('list')) show('<p>Binubuksan…</p>', true);
    let d; try { d = await api({ action: 'admin.list', key }); } catch (x) { if (x.code === 'auth') { key = ''; try { localStorage.removeItem(KEY); } catch {} } return login(x.message); }
    try { if (!window.DEMO) localStorage.setItem(KEY, key); } catch {}
    const count = s => d.rows.filter(r => r.status === s).length;
    if (!tab || flash) tab = ['For verification', 'New', 'Quoted', 'Confirmed'].find(count) || 'New';
    const file = (u, label) => window.DEMO ? `<img src="${esc(window.DEMO.file(u))}" alt="${label}">` : `<a href="${esc(u)}" target="_blank" rel="noopener">Buksan ang ${label}</a>`;
    const paint = () => {
      const list = d.rows.filter(r => r.status === tab);
      show(`<h1>Mga request</h1>${flash ? `<p class="note" role="status">${esc(flash)}</p>` : ''}
        <div class="tabs">${TABS.map(([s, l]) => `<button type="button" data-tab="${s}" aria-pressed="${s === tab}">${l} (${count(s)})</button>`).join('')}</div>
        <div id="list">${list.map((r, i) => `<details class="req" data-id="${r.id}" ${i ? '' : 'open'}><summary>${esc(r.name)} <span>${esc(r.id)}, ${esc(r.service)}${r.date ? ', ' + day(r.date, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' + esc(r.time) : ''}</span></summary><div class="body">${card(r)}</div></details>`).join('') || '<p>Walang request dito.</p>'}</div>`, true);
    };
    const itemRow = (l, a) => `<div class="item"><input class="il" aria-label="Item" maxlength="120" value="${esc(l)}" placeholder="Item"><input class="ia" aria-label="Presyo" inputmode="decimal" value="${esc(a)}" placeholder="₱"></div>`;
    const card = r => {
      let h = lines([['Aircon', r.units || 'Tingnan ang picture'], ['Notes', r.notes], ['Phone', r.phone], ['Email', r.email], ['Address', r.address], ['Natanggap', r.created], ['Technician', r.technician]]);
      if (r.photos) h += `<div class="shots">${r.photos.split('\n').map((u, i) => file(u, 'picture ' + (i + 1))).join('')}</div>`;
      if (r.status === 'New' || r.status === 'Quoted') h += `<div><h3>${r.status === 'New' ? 'Gumawa ng quotation' : 'Palitan ang quotation'}</h3></div>
        <div class="items">${(r.items.length ? r.items : [{ label: r.service + (r.units ? ': ' + r.units : ''), amount: '' }]).map(i => itemRow(i.label, i.amount)).join('')}</div>
        <button type="button" class="link" data-act="additem">Magdagdag ng item</button>
        <label class="field">Note sa customer <small>Hindi kailangan</small><textarea class="qn" rows="2" maxlength="600">${esc(r.quoteNote)}</textarea></label>`;
      else if (r.items.length) h += quoteLines(r);
      if (r.status === 'For verification') h += `<div class="pay"><span>Dapat pumasok sa account</span><strong>${peso(r.payNow)}</strong><span>Reference: ${esc(r.payRef || 'walang nilagay')}</span></div>
        <div class="shots">${file(r.proof, 'proof of payment')}</div>
        <p class="note">Buksan muna ang GCash o bank app at siguraduhing pumasok ang pera. Madaling i-edit ang screenshot.</p>
        <div class="two"><label class="field">Petsa <input type="date" class="cd" value="${r.date}"></label><label class="field">Oras <select class="ct">${d.slots.map(s => `<option ${s === r.time ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
        <label class="field">Technician o team <input class="tech" maxlength="80" placeholder="Sino ang pupunta?"></label>`;
      h += '<p class="err" role="alert"></p><div class="acts">';
      if (r.status === 'New' || r.status === 'Quoted') h += `<button type="button" class="btn" data-act="quote">I-email ang quotation</button>`;
      if (r.status === 'For verification') h += `<button type="button" class="btn" data-act="confirm">I-confirm ang booking</button><button type="button" class="btn bad" data-act="reject" data-sure>May problema sa bayad</button>`;
      if (r.status === 'Confirmed') h += `<button type="button" class="btn" data-act="done">Tapos na ang trabaho</button><button type="button" class="btn ghost" data-act="copyjob">Kopyahin ang job details</button>`;
      if (r.status !== 'Done' && r.status !== 'Cancelled') h += `<button type="button" class="btn bad" data-act="cancel" data-sure>I-cancel</button>`;
      return h + '</div>';
    };
    paint();
    view.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; flash = ''; paint(); view.querySelector(`[data-tab="${tab}"]`).focus(); return; }
      const act = b.dataset.act; if (!act) return;
      const box = b.closest('.req'), r = d.rows.find(x => x.id === box.dataset.id), q = s => box.querySelector(s), err = q('.err');
      if (act === 'additem') { q('.items').insertAdjacentHTML('beforeend', itemRow('', '')); q('.items').lastElementChild.firstElementChild.focus(); return; }
      if (act === 'copyjob') return copy(b, `JOB ${r.id}\n${day(r.date, LONG)}, ${r.time}\n${r.service}: ${r.units}\n${r.notes}\n${r.name}, ${r.phone}\n${r.address}`);
      if ('sure' in b.dataset && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Sigurado? Pindutin ulit'; return; }
      const p = { action: 'admin.' + act, key, id: r.id };
      if (act === 'quote') { p.note = q('.qn').value; p.items = [...box.querySelectorAll('.item')].map(x => ({ label: x.querySelector('.il').value, amount: parseFloat(x.querySelector('.ia').value.replace(/[₱,\s]/g, '')) })).filter(i => i.label.trim() || i.amount);
        if (!p.items.length || p.items.some(i => !i.label.trim() || !isFinite(i.amount))) { err.textContent = 'Lagyan ng pangalan at presyo ang bawat item.'; return; } }
      if (act === 'confirm') { p.date = q('.cd').value; p.time = q('.ct').value; p.technician = q('.tech').value; }
      try {
        const res = await busy(b, 'Sandali…', () => api(p));
        await admin(res.warning || { quote: 'Naipadala ang quotation kay ' + r.name + '.', confirm: 'Confirmed. Nasa Google Calendar na at na-email na ang customer.', reject: 'Na-email ang customer para i-upload ulit ang bayad.', done: 'Markado nang tapos.', cancel: 'Cancelled na. Hindi awtomatikong na-email ang customer.' }[act]);
      } catch (x) { err.textContent = x.message; }
    };
  }
  async function copy(b, text) {
    const old = b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Nakopya na'; } catch { b.textContent = 'Hindi makopya, i-select na lang'; }
    setTimeout(() => { b.textContent = old; }, 1800);
  }
  view.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b, b.dataset.copy.replace(/\s/g, '')); });

  function route() {
    const h = location.hash.slice(1), m = /^quote-(AC\d+)-([0-9a-f]+)$/.exec(h);
    view.onclick = null;
    if (m) return quotePage(m[1], m[2]);
    if (h === 'admin') { tab = ''; return admin(); }
    if (h === 'salamat' && !view.hidden) return;
    const was = home.hidden; home.hidden = false; view.hidden = true; view.innerHTML = '';
    if (was) { const t = h && h !== 'home' && $(h); t ? t.scrollIntoView() : scrollTo({ top: 0, behavior: 'instant' }); }
  }
  addEventListener('hashchange', route);
  route();
})();
