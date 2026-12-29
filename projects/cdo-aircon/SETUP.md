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
1. Sa `site/config.js`, i-paste ang `/exec` URL sa `API_URL`. Ilagay ang phone at Messenger link. Kapag walang Messenger link, hindi lalabas ang Messenger sa form.
2. I-upload ang laman ng `site/` sa hosting mo. Huwag isama ang `test/`.
3. Kung iba ang pangalan ng negosyo: palitan sa `config.js`, sa `SETTINGS`, at sa `<title>` ng `index.html`.

## 3. Test bago i-launch
Gumawa ng sariling request gamit ang ibang email. Tapusin ang buong flow: quotation, upload, confirm. Tingnan kung dumating ang emails (pati Spam) at kung lumabas sa Google Calendar.

## Araw-araw
| Nangyari | Gagawin |
|---|---|
| May email na NEW REQUEST | Buksan ang `SITE/#admin`, tanungin ang technician kung kailangan, ilagay ang presyo, gawin ang message. Email: automatic. Messenger, Viber, SMS: pindutin ang button, i-send, tapos **Mark as sent** |
| May email na PAYMENT SENT | Tingnan sa GCash o bank app kung pumasok ang pera, ilagay ang pangalan ng technician (required, makikita ng customer), i-confirm (puwedeng ilipat ang oras), at i-send ang confirmation |
| Confirmed na | Kopyahin ang job details at ipadala sa technician |
| Nagpalipat ng schedule | Sa **Scheduled**, buksan ang **Change schedule or technician**, i-save, at i-send ang bagong message. Isang beses lang ayon sa website |
| May dagdag na sira | Magpagawa ng bagong request at mag-send ng bagong quotation. Huwag simulan hangga't hindi pumapayag ang customer |
| Tapos na ang service | Tingnan kung pumasok ang balance sa GCash, saka pindutin ang **Balance received, mark as done** |
| Walang tao sa bahay | Hihintayin ng team nang 30 minutes, tapos tatawag sa iyo. Pindutin ang **No one home after 30 minutes, deduct 30%**. Kukuwentahin ng system ang bawas at bagong balance, at ilalagay ang susunod na bakanteng oras |
| Nag-cancel ang customer | Pindutin ang **Customer cancelled, keep for rebooking**. Walang refund. Mababakante ang oras at lilipat siya sa **For rebooking**. Kapag may bagong petsa na, doon i-save |
| Tayo ang hindi makakapunta | Pindutin ang **We cannot come, cancel and refund** at ibalik nang buo ang downpayment sa GCash |
| Walang team sa isang araw | Ilagay ang petsa sa tab na **Blocked dates** (YYYY-MM-DD) |

Huwag baguhin ang ayos ng columns sa tab na **Requests**.

## Messenger, Viber, SMS: paano naging libre
Galing sa sarili mong phone at Page ang message, hindi sa paid API. Buksan ang Admin **sa phone** na may Viber at may unli-text promo.
- **Viber:** nakokopya ang message, bubukas ang chat, i-paste at i-send. Kung walang Viber ang number, tawagan o i-text.
- **SMS:** bubukas ang text app na may laman nang message. Walang link dahil bina-block ito ng telcos. Bubuksan ng customer ang quotation sa **Check my quotation** gamit ang request number at mobile number.
- **Messenger:** kailangang mauna ang customer na mag-message. Mag-reply sa loob ng 24 oras.

## Limits
- Mga 100 email recipients bawat araw sa libreng Gmail. Bawat booking ay mga 5 email.
- Isang booking = isang slot. Kung maraming aircon, i-block o ilipat ang kasunod na oras.
- Hindi awtomatikong naie-email ang customer kapag nag-cancel. Manual din ang refund.

## Para sa developer
`node --test test/backend.test.js` at `node test/build-preview.js <folder>`
