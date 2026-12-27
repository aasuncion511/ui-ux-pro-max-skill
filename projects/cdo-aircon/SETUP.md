# Setup: aircon booking site

Libre lahat ng gamit dito maliban sa domain: Google Sheet, Apps Script, Gmail, Drive, Google Calendar.

## 1. Backend (mga 10 minuto)
1. Gumawa ng bagong Google Sheet gamit ang Google account ng negosyo. Doon manggagaling ang emails at doon papasok ang calendar.
2. **Extensions > Apps Script**. Burahin ang laman at i-paste ang buong `backend/Code.gs`.
3. Sa taas ng file, ayusin ang `SETTINGS`: `SITE_URL` (may `/` sa dulo), `PAY_METHODS` (GCash o bangko), oras, araw na sarado, ilang team.
4. Sa Project Settings, gawing **Asia/Manila** ang time zone.
5. Piliin ang function na `setup`, pindutin ang **Run**, at payagan ang permissions. Kopyahin ang **ADMIN PASSCODE** sa Execution log. Huwag itong ibahagi.
6. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Kopyahin ang URL na nagtatapos sa `/exec`.

Kapag may binago sa `Code.gs`: **Deploy > Manage deployments > Edit > New version**. Kung hindi, luma pa rin ang gagana.

## 2. Website
1. Sa `site/config.js`, i-paste ang `/exec` URL sa `API_URL`. Ilagay ang phone at Messenger link.
2. I-upload ang laman ng `site/` sa hosting mo. Huwag isama ang `test/`.
3. Kung iba ang pangalan ng negosyo: palitan sa `config.js`, sa `SETTINGS`, at sa `<title>` ng `index.html`.

## 3. Test bago i-launch
Gumawa ng sariling request gamit ang ibang email. Tapusin ang buong flow: quotation, upload, confirm. Tingnan kung dumating ang emails (pati Spam) at kung lumabas sa Google Calendar.

## Araw-araw
| Nangyari | Gagawin |
|---|---|
| May email na NEW REQUEST | Buksan ang `SITE/#admin`, tanungin ang technician kung kailangan, ilagay ang presyo, i-email ang quotation |
| May email na PAYMENT SENT | Tingnan sa GCash o bank app kung pumasok ang pera, ilagay ang pangalan ng technician (required, makikita ng customer), i-confirm (puwedeng ilipat ang oras) |
| Confirmed na | Kopyahin ang job details at ipadala sa technician |
| Walang team sa isang araw | Ilagay ang petsa sa tab na **Blocked dates** (YYYY-MM-DD) |

Huwag baguhin ang ayos ng columns sa tab na **Requests**.

## Limits
- Mga 100 email recipients bawat araw sa libreng Gmail. Bawat booking ay mga 5 email.
- Isang booking = isang slot. Kung maraming aircon, i-block o ilipat ang kasunod na oras.
- Hindi awtomatikong naie-email ang customer kapag nag-cancel. Manual din ang refund.

## Para sa developer
`node --test test/backend.test.js` at `node test/build-preview.js <folder>`
