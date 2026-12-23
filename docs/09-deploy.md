# 09 · Deploy

Client on **Vercel** (Hobby), API on **Render** (free web service), database on **MongoDB Atlas** (free cluster), scheduled jobs from **cron-job.org**. Everything is free. Provider pages checked on 2026-12-23; look again before you deploy, limits and menus change.

The API is live: `https://salonbook-api-1req.onrender.com` (mind the `-1req`, the name without it belongs to somebody else). The client is not deployed yet. What could not be tried on a local machine is marked **measure**.

```mermaid
flowchart LR
  V[Visitor] -->|pages, /api| VC[Vercel]
  VC -->|/api + x-origin-secret| R[Render: Express + Socket.io]
  V -.->|live updates, owner only| R
  C[cron-job.org] -->|/jobs + X-Jobs-Secret| R
  R --> A[(MongoDB Atlas)]
  R --> E[Resend]
```

## 1. Order
1. Atlas (§2) → 2. Render (§3) → 3. put the Render address into `client/vercel.json`, commit → 4. Vercel (§4) → 5. correct `CLIENT_URL` on Render if the Vercel address is another one than planned → 6. cron jobs (§6) → 7. checklist (§7).

The Render address stands in `client/vercel.json` three times: in the `/api` route, and with `https://` and `wss://` in the CSP. `src/vercel.test.js` fails if one of them is different.

## 2. MongoDB Atlas
1. Database Access → add a new user: a neutral name, a generated password of 24+ letters and digits (no `@ : / ?`, they would need escaping), role `readWrite` on `salon-dev` and `salon-prod` only.
2. Put the new user into the local `server/.env`, start the API, look for `MongoDB connected`.
3. Use the same user with the database `salon-prod` for Render. The name is part of the address: `…mongodb.net/salon-prod?…`. Without it everything lands in a database called `test`.
4. Delete the old user (its name was once in a commit). Then start the local API again: it must still connect.
5. Network Access → add `0.0.0.0/0`. A free Render service has no address of its own. From now on only the password protects the data, so do this **after** step 4. Stricter, if the Render dashboard lists outbound ranges for the region: allow only those.

The collections and indexes are created at the first start, the demo salon too. **Never run `npm run seed` against `salon-prod`.**

## 3. Render: the API
New → Web Service → this repository.

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Region | the one nearest to Atlas (Mumbai), e.g. Singapore |
| Health Check Path | `/api/health` |
| Instance | Free |

Environment (names only; the values live in the dashboard and nowhere else):

| Name | What |
|---|---|
| `NODE_VERSION` | `24`. Without it Render takes its newest default (26 at the moment), which was never tested here |
| `MONGODB_URI` | from §2, with `salon-prod` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `BOOKING_LINK_SECRET`, `JOBS_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | five **new** random values, not the local ones: `openssl rand -hex 32` for each |
| `CLIENT_URL` | the Vercel address, `https://…`. Links in emails and the only page that may open the live connection |
| `PAYMENT_PROVIDER` | `demo` |
| `DEMO_MODE` | `true` |
| `EMAIL_TRANSPORT` | `resend` |
| `RESEND_API_KEY` | a key that may only send |
| `EMAIL_FROM` | `SalonBook <onboarding@resend.dev>` until there is a domain |
| `EMAIL_TEST_TO` | your own inbox, the one of the Resend account |
| `ORIGIN_SECRET` | leave it out at first, see §5 |

- `PORT` and `NODE_ENV=production` come from Render. `NODE_ENV=production` makes the login cookies `Secure`; never set it to `development` there, that prints email links to the log.
- If something is missing, the server stops at the start and prints **only the names**: `- JOBS_SECRET is missing`.
- `EMAIL_TEST_TO`: all emails go to that inbox, with the real receiver in the subject. The password reset is the exception: its link opens an account, so it is **not sent at all** unless the account has exactly that address. Visitors who sign up can therefore not reset their password until there is a domain; the page gives the same answer as always.

## 4. Vercel: the client
Add New → Project → this repository.

| Setting | Value |
|---|---|
| Root Directory | `client` |
| Framework | Vite (from `vercel.json`) |
| `VITE_SOCKET_URL` | `https://salonbook-api-1req.onrender.com`, no slash at the end. Read while **building**: redeploy after a change |
| `ORIGIN_SECRET` | leave it out at first, see §5 |

`VITE_…` values end up in the public JavaScript: never put a secret there. The address in the link preview (Open Graph) comes from Vercel by itself (`VERCEL_PROJECT_PRODUCTION_URL`).

What `client/vercel.json` does:
- **`/api/*` → Render**, everything else that is not a file → `index.html`.
- **No caching of the API.** Vercel keeps answers of a rewrite if they allow it (default for projects created since April 6, 2026). Our API sends `Cache-Control: no-store` with every answer, errors too, and `x-vercel-enable-rewrite-caching: 0` switches it off a second time.
- **Content-Security-Policy**: scripts only from our own address, no frames around the app (`frame-ancestors 'none'`), connections only to us and to the API on Render (Socket.io). Styles allow `'unsafe-inline'`, because the poster on O10 brings its print rules along; `data:` fonts, because Vite puts one small font file into the CSS.
- `nosniff`, and `Referrer-Policy: strict-origin`: the address of a booking (`/m/…`) opens that booking, so other sites only ever see the domain.

With Razorpay keys (`PAYMENT_PROVIDER=razorpay`) the CSP blocks their popup until its addresses are added: `https://checkout.razorpay.com` to `script-src`, and a `frame-src` for `https://api.razorpay.com`. Not tried; the console names whatever is still missing.

## 5. The visitor's address
The rate limits count per address. Behind two companies the question is whose address the API sees.

| Way | `X-Forwarded-For` at the API | `req.ip` with `trust proxy = 1` (the last entry) |
|---|---|---|
| visitor → Vercel → Render | `visitor, Vercel, …` | an address of Vercel or Render: many visitors would **share one counter** |
| caller → Render directly | `whatever they typed, caller, …` | the caller, or a proxy of Render: a made-up address does not help |

- Vercel **overwrites** the header with the visitor's address, so nobody can fake it on that way ([docs](https://vercel.com/docs/headers/request-headers)).
- Render's proxies **append** to it, so the first entry can be made up by anybody who calls Render directly ([article](https://render.com/articles/host-pocketbase-on-render)). Other Render pages say less, therefore **measure**.
- A bigger `trust proxy` number would be wrong for one of the two ways, always: they have a different number of proxies. So it stays 1.

**The way out:** Vercel adds a secret header to each `/api` request ([docs](https://vercel.com/docs/routing/rewrites), "Restricting your origin to Vercel traffic"). It always sets it itself, a visitor's own copy is replaced. If `x-origin-secret` is right, the API counts the first address (`server/src/lib/visitorIp.js`); if not, `req.ip` as before. Without `ORIGIN_SECRET` on Render this is off.

**Measure**, with the demo login (10 tries in 10 minutes). Wait 10 minutes between two measurements, or restart the service.

```bash
for i in $(seq 11); do curl -s -o /dev/null -w '%{http_code} ' -X POST https://APP.vercel.app/api/auth/demo; done
```

1. *Without* `ORIGIN_SECRET`: run it on the laptop until 429, then tap "Open the owner dashboard" on a phone **with mobile data**. "Too many tries" on the phone = everybody shares one counter, as expected from the docs.
2. Set the same new random `ORIGIN_SECRET` on Vercel and on Render, redeploy **both**, repeat. Now the laptop gets 429 and the phone gets in. If the phone is still locked out, the secret or the header does not arrive: remove it on Render (back to 1) and look into it.
3. Straight to Render, with an invented address each time:

```bash
for i in $(seq 11); do curl -s -o /dev/null -w '%{http_code} ' -X POST -H "x-forwarded-for: 198.51.100.$i" https://salonbook-api-1req.onrender.com/api/auth/demo; done
```

   The last one must be 429. Eleven times 200 means that Render passes the header on as it is: then the limits can be walked around there. (On a local machine it is always 200: no proxy in front.)

New secret later: change it on both sides and redeploy. In the minutes between, visitors share a counter; nothing breaks.

## 6. Scheduled jobs (cron-job.org)
Five jobs, method **POST**, straight to Render (not through Vercel), header `X-Jobs-Secret` with the value of `JOBS_SECRET`, time zone **Asia/Kolkata**.

| Address | When | crontab |
|---|---|---|
| `https://salonbook-api-1req.onrender.com/jobs/release-holds` | every 5 minutes, 8:00 am to 9:55 pm | `*/5 8-21 * * *` |
| `https://salonbook-api-1req.onrender.com/jobs/send-reminders` | every hour, 8:05 am to 9:05 pm | `5 8-21 * * *` |
| `https://salonbook-api-1req.onrender.com/jobs/daily-summary` | 8:10 am | `10 8 * * *` |
| `https://salonbook-api-1req.onrender.com/jobs/retry-refunds` | every 30 minutes, 8:00 am to 9:30 pm | `*/30 8-21 * * *` |
| `https://salonbook-api-1req.onrender.com/jobs/reset-demo` | 0:15 and 0:20 am | `15,20 0 * * *` |

**Why not at night:** all free services of a Render workspace share 750 hours a month, and three others live in the same one. A service that is awake day and night needs 744. With this schedule the jobs keep the API awake for about 14.5 hours a day, some 450 a month. Visitors at night come on top, and so does every dashboard left open: its live connection counts as traffic and keeps the server awake. When the hours are used up, Render stops **all** free services until the next month.

What happens between 10 pm and 8 am without the jobs (checked in the code):
- **Holds:** a time is free again after exactly 10 minutes, without the job. Free times and new bookings only look at `expiresAt` of the blocks (`availabilityData.js`, `claimBlocks`), and MongoDB deletes old blocks by itself. The job only changes the status to `expired`. A payment that arrives late works too, it does not wait for the job.
- **Reminders:** none is lost. A visit is due during the 24 hours before it, and every such window contains a whole day of runs. A visit after 9:05 pm gets its reminder the next morning, so later than 24 hours before.
- **Refunds** that were refused are tried again from 8 am.
- **Demo salon:** if the server sleeps at 0:15, the call wakes it up, and the demo is made new at every start of the server if it is from yesterday, before the first request is answered. Every demo login checks it as well.

cron-job.org gives up after 30 seconds, waking up takes about a minute. So the first call at 8:00 and the one at 0:15 can show up as failed although they did their work: they woke the server. After more than 25 failures **in a row** a job is switched off, that is why `reset-demo` runs a second time at 0:20, when the server is awake.

## 7. After the deploy
- [ ] `https://APP.vercel.app/api/health` → `{"ok":true,"db":true}`
- [ ] `curl -sI https://APP.vercel.app/api/salons/glow-unisex` twice: `cache-control: no-store`, and `x-vercel-cache` never says `HIT`. The same for an error: `/api/salons/nobody`
- [ ] `curl -sI https://APP.vercel.app/`: `content-security-policy`, `x-content-type-options`, `referrer-policy`
- [ ] Reload `/s/glow-unisex` and `/owner/login`: the page, not a 404. `/api/nothing`: JSON, not a page
- [ ] Home → book as a customer → owner dashboard: the booking is there. The console shows no CSP message
- [ ] The dashboard says "Connected"; book on a phone, the visit appears without a reload
- [ ] Log in with an own salon, close the browser, come back: still logged in (cookies through Vercel)
- [ ] A booking in an **own** salon: the email arrives in the test inbox. One in the demo salon: no email
- [ ] "Forgot password" with an account of another address: no email; the Render log says "not sent" without an address
- [ ] `/jobs/release-holds` without the header → 403; all five jobs green on cron-job.org
- [ ] §5, all three measurements
- [ ] Share the link in a chat: picture, title and text
- [ ] The Render log: no address, token or key in it
- [ ] On a phone with slow internet: Home and the booking

## 8. When something breaks
| What | How to go back |
|---|---|
| Client | Vercel → Deployments → Instant Rollback. On Hobby only to the deployment right before. Values are **not** rolled back |
| API | Render → Deploys → Rollback next to a good deploy |
| Both | A rollback switches automatic deploys **off** on both. Repair it with `git revert <commit>`, push, then switch them on again (Vercel: promote the new deployment) |
| API and client do not fit together | Roll back both, the API last |
| Server does not start | The log names the missing value. "Could not connect to MongoDB": password, database name or Network Access |
| A secret got out | Make a new one, change it on Render, redeploy. `JWT_*`: everybody logs in again. `BOOKING_LINK_SECRET`: all booking links that were sent stop working. `JOBS_SECRET`: change it in the five jobs too. Database: new user, delete the old one |
| Demo salon is a mess | Run `reset-demo` on cron-job.org by hand |
| Emails go wrong | `EMAIL_TRANSPORT=log`: nothing leaves the server any more |

The free Atlas cluster has **no backups**. The demo data can be made again, own salons cannot: before a change of the data, `mongodump` with the address of `salon-prod`, and keep the file outside this repository.
