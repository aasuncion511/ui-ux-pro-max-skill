// node test/build-preview.js <out-dir>  : preview na gumagana nang walang Google account (totoong Code.gs, pekeng Google services)
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), out = process.argv[2];
if (!out) throw new Error('out dir?');
fs.cpSync(path.join(root, 'site'), out, { recursive: true });
const src = fs.readFileSync(path.join(root, 'backend/Code.gs'), 'utf8'), shim = fs.readFileSync(path.join(__dirname, 'gas-shim.js'), 'utf8');
fs.writeFileSync(path.join(out, 'demo.js'), shim + '\nconst DEMO_SRC = ' + JSON.stringify(src) + ';\n' + fs.readFileSync(path.join(__dirname, 'demo-ui.js'), 'utf8'));
let h = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
h = h.replace('</title>', '</title>\n<meta name="claude:search" content="Preview of a household aircon cleaning and repair website for Cagayan de Oro. A visitor requests a quotation by aircon type or photo, picks a date on a calendar, and pays after the service. Includes the owner admin screen and a sample email inbox. Photo-led booking site.">')
  .replace('<script src="app.js">', '<script src="demo.js"></script>\n<script src="app.js">');
fs.writeFileSync(path.join(out, 'index.html'), h);
// Optional: node test/build-preview.js <out> <private.json>  {"config":{...},"pay":[...]}. Huwag i-commit ang file na iyon: public ang repo.
if (process.argv[3]) { const v = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); fs.appendFileSync(path.join(out, 'config.js'), `Object.assign(window.CONFIG, ${JSON.stringify(v.config)});\nwindow.DEMO_PAY = ${JSON.stringify(v.pay)};\nwindow.DEMO_MARGIN = ${JSON.stringify(v.margin || null)};\n`); }
