/* Pekeng Google services: para sa preview (browser) at sa tests (node). HINDI ito ina-upload sa totoong site. */
function makeGas(source, opts) {
  opts = opts || {};
  const clock = opts.now || (() => Date.now());
  const store = { sheets: {}, props: {}, mails: [], events: {}, files: {}, ticks: {}, toasts: [], triggers: [], n: 0 };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock()); } }
  const sheet = name => {
    const g = store.sheets[name];
    return {
      getName: () => name, getMaxRows: () => 1000, setFrozenRows() {}, getLastRow: () => g.length, deleteRow: n => { g.splice(n - 1, 1); },
      getDataRange: () => ({ getDisplayValues: () => g.map(r => r.slice()) }),
      getRange: (row, col) => { const a = { getSheet: () => sheet(name), getRow: () => row, getColumn: () => col, insertCheckboxes: () => a, setValue: v => { (store.ticks[name] = store.ticks[name] || {})[row] = v; return a; }, setNumberFormat: () => a, setFontWeight: () => a, setValues: v => {
        g[row - 1] = v[0].map(x => { if (/^=/.test(x)) throw new Error('formula written: ' + x); return x.replace(/^'/, ''); }); return a; } }; return a; }
    };
  };
  const ss = { getId: () => 'SS', getSheetByName: n => store.sheets[n] ? sheet(n) : null, toast: t => store.toasts.push(t), insertSheet: n => (store.sheets[n] = [], sheet(n)) };
  const fmt = (d, tz, f) => {
    const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(d).forEach(x => p[x.type] = x.value);
    const mon = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short' }).format(d);
    return { 'yyyy-MM-dd': `${p.year}-${p.month}-${p.day}`, 'yyyy-MM-dd HH:mm': `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`, 'EEE, MMM d, yyyy': `${p.weekday}, ${mon} ${+p.day}, ${p.year}` }[f];
  };
  const env = {
    Date: FakeDate, console: opts.console || console, Logger: { log() {} },
    SpreadsheetApp: { getActive: () => ss, openById: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => store.props[k] ?? null, setProperty: (k, v) => { store.props[k] = v; } }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: f => { store.triggers.push(f); const t = new Proxy({}, { get: () => () => t }); return t; } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => { const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); return h.replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'); },
      base64Decode: s => s, base64Encode: s => s, newBlob: (data, type, name) => ({ data, type, name }), formatDate: fmt,
      parseDate: s => { const m = /^(\S+) (\d+):(\d+) (AM|PM)$/.exec(s); const h = m[2] % 12 + (m[4] === 'PM' ? 12 : 0); return new Date(`${m[1]}T${String(h).padStart(2, '0')}:${m[3]}:00+08:00`); }
    },
    DriveApp: { createFolder: () => ({ getId: () => 'F' }), getFolderById: () => ({ createFile: b => { const u = 'https://drive.google.com/file/d/' + b.name.replace(/\W/g, '-') + '/view'; store.files[u] = `data:${b.type};base64,${b.data}`; return { getUrl: () => u }; } }), getFileById: id => ({ getBlob: () => { const [, t, x] = /^data:(.*?);base64,(.*)$/.exec(store.files['https://drive.google.com/file/d/' + id + '/view']); return { getContentType: () => t, getBytes: () => x }; } }) },
    CalendarApp: { getDefaultCalendar: () => ({
      createEvent: (title, start, end, o) => { const id = 'E' + (++store.n); store.events[id] = { title, start, end, ...o }; return { getId: () => id }; },
      getEventById: id => store.events[id] ? { deleteEvent: () => { delete store.events[id]; } } : null }) },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: m => { if (opts.failMail && opts.failMail(m)) throw new Error('mail failed'); store.mails.push(m); opts.onMail && opts.onMail(m); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'admin@example.com' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) }
  };
  const mod = new Function(...Object.keys(env), source + '\n;return {doPost,remindTomorrow,jobDoneTick,TICK,sheet:req_,setup,SETTINGS,schedule_,clear:function(){cache_=null}};')(...Object.values(env));
  Object.assign(mod.SETTINGS, opts.settings || {});
  mod.setup();
  const tick = (row, value = 'TRUE', col = mod.TICK) => { mod.clear(); mod.jobDoneTick({ value, range: mod.sheet().getRange(row, col) }); };
  return { store, tick, remind: () => { mod.clear(); mod.remindTomorrow(); }, settings: mod.SETTINGS, call: b => { mod.clear(); return JSON.parse(mod.doPost({ postData: { contents: JSON.stringify(b) } }).text); }, schedule: () => { mod.clear(); return mod.schedule_(); } };
}
if (typeof module !== 'undefined') module.exports = makeGas;
