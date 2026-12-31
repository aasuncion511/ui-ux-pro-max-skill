# Setup: aircon booking site

Libre lahat ng gamit dito maliban sa domain: Google Sheet, Apps Script, Gmail, Drive, Google Calendar.

## 1. Backend (mga 10 minuto)
1. Gumawa ng bagong Google Sheet gamit ang Google account ng negosyo. Doon manggagaling ang emails at doon papasok ang calendar.
2. **Extensions > Apps Script**. Burahin ang laman at i-paste ang buong `backend/Code.gs`.
3. Sa taas ng file, ayusin ang `SETTINGS`: `SITE_URL` (may `/` sa dulo), `PAY_METHODS` (GCash at Maya; ang blangko ay hindi lalabas), `REVIEW_LINKS`, oras, araw na sarado, ilang team.
4. Sa Project Settings, gawing **Asia/Manila** ang time zone.
5. Piliin ang function na `setup`, pindutin ang **Run**, at payagan ang permissions. Ini-install din nito ang paalala tuwing 5 PM at ang **JOB DONE** tick sa Sheet. Kopyahin ang **ADMIN PASSCODE** sa Execution log. Huwag itong ibahagi.
6. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Kopyahin ang URL na nagtatapos sa `/exec`.

Kapag may binago sa `Code.gs`: **Deploy > Manage deployments > Edit > New version**. Kung hindi, luma pa rin ang gagana.

## 2. Website
1. Sa `site/config.js`, i-paste ang `/exec` URL sa `API_URL`. Ilagay ang phone at Messenger link. Kapag walang Messenger link, hindi lalabas ang Messenger sa form.
2. I-upload ang laman ng `site/` sa hosting mo. Huwag isama ang `test/`.
3. Kung iba ang pangalan ng negosyo: palitan ang `BUSINESS` at `BY` sa `config.js`, sa `SETTINGS`, at sa `<title>` ng `index.html`.

## 3. Test bago i-launch
Gumawa ng sariling request gamit ang ibang email. Tapusin ang buong flow: quotation, pili ng schedule, confirm, Job Order, bayad, JOB DONE. Tingnan kung dumating ang emails (pati Spam) at kung lumabas sa Google Calendar.

## Review links
- **Facebook:** nakalagay na. Buksan ito gamit ang ibang account para matiyak na may nakikitang Reviews. Dapat naka-on ang reviews sa Page.
- **Google:** sa Google Business Profile, piliin ang **Ask for reviews** at kopyahin ang link.

Ilagay sa `REVIEW_LINKS`. Pareho ang ipinapadala sa lahat ng tapos na customer. Huwag piliin ang masasaya lang, at huwag magbigay ng kapalit para sa review.

## Araw-araw
| Nangyari | Gagawin mo | Automatic |
|---|---|---|
| NEW REQUEST | Admin: ilagay ang presyo at gawin ang quotation | Row sa Sheet, email sa iyo, resibo sa customer na Email ang pinili |
| SCHEDULE PICKED | Tanungin ang technician, ilagay ang pangalan at Viber number, **Confirm booking** | Hawak na ang oras. Pagka-confirm: Google Calendar at confirmation |
| Confirmed na | **Copy and open Viber** sa Job Order, i-paste, i-send. Hintayin ang OK ng technician | Naitatala kung kailan ipinadala |
| 3 araw bago due ang susunod na cleaning (4 months) | Buksan ang email na **CLEANING DUE** at pindutin ang **Send email to client**. Kung walang email ang customer, mabubuksan ang Admin: nasa **Done** ang message | Isang email sa iyo bawat customer. Kung nag-reply ng STOP, ilagay ang `STOP` sa column na `reminded`. Palitan ang bilang sa `CLEAN_EVERY_MONTHS` at `CLEAN_NOTICE_DAYS` |
| 5 PM bago ang service | I-send ang mga paalala. Walang YES, walang biyahe | Email sa iyo ng mga job bukas. Automatic ang paalala sa Email |
| Tapos ang trabaho | Tingnan ang pera sa GCash o Maya, saka paalisin ang team | Email sa iyo kapag may screenshot ang customer |
| Bayad na | I-tick ang **JOB DONE** sa Sheet, o **Paid and job done** sa Admin | Pasasalamat na may review links |
| Walang tao | Pagkatapos ng 30 minutes: **No one home after 30 minutes** | Bakante ulit ang oras, may susunod na petsa |
| Nagpalipat | **Change schedule or technician**, tapos ipadala ulit ang Job Order | Bagong confirmation, ayos ang calendar |
| Nag-cancel | **Cancel**. Kusang naie-email ang customer; sa ibang app, i-send ang nakahandang message. Tanggalin ang tick kung test o spam. Sabihan ang technician | Bakante ulit ang oras |
| May dagdag na sira | Bagong request at bagong quotation | |
| Walang team sa isang araw | Petsa sa tab na **Blocked dates** (YYYY-MM-DD) | Sarado sa calendar |

Ang ibig sabihin ng automatic: **Email lang** ang kusang umaalis. Sa Viber, SMS at Messenger, nakahanda na ang message at ikaw ang pipindot ng send. Ganoon din kapag sa Sheet nag-tick: buksan ang Admin para maipadala ang pasasalamat.

Huwag baguhin ang ayos ng columns o ang status sa tab na **Requests**. Ang JOB DONE lang ang puwedeng galawin doon.

## Admin dashboard
Unang bubukas pag-login sa `#admin`. Binabasa nito ang tab na **Requests**, kaya walang dagdag na setup.
- **Do now:** ang mga kailangang gawin, may **Open** para gawin agad doon: presyo, confirm, Job Order, bayad. Isa lang bawat request.
- **New inquiry:** para sa tumawag, nag-chat o nagtanong nang personal. Walang aalis na message hangga't walang presyo.
- **Close a date:** kapalit ng pag-type sa tab na **Blocked dates**.
- **Client already said yes?** (sa loob ng request): ikaw ang pipili ng schedule kapag um-oo sila sa tawag o chat.
- Nasa request din ang **Edit client details**, mga picture at patunay ng bayad, **Undo**, at **Delete**. Nabubura sa Sheet ang row kapag nag-Delete.
- **Send reminder** sa Cleaning due. Sa **Clients** naman ang **New booking** at **Stop cleaning reminders** (kapalit ng pag-type ng `STOP`).
- **Your margin this month:** `MARGIN` sa Code.gs, bawat aircon at ayon sa type (hindi bawat customer), sa lahat ng job na Done ngayong buwan. Ang bilang ay galing sa **How many units?** sa quotation, na isinusulat sa column na `units`. Ang natitira sa presyo ay sa service provider. **Still to collect:** buong presyo ng mga Scheduled.
- Kapag pinalitan ang `MARGIN`, magbabago rin ang kuwenta ng mga lumang job. Huwag ilagay ang halaga sa `app.js` o sa repo: nababasa iyon ng publiko.
- **Repeat clients:** parehong mobile number na may 2 o higit pang tapos na job.
- **Cleaning due:** 4 months mula sa huling cleaning. Kapag pinalitan ang `CLEAN_EVERY_MONTHS` sa Code.gs, palitan din ang `EVERY` sa `app.js`.
- Huling 300 requests lang ang binibilang. Burahin ang TEST requests (**Delete**) para hindi masama sa kita.

## Facebook Page: mga reply
Palitan ang SITE ng totoong link.

**Instant reply** (Meta Business Suite > Inbox > Automations)
> Hi! Salamat sa pag-message sa Fresh Start Cleaning Services. Para sa aircon cleaning or repair, send your request here (2 minutes): SITE
> We send the price first. No downpayment. Pay after the service by GCash or Maya.

**Saved reply: tagpila**
> It depends on the type, size and number of units. Send the type or a picture here, and we will send your exact price: SITE

**Saved reply: bayad**
> Walay downpayment. After the service, check the work first, then pay by GCash or Maya before the team leaves. No cash.

## Messenger, Viber, SMS: paano naging libre
Galing sa sarili mong phone at Page ang message, hindi sa paid API. Buksan ang Admin **sa phone** na may Viber at may unli-text promo.
- **Viber:** nakokopya ang message, bubukas ang chat, i-paste at i-send. Kung walang Viber ang number, tawagan o i-text.
- **SMS:** bubukas ang text app na may laman nang message. Walang link dahil bina-block ito ng telcos. Bubuksan ng customer ang quotation sa **Check my quotation** gamit ang request number at mobile number.
- **Messenger:** kailangang mauna ang customer na mag-message. Mag-reply sa loob ng 24 oras mula sa huli niyang message. Kaya humihingi ng YES ang paalala: bukas ulit ang chat para sa pasasalamat.

## Limits
- Mga 100 email recipients bawat araw sa libreng Gmail. Bawat booking ay mga 5 email.
- Isang booking = isang slot. Kung maraming aircon, i-block o ilipat ang kasunod na oras.
- Hindi awtomatikong nasasabihan ang technician kapag nag-cancel.
- Bubukas ng Viber ang chat pero hindi nito kayang i-paste o i-send ang message para sa iyo.

## Para sa developer
`node --test test/backend.test.js` at `node test/build-preview.js <folder>`
