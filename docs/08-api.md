# 08 — API design (Phase 3 · Step 4)

REST API for the Salon Booking App. Every endpoint is used by a screen (C/O IDs from `02-ux-phase1.md`) or a rule; if nothing uses it, it is not here.
Builds on `05-architecture.md` (same-origin `/api`, cookies, webhook, jobs), `06-database-schema.md` (models) and `07-slot-engine.md` (availability).

## 1. Conventions

| Topic | Rule |
|---|---|
| Base URL | `/api` on the same origin as the app (Vercel rewrites to Render). Jobs live at `/jobs/*` on the Render URL. |
| Format | JSON in and out (`Content-Type: application/json`). The Razorpay webhook is the only raw-body route. |
| Money | Integer **paise** (`71900` = ₹719). The client formats it. |
| Times | Moments are ISO strings in **UTC** (`2026-12-15T05:00:00.000Z`). Responses also give the salon-local label (`"10:30"`) where a screen shows it, so the client does no timezone maths. Both customer responses (`GET /salons/:slug`, `GET /manage/:token`) carry `salon.timezone` for the few moments it formats itself (never the browser's timezone). Dates are `"YYYY-MM-DD"` in salon time. |
| IDs | MongoDB ObjectId strings. Public customer URLs use the salon **slug** and the **manage token**, never raw IDs. |
| Naming | Plural nouns, kebab-case paths, camelCase JSON fields. Actions that are not plain updates are sub-resources (`POST /bookings/:id/cancel`). |
| Versioning | None in MVP (one client, deployed together). |

### 1.1 Errors
Every error has the same shape, so the client can show one Banner/Toast component:
```json
{ "error": { "code": "SLOT_TAKEN", "message": "Just booked — here are nearby times", "details": { "nearby": [] } } }
```

| HTTP | `code` | When | Screen reaction |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/invalid field; `details.fields` lists them | Input error state |
| 400 | `RESET_LINK_INVALID` | "Forgot password" link that is wrong, too old, used, or replaced by a newer one: always the same answer | One message with "Send a new link" |
| 400 | `INVALID_SIGNATURE` | Razorpay webhook whose signature does not match the raw body | — (Razorpay retries) |
| 401 | `UNAUTHENTICATED` | No/expired access cookie | Client calls `/auth/refresh` once, else → O1 |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password (one generic message) | O1 error |
| 403 | `FORBIDDEN` | Resource belongs to another salon; bad jobs secret | Generic error |
| 403 | `DEMO_LOCKED` | The owner of the shared demo salon changes salon details, hours, closed dates or photos, or wants "Log out everywhere" | Not offered there, with the reason; else the message |
| 404 | `NOT_FOUND` | Unknown slug / booking / token, or salon not live | "Salon not found" page |
| 409 | `SLOT_TAKEN` | Time blocks already claimed; `details.nearby` = up to 6 free starts | C5/C7 Banner + new chips |
| 409 | `EMAIL_TAKEN` | Sign-up with an email that already has an account | O1 "Log in instead" |
| 409 | `CUTOFF_PASSED` | Customer cancel after `cancellationHours` | C10 past-cutoff state |
| 409 | `INVALID_STATUS` | Action not allowed from current status (e.g. complete a cancelled booking) | Toast |
| 409 | `NO_SHOW_TOO_EARLY` | Owner marks a no-show before the booking's start time | O4 hides the No-show button until then |
| 409 | `BOOKINGS_NEED_ATTENTION` | A change to a stylist or to the salon would leave booked visits behind; `details.bookings` = the cards of Today plus `date`, `services`, `reason` (`left`, `skill`, `leave`, `day_off`, `break` or `hours`; for the salon `closed_date`, `salon_day` or `salon_hours`) and, for `skill`, `cannotDo` (names). Nothing was saved | O8 lists them in "Bookings to check"; "Save anyway" sends the same with `acceptBookings` |
| 409 | `SETUP_INCOMPLETE` | Go-live while setup is unfinished; `details.missing` ⊆ `["openingHours", "services", "staff"]` | O2 checklist marks the missing steps |
| 410 | `HOLD_EXPIRED` | Acting on a hold whose 10 min are over | C8 · Hold expired |
| 423 | `ACCOUNT_LOCKED` | 5 failed logins → `details.retryAt` and the salon's `details.timezone` | O1 "Try again at 7:42 pm" |
| 429 | `RATE_LIMITED` | Too many requests from one IP, or too many reset links for one email | Toast "Try again in a minute" |
| 500 | `INTERNAL` | Bug; logged on the server, no stack trace sent | Generic error |
| 503 | `STILL_WORKING` | The same booking request is still being carried out | C7 "try again in a moment" (same key) |
| 502 | `PAYMENT_UNAVAILABLE` | Razorpay order could not be created; nothing was kept | C7 "Try again or pay at salon" |

**Caching:** every answer under `/api` and `/jobs`, errors included, has `Cache-Control: no-store`. Vercel may keep the answers of a rewrite otherwise.

### 1.2 Auth
| Who | How | Details |
|---|---|---|
| Owner | httpOnly cookies `access` (JWT, 15 min) + `refresh` (7 days, path `/api/auth`) | `SameSite=Lax`, `Secure` in production. JSON-only API, so a cross-site form cannot post to it (CSRF). Both carry `tv` (the owner's `tokenVersion`), compared with the database on every request, so "log out everywhere" works at once. |
| Customer | **Manage token** in the URL: `/api/manage/:token` | HMAC-signed with `BOOKING_LINK_SECRET`, contains `bookingId` + `manageTokenVersion`; valid until the visit end + 1 day. If the salon moves the visit to a later day, the same link works until a day after the new time. Works only for that one booking. |
| Razorpay | `X-Razorpay-Signature` HMAC of the raw body with `RAZORPAY_WEBHOOK_SECRET` | Rejected (400) if the signature does not match. |
| Scheduler | `X-Jobs-Secret: <JOBS_SECRET>` header | Constant-time compare; 403 otherwise. |

**Forgot password (18a, 18b):**
- **Same answer, same time.** The work starts after the answer, so neither the text nor the time says if an email has an account.
- **Token:** 32 random bytes, only in the email. `owners` keeps its SHA-256 hash and an end time (30 min). One field per owner, so a new link replaces the old one.
- **Used once:** checking the hash, setting the password and removing the hash is one `findOneAndUpdate`, so of two requests at once only one gets through.
- **Link:** `CLIENT_URL/owner/reset-password#token=…`. Never built from the `Host` header, which anyone can set. The part after `#` is not sent to any server; the page also removes it from the address at once and keeps it in memory only, so after a reload a new link is needed.
- **After it:** `tokenVersion` goes up (access, refresh and socket tokens are dead), open sockets are closed, the 10-minute lock ends.
- **Logs:** the `log` transport prints the subject only. Just with `NODE_ENV=development`, set by `npm run dev`, it prints the link, to try it out locally.

**Owner scoping:** every `/api/owner/*` query filters by `req.owner.salonId` from the token, never by a salonId sent by the client. Asking for another salon's booking returns 404 (not 403), so IDs cannot be probed.

### 1.3 Rate limits (in-memory, per IP unless it says so, no extra service)
| Route | Limit |
|---|---|
| `POST /api/auth/login`, `/signup` | 10 / 10 min, one shared counter for both (plus the per-account lock in `owners`) |
| `POST /api/auth/forgot-password` | 10 / 10 min per IP **and** 3 / 10 min per email, whether the account exists or not |
| `POST /api/auth/reset-password` | 10 / 10 min |
| `POST /api/auth/demo` | 10 / 10 min, its own counter |
| `POST /api/bookings` | 10 / 10 min |
| `POST /api/payments/demo/complete` | 30 / 10 min |
| `GET /api/manage/:token` | 120 / 10 min (C8/C9 polls it) |
| Every other method on `/api/manage/*` (the actions) | 30 / 10 min, all actions together |
| Everything else under `/api` | 300 / 10 min |

A request counts in one counter only. The Razorpay webhook and `/jobs/*` are never limited (they have a signature / a secret). Over the limit → 429 `RATE_LIMITED` with `Retry-After`. `createApp({ limits })` overrides the numbers in tests.
- C8 polling of endpoint 6 (every 2 s for 30 s, then every 10 s while a payment is confirmed) is at most 72 requests in 10 minutes, which fits in the 120. Polling never uses up the limit of the actions.
- **Whose address:** behind Vercel the first address of `X-Forwarded-For`, if `x-origin-secret` proves that Vercel wrote it (`ORIGIN_SECRET`); otherwise `req.ip` with `trust proxy = 1`. What to measure after the deploy: [docs/09 §5](09-deploy.md).

An in-memory counter resets when Render restarts; good enough for a single free instance.

## 2. Endpoint list (40 endpoints in 34 rows; closely related ones share a row)

### 2.1 Public — customer booking (no login)
| # | Method & path | Screen | Purpose |
|---|---|---|---|
| 1 | `GET /api/health` | cron, client | `{ ok, db }` — wake-up check |
| 2 | `GET /api/salons/:slug` | C2, C3, C4 | Salon, open-now line, active services (grouped by category), active staff with skills |
| 3 | `GET /api/salons/:slug/availability/days` | C5 date strip | Free-start count per day for the booking window |
| 4 | `GET /api/salons/:slug/availability` | C5 time chips | Free starts for one day, grouped Morning / Afternoon / Evening |
| 4b | `GET /api/salons/:slug/availability/next` | C4 stylist list | First free time of "any" and of each stylist, in one request |
| 5 | `POST /api/bookings` | C7 Confirm & pay | Claim blocks; online pay → `held` + Razorpay order; pay at salon → `booked` |

### 2.2 Customer — manage booking (manage token)
| # | Method & path | Screen | Purpose |
|---|---|---|---|
| 6 | `GET /api/manage/:token` | C8 polling, C9, C10 | Booking details + status + what the customer may do now |
| 7 | `POST /api/manage/:token/pay-at-salon` | C8 failed / cancelled | Switch a live hold to "Pay at salon" (if the salon allows) → `booked` |
| 8 | `POST /api/manage/:token/confirm` | C10, reminder email | "Yes, I'm coming" (adds `{ status: "confirmed_by_customer", by: "customer" }` to `history`) |
| 9 | `POST /api/manage/:token/cancel` | C10 | Cancel before the cutoff; refund advance if paid |
| 10 | `POST /api/manage/:token/rebook` | C8 · Paid after hold ended | Use the late payment for a new free start |
| 11 | `POST /api/manage/:token/refund` | C8 · Paid after hold ended | One-tap refund of a late payment |

### 2.3 Payments
| # | Method & path | Caller | Purpose |
|---|---|---|---|
| 12 | `POST /api/payments/razorpay/webhook` | Razorpay | `payment.captured`, `payment.failed`, `refund.processed` → update booking + payment |
| 12b | `POST /api/payments/demo/complete` | Demo checkout (C7, C8) | Demo mode only: ends a demo payment (§3.5b) |

There is deliberately **no** "verify payment" endpoint called by the browser: the booking is confirmed only from the signed webhook (docs/05 §4.5). After the popup closes, C8/C9 polls endpoint 6 every 2 s (max 30 s) until the status is `booked`.

### 2.4 Owner auth
| # | Method & path | Screen | Purpose |
|---|---|---|---|
| 13 | `POST /api/auth/signup` | O1 Sign up | Create owner + empty salon (`isLive: false`), set cookies |
| 14 | `POST /api/auth/login` | O1 Log in | Check password (bcrypt), lockout after 5 tries, set cookies |
| 14b | `POST /api/auth/demo` | C1 Home | Demo mode only (else 404): logs in to the demo salon, no body, no password (§3.11) |
| 15 | `POST /api/auth/refresh` | silent | New access cookie if refresh cookie + `tokenVersion` are valid |
| 16 | `POST /api/auth/logout` | O3 menu | Clear cookies; `?all=true` bumps `tokenVersion` (log out everywhere): the next request of every other device is a 401, open sockets of this owner are closed |
| 17 | `GET /api/auth/me` | owner pages start | Owner + salon summary (with `timezone`, `area`, `city`, `isDemo`), or 401 |
| 18 | `GET /api/auth/socket-token` | O3 | 60-second token to open the Socket.io connection |
| 18a | `POST /api/auth/forgot-password` | O1 Forgot password | `{ email }` → always 200 `{ message }`, before the account is looked up; the link goes out in the background |
| 18b | `POST /api/auth/reset-password` | O1 New password | `{ token, password }` → 204. One-time token from the email; logs out every device, logs nobody in |

### 2.5 Owner — salon setup (login required)
| # | Method & path | Screen | Purpose |
|---|---|---|---|
| 19 | `GET /api/owner/salon` | O2, O9, O10 | Full salon incl. settings and booking link |
| 20 | `PATCH /api/owner/salon` | O2, O9 | Update details, hours, closed dates, settings. New hours or closed dates that leave booked visits outside → 409 `BOOKINGS_NEED_ATTENTION`; `acceptBookings` saves anyway |
| 21 | `POST /api/owner/salon/go-live` | O2 last step | Needs ≥ 1 open day, ≥ 1 active service, ≥ 1 ready stylist (active, can do an active service, and on at least one weekday works while the salon is open with overlapping hours) → `isLive: true`, else 409 `SETUP_INCOMPLETE` |
| 22 | `GET /api/owner/services` · `POST /api/owner/services` | O2, O7 | List (incl. hidden) · add |
| 23 | `PATCH /api/owner/services/:id` | O7 | Edit, reorder, toggle `isActive` (no hard delete) |
| 24 | `GET /api/owner/staff` · `POST /api/owner/staff` | O2, O8 | List · add |
| 25 | `PATCH /api/owner/staff/:id` | O8 | Edit skills, hours, breaks, leaves, `isActive`; warns first about bookings that would not fit any more |

Rules (built in Phase 4 Step 4b, `server/src/routes/owner.js`):
- `bookingLink` = `CLIENT_URL` (trailing `/` removed) + `/s/:slug`.
- `GET /owner/salon` also returns `setupGaps` from the same function as go-live (`services/setup.js`), for live salons too, so O9 can warn when a change broke booking. `[]` = all set.
- `PATCH /owner/salon` changes only `name, phone, address.{line,area,city}, openingHours, closedDates, photos, settings`. `slug` and `isLive` in the body are ignored: the slug is in shared links and printed QR posters; `isLive` changes only through go-live.
- `settings` (and `address`) are merged key by key, so O9 sends only the toggle that changed.
- Opening hours: one entry per day, `open < close`; a closed day may come without times and is stored as 10:00–20:00 (re-opening is one tap). `closedDates` are de-duplicated and sorted. Advance on → `amountPaise > 0`.
- New services and stylists get `sortOrder = max + 1` (end of the list). No hard delete: `isActive: false`.
- Staff `serviceIds` must be services of the same salon; `weeklyHours` one entry per day with `start < end`; `breaks` may repeat a day; `leaves[].date` is `YYYY-MM-DD`.
- All times of stylists and of the salon are on the quarter of an hour (`10:10` → 400), because slots and time blocks start there.
- **Bookings that need attention** (`PATCH /owner/staff/:id`, `services/staffConflicts.js`): counted are `booked` and `waiting` visits that are not over and get a problem through the change: `left` (`isActive: false`: every visit to come), `skill` (a service of the visit is not in `serviceIds` any more; `cannotDo` names which), or a time that does not fit: `leave`, `day_off` (does not work on that weekday any more), `break` or `hours`. One reason per visit, in this order. A problem that was there before does not come up again, and the four about the time count as one: a visit that was too late already is not news when that day becomes a leave. If there are any: 409 `BOOKINGS_NEED_ATTENTION` and nothing is saved. The owner accepts them with `acceptBookings: ["<bookingId>", …]`; a booking that is not on that list brings the 409 back, so one that came in meanwhile is never accepted unseen. Bookings are never moved or cancelled by this. Held ones (being paid right now) are not listed: the owner cannot open them.
- **The same for the salon** (`PATCH /owner/salon`, `bookingsOutsideSalon` in the same file): new `openingHours` or `closedDates` look at the visits of every stylist, also of one who has left. `reason`: `closed_date`, `salon_day` (closed on that weekday) or `salon_hours` (only a part of the day is cut). Each card also has `staffId` and `staffName`. `acceptBookings` works as for a stylist; the visits themselves are never changed. Nothing is saved with a 409, also not a new name in the same request.
- **New rules are for new bookings** (`lib/cancelRule.js`): a booking stores `cancellationHours` when it is made. Cutoff, C10, the error message and the emails use that one. A booking from before this field has none: it follows the salon's rule until the rule is changed for the first time; at that moment it gets the old value. An advance was always fixed per booking, in its `payment`.
- Another salon's service/stylist id, or an id that is not an ObjectId, → 404 (never 403). A `salonId` in any body is ignored.
- Validation errors list every bad field path at once in `details.fields`, e.g. `["weeklyHours.2", "closedDates.0"]`.

### 2.6 Owner — daily work (login required)
| # | Method & path | Screen | Purpose |
|---|---|---|---|
| 26 | `GET /api/owner/today` | O3 | Stats strip + bookings per stylist + breaks for one date (default today) |
| 27 | `GET /api/owner/bookings` | O6 | Search & filter list (paged) |
| 28 | `GET /api/owner/bookings/:id` | O4 drawer | One booking + visit count for this phone + allowed actions |
| 29 | `PATCH /api/owner/bookings/:id/status` | O4, O3 | Check in / start / complete / no-show |
| 30 | `POST /api/owner/bookings/:id/move` · `POST /api/owner/bookings/:id/cancel` | O3 drag, O4 | Move to another stylist/time · salon cancel (full refund) |
| 30b | `GET /api/owner/bookings/:id/move-options?staffId=&date=` | O4 "Move to…" | Stylists, days and free times this booking can move to |
| 30c | `POST /api/owner/bookings/:id/retry-refund` | O3, O4 | Try a refund again that Razorpay refused |
| 31 | `GET /api/owner/free-now` · `POST /api/owner/walk-ins` | O5 | Who's free now (docs/07 §7) · add walk-in |

### 2.7 Scheduled jobs (`X-Jobs-Secret`)
| # | Method & path | Schedule (cron-job.org, IST; [docs/09 §6](09-deploy.md)) | Purpose |
|---|---|---|---|
| 32 | `POST /jobs/release-holds` | every 5 min, 8 am – 10 pm | Expire holds (TTL is the first safety net) |
| 32 | `POST /jobs/send-reminders` | hourly, 8 am – 10 pm | The one 24 h reminder |
| 32 | `POST /jobs/daily-summary` | 8:10 am | Owner summary email |
| 32 | `POST /jobs/retry-refunds` | every 30 min, 8 am – 10 pm | Try refunds again that Razorpay refused |
| 32 | `POST /jobs/reset-demo` | 0:15 and 0:20 am | Demo mode only (else 404): the demo salon as new (§3.11) |

Each job is **idempotent**: running it twice does nothing extra (e.g. reminders only where `reminderSentAt` is empty), because cron services sometimes retry.

- `X-Jobs-Secret` is compared with `JOBS_SECRET` in constant time (SHA-256 of both, then `timingSafeEqual`); missing or wrong → 403 `FORBIDDEN`. Jobs live at `/jobs/*`, outside `/api`.
- `release-holds` → `{ "released": n }`: every `held` booking with `holdExpiresAt <= now` becomes `expired` (history `by: "system"`) and its blocks are deleted. One atomic update per booking on `{ status: "held" }`, so a booking confirmed by the webhook or "pay at salon" in the same moment is never expired, and its blocks are never deleted. A second run answers `released: 0`.
- `send-reminders` → `{ "sent": n }`: `booked` visits starting within 24 hours, with an email address and no `reminderSentAt`. Whoever booked (or re-booked) less than 24 hours ahead gets none, the confirmation is enough. `reminderSentAt` is claimed atomically **before** sending.
- `daily-summary` → `{ "sent": n }`: today's visits to the owner of every live salon with `settings.dailySummaryEmail`. `salons.lastSummaryDate` (salon-local date) is claimed atomically: one email per salon and day.
- Both give the claim back if the email fails, so the next run tries again (Resend's idempotency key stops a double email after a timeout).
- `retry-refunds` → `{ "retried": n }`: `refundStatus: "failed"` goes through `startRefund()` again, oldest first, max 20 per run. A refund is tried at most every 25 minutes, so a cron that fires twice does not burn tries. After 5 tries in all (the first one included) → `needs_attention`, counted in O3 `stats.refundsNeedingAttention`; refund it in the Razorpay dashboard, the `refund.processed` webhook clears it.

## 3. Key endpoints in detail

### 3.1 `GET /api/salons/:slug`
404 if the slug is unknown or `isLive` is false.
```json
{
  "salon": {
    "name": "Glow Unisex Salon", "slug": "glow-unisex",
    "address": { "line": "12 CG Road", "area": "Navrangpura", "city": "Ahmedabad" },
    "phone": "+917900000000",
    "openNow": { "isOpen": true, "label": "Open now · Closes 9:00 pm" },
    "settings": { "cancellationHours": 2, "bookingWindowDays": 14,
                  "advance": { "enabled": true, "amountPaise": 20000 }, "payAtSalonAllowed": true },
    "photos": []
  },
  "categories": [
    { "name": "Hair", "services": [
      { "id": "…b90", "name": "Haircut & blow dry", "durationMin": 45, "pricePaise": 71900, "staffNames": ["Shreya", "Ravi"] }
    ] }
  ],
  "staff": [ { "id": "…b81", "name": "Shreya", "role": "Hair & colour", "serviceIds": ["…b90", "…b91"] } ]
}
```
The demo salon has `"isDemo": true` in `salon`; for all others the field is missing.

One request loads C2, C3 and C4, so the slow-4G customer waits once. The client keeps it for 5 minutes; nobody else does (`no-store`, §1.1).

### 3.2 `GET /api/salons/:slug/availability/days`
Query: `serviceIds=a,b` (required) · `staffId=<id>|any` (default `any`) · `from=YYYY-MM-DD` (default today).
```json
{ "totalMin": 105, "days": [
  { "date": "2026-12-14", "label": "Mon 14", "status": "open", "free": 16 },
  { "date": "2026-12-17", "label": "Wed 17", "status": "full", "free": 0 },
  { "date": "2026-12-21", "label": "Sun 21", "status": "closed", "free": 0 }
] }
```
`status` maps to DateChip `Available` / `Full` / `Closed`. Implementation: 3 queries (services, staff, timeblocks for the whole range), then `freeStarts` per stylist per day in memory (docs/07 §6).

### 3.3 `GET /api/salons/:slug/availability`
Query: `serviceIds`, `staffId|any`, `date` (required).
```json
{ "date": "2026-12-15", "totalMin": 105, "totalPaise": 161900,
  "groups": [
    { "name": "Morning", "slots": [
      { "time": "10:30", "start": "2026-12-15T05:00:00.000Z", "staffId": "…b81", "staffName": "Shreya" }
    ] },
    { "name": "Afternoon", "slots": [] },
    { "name": "Evening", "slots": [] }
  ],
  "fastest": { "time": "10:30", "staffName": "Shreya" } }
```
For `any`, each time appears once with the stylist chosen by `pickStylist` (docs/07 §5). `totalPaise` comes from the server so C5's StickyFooter never shows a price the API would not charge.

### 3.3b `GET /api/salons/:slug/availability/next`
Query: `serviceIds`. C4 shows the next free time of every stylist. With 3.2 + 3.3 that needs two requests per stylist, too slow on 4G; this is one.
```json
{ "today": "2026-12-14", "totalMin": 45,
  "any": { "date": "2026-12-14", "time": "10:00", "start": "2026-12-14T04:30:00.000Z", "staffId": "…", "staffName": "Shreya" },
  "staff": [ { "staffId": "…", "next": { "…": "same shape" } }, { "staffId": "…", "next": null } ] }
```
- `today` = the salon's date, so the client can say "Today" without trusting the phone's clock.
- Looks at the whole booking window, day by day, with the same engine as 3.3: a slot here equals `fastest` of that day.
- `staff` holds only stylists who can do **all** services. `next: null` = no free time in the booking window. `any: null` = nobody has one.

### 3.4 `POST /api/bookings` — the important one
Request (C7):
```json
{ "salonSlug": "glow-unisex",
  "serviceIds": ["…b90", "…b91"],
  "staffId": "…b81",
  "start": "2026-12-15T05:00:00.000Z",
  "customer": { "name": "Priya Shah", "phone": "+919825012345", "email": "priya@example.com" },
  "paymentMode": "advance" }
```
`staffId` may be `"any"`; the server then picks a stylist for that start with `pickStylist`. `paymentMode` is `advance` | `full` | `at_salon` and must be allowed by the salon's settings.

Header `Idempotency-Key: <UUID>` (optional, the client always sends it): one per booking attempt, kept in `sessionStorage` until the server has answered. On slow 4G the answer can get lost after the booking was made; the next tap then sends the same key.
- **Same key, same salon** → `200` with the first booking as it is now, its manage token and its Razorpay order. Nothing is created, charged or emailed again. `holdMinutes` is what is left of the hold (may be a fraction); a hold that is over comes back with `razorpay: null`, and C8 explains it. The rest of the body is not compared: the key stands for the attempt.
- **The first request is still running** → the second one waits for it (up to 12 s, then `503 STILL_WORKING`). If the first one failed (409, 502) nothing was kept, so the key is free again.
- **Another key, or none** → the normal rules, so 409 for a taken time.
- Guard: unique index on `{ salonId, idempotencyKey }`, so two requests at the same moment cannot both create a booking.

Server steps:
1. Validate input; load salon (live), services (active, same salon), stylist (can do all services).
2. Re-check the start with the slot engine (rules 1–9, docs/07 §2). Price and duration come from the database, **never from the client**.
3. Create the booking (`held` for online pay, `booked` for pay at salon), with an `items` snapshot.
4. **Claim the blocks**: insert `ceil(totalMin / 15)` timeblocks.
   - First, leftover blocks of an **ended** hold on exactly these starts are deleted (`expiresAt <= now`). MongoDB's TTL cleaner runs about once a minute, so without this the unique index would refuse, for up to ~1 min, a time the slot engine already shows as free. A running hold is never touched, and the held booking's status is not changed here (the release-holds job sets `expired`).
   - Duplicate key (E11000) → the slot was just taken → delete the booking and **any blocks this request already inserted** (`deleteMany({ bookingId })`) → 409 `SLOT_TAKEN` with nearby starts.
   - Why the cleanup: `insertMany` stops at the first duplicate but keeps the blocks inserted before it. Verified in Phase 4 Step 2: a 7-block claim that hit a taken 4th block left 3 blocks behind, which would block the stylist until the TTL removed them. Alternative: run step 3–4 in a transaction (Atlas free is a replica set, so transactions work). **Decided (Step 3): cleanup** — `claimBlocks()` in `server/src/services/bookings.js`; covered by an integration test.
5. Online pay → create the Razorpay order (`advance`: `settings.advance.amountPaise`, capped at the total; `full`: the total) and a `payments` doc (`created`). If either fails, the booking, its blocks and the payment are deleted and the answer is 502 `PAYMENT_UNAVAILABLE`, so the time is not hidden for 10 minutes by a booking nobody can pay. Razorpay client: `services/razorpay.js` (Node `fetch` + Basic auth, no SDK); `createApp({ razorpay })` injects a fake in tests.
6. Pay at salon → email confirmation + socket `booking.created` now.

Responses:
```json
// 201 — online payment, hold started
{ "booking": { "status": "held", "holdExpiresAt": "2026-12-14T15:12:10.000Z", "totalPaise": 161900,
               "payment": { "mode": "advance", "paidPaise": 0, "dueAtSalonPaise": 161900 } },
  "manageToken": "eyJiIjoi…",
  "razorpay": { "keyId": "rzp_test_…", "orderId": "order_…", "amountPaise": 20000 } }

// 201 — pay at salon, confirmed straight away
{ "booking": { "status": "booked", "…": "…" }, "manageToken": "eyJiIjoi…" }

// 409 — slot just taken
{ "error": { "code": "SLOT_TAKEN", "message": "Just booked — here are nearby times",
             "details": { "nearby": [ { "time": "10:45", "start": "…", "staffName": "Shreya" } ] } } }
```
The client stores nothing secret; `manageToken` is what the confirmation email links to, and C8/C9 use it right away.

### 3.5 `POST /api/payments/razorpay/webhook`
- **Testing on a laptop:** `npm run tunnel` in `server/` (Cloudflare quick tunnel, free, no account, needs `cloudflared`) prints a public webhook URL for `localhost:4100`. Put it into the Razorpay test dashboard with the `RAZORPAY_WEBHOOK_SECRET` from `server/.env`, events `payment.captured`, `payment.failed`, `refund.processed`. The URL is new at every start.
- Mounted **before** `express.json()` with `express.raw({ type: 'application/json' })`, because the signature is computed on the exact raw bytes: hex HMAC-SHA256 with `RAZORPAY_WEBHOOK_SECRET`, compared in constant time. Wrong or missing → 400 `INVALID_SIGNATURE`.
- `payment.captured`:
  1. Set `razorpayPaymentId` + `captured` on the `payments` doc found by `razorpayOrderId`, **only if no payment id is set yet** (filter + unique index). A repeated webhook — even one arriving after a refund — changes nothing and gets 200.
  2. Amount ≠ the order's `amountPaise` → `amountMismatch: true`, logged, booking **not** confirmed.
  3. Booking `held` and hold running → `booked` with `paidPaise` / `dueAtSalonPaise` (same `confirmHold()` as "pay at salon": blocks extended to visit end + 1 day first, then `held → booked` atomically, so only one of the two wins).
  4. "Pay at salon" won a moment earlier → the booking stays as it is, but the money is recorded on it.
  5. Hold over (`expired`, or still `held` because the job has not run) → re-claim the same blocks: free → `booked`; taken, or the visit has already started → `payments.lateAfterHold = true`, booking `expired` (C8 · Paid after hold ended, endpoints 10, 11).
  6. "Pay at salon" won and the visit is already cancelled → `refundStatus: "failed"`, so the next `retry-refunds` run sends the money back. Any other later status → `needs_attention`.
- A late payment that could not be booked sends one email (§4.1); setting `lateAfterHold` is the atomic claim, so one per payment.
- `payment.failed` → `payments.status = failed`; the hold keeps running (C8 · Payment failed). A retry on the same order can still be captured.
- `refund.processed` → `payments.status = refunded`, `refundStatus = processed`.
- Always 200 once the signature is valid (unknown events and orders too); Razorpay retries non-2xx responses.

### 3.5b Demo payments: `POST /api/payments/demo/complete`
`PAYMENT_PROVIDER=demo` (default) | `razorpay`. Razorpay's test keys need a finished onboarding, so the demo shows the whole payment flow without an account and without money.

| Setting | Online payment |
|---|---|
| `demo`, or not set | Demo checkout, also if Razorpay keys are filled in |
| `razorpay` + both keys | The real Razorpay |
| `razorpay` without keys | 502 `PAYMENT_UNAVAILABLE` and a warning at start. Never the demo: a forgotten key must not make bookings free |
| anything else | The server does not start |

Request `{ "orderId": "order_demo_…", "outcome": "success" | "failed" }` → `200 { "ok": true }`. Like Razorpay's popup this says nothing about the booking; C8 polls endpoint 6.
- The server builds the webhook Razorpay would send (`payment.captured` / `payment.failed`), signs it with `RAZORPAY_WEBHOOK_SECRET` and gives it to `receiveWebhook()`, the same function the real webhook route calls. Signature check, duplicates, amount check, late payments and emails are the same code. So the secret is needed in demo mode too; without it an online booking answers 502.
- The amount comes from the `payments` doc. Anything else in the request is ignored.
- `razorpay` mode → 404, as if it did not exist. Unknown order → 404.
- Orders, payments and refunds are called `order_demo_…`, `pay_demo_…`, `rfnd_demo_…`. A refund is `processed` at once.
- The client learns the mode from `salon.paymentProvider` (`GET /api/salons/:slug`), so C7 never loads Razorpay's script, and from `razorpay.demo: true` in the booking answer, which opens the demo sheet.
- Bookings paid in one mode cannot be refunded in the other: finish or cancel demo bookings before switching.

### 3.6 `GET /api/manage/:token`
```json
{ "booking": { "status": "held", "salon": { "name": "Glow Unisex Salon", "phone": "+917900000000" },
               "staffId": "6650…", "staffName": "Shreya", "serviceIds": ["6651…"],
               "start": "2026-12-15T05:00:00.000Z", "end": "2026-12-15T06:45:00.000Z",
               "items": [ { "name": "Haircut & blow dry", "pricePaise": 71900 } ],
               "totalPaise": 161900, "payment": { "mode": "advance", "paidPaise": 0, "dueAtSalonPaise": 161900 },
               "holdExpiresAt": "2026-12-14T15:12:10.000Z" },
  "can": { "payAtSalon": true, "confirm": false, "cancel": false, "rebook": false, "refund": false },
  "cancelCutoff": "2026-12-15T03:00:00.000Z",
  "confirmedByCustomer": false,
  "now": "2026-12-14T15:05:00.000Z" }
```
`can` is computed by the server, so the client only shows buttons that will work (one primary action, as in the wireframes):
- `payAtSalon`: `held`, hold still running, salon allows pay at salon.
- `confirm`: `booked` and the start is ahead. `cancel`: `booked` and now < `cancelCutoff` (start − `cancellationHours`).
- `rebook`: `expired` with a late payment and no choice made yet. `refund`: the same, or again after a refund Razorpay refused.

Only when they apply:
- `cancelledBy`: `customer` or `salon`.
- `refund: { pending, amountPaise, delayed? }`: a cancelled booking or a late payment whose money goes back. A refused refund stays `pending` (the job tries again); `delayed: true` = given up after 5 tries, the salon has to act.
- `latePayment: { amountPaise }`: paid after the hold ended and not used yet.

Never in the answer: phone number and email address, because the link may be passed on.

Actions (all 404 for a bad, old or forged link):
- **7 pay-at-salon**: only a running hold; hold over → 410 `HOLD_EXPIRED`; not allowed → 400; already booked → 409 `INVALID_STATUS`. Sets `payment.mode = at_salon`, blocks expire a day after the visit.
- **8 confirm**: adds `confirmed_by_customer` once; a second tap is 200 without a second entry. Start passed / not booked → 409.
- **9 cancel**: after the cutoff → 409 `CUTOFF_PASSED`. `cancelledBy: customer`, blocks freed; paid → Razorpay refund, response `refund: { pending: true, amountPaise }`.
- **10 rebook `{ start, staffId? }`**: same slot checks as a new booking; taken → 409 `SLOT_TAKEN` with `nearby`. Returns a fresh `manageToken` valid until a day after the new visit.
- **11 refund**: one full refund; repeated or parallel taps → 200, no second refund.
- Rebook **or** refund, never both: the choice (`payments.lateChoice`) is claimed atomically. A rebook that fails on a taken time releases it.

**Refunds** (customer cancel, salon cancel, late payment): `startRefund()` first claims `refundStatus: "pending"` atomically, then calls Razorpay. If Razorpay refuses, the booking change stands and `refundStatus` becomes `failed` and the `retry-refunds` job tries again (§2.7). `refund.processed` webhook → `processed`.

**Retry by the owner** (`POST /owner/bookings/:id/retry-refund`) → `{ "refund": { "status": "pending", "amountPaise": 10000 } }`:
- Claims only `failed` or `needs_attention`, through the same `startRefund()`. It never starts a refund that was not asked for before → 409 `INVALID_STATUS`.
- Atomic and idempotent: a double tap, or a tap while the `retry-refunds` job runs, makes one Razorpay call; every answer is the refund's current status (`pending`, `processed`, or `needs_attention` / `failed` if Razorpay refused again).
- Another salon's booking → 404. An expired booking works too: a late payment belongs to one.

### 3.7 `GET /api/owner/today?date=2026-12-14`
`date` is optional (default: salon-local today).
```json
{ "date": "2026-12-14",
  "stats": { "booked": 12, "inChair": 2, "waiting": 1, "toCheckOut": 1, "takenPaise": 845000, "refundsNeedingAttention": 1 },
  "refunds": [ { "bookingId": "…", "customer": "Priya Shah", "amountPaise": 20000, "tries": 5 } ],
  "staff": [
    { "id": "…b81", "name": "Shreya", "role": "Senior stylist", "isActive": true, "breaks": [ { "start": "14:00", "end": "15:00" } ],
      "bookings": [ { "id": "…", "time": "10:30", "end": "12:15", "customer": "Priya Shah",
                      "serviceLabel": "Haircut & blow dry + 1", "status": "booked", "source": "online",
                      "paidPaise": 20000, "dueAtSalonPaise": 141900 } ] }
  ] }
```
- Shows `booked, waiting, in_chair, completed, no_show`; `held`, `expired` and `cancelled` are not shown (docs/06 §4).
- `staff` = active stylists + inactive ones who still have bookings that day; `breaks` are that weekday's.
- Money is **paise only**; the client formats "₹200 paid · ₹1,419 to collect".
- `stats.booked` = bookings shown · `toCheckOut` = `in_chair` whose end has passed · `takenPaise` = full total of `completed` + `paidPaise` of the rest · `refundsNeedingAttention` = refunds of the whole salon (any day) that failed 5 times.
- `refunds` = the same refunds one by one, oldest first, so O3 can open the booking. A `waiting` card also has `waitingSince` ("10:28", salon time).
- Also the 30-second polling fallback when the socket is down.

`GET /api/owner/bookings` (O6): `q` (name or phone, case-insensitive, regex characters escaped), `from`, `to` (salon-local dates; default from today), `staffId`, `status` (incl. `cancelled`), `page`, `limit` (default 20, max 50). Sorted by `start` ascending → `{ bookings, total, page, hasAny }`. A phone number is found with spaces, `+91` or a `0` in front. Each row also has `services` (all names) and, if a refund was started, `refund: { status, amountPaise }`. `hasAny`: whether the salon has any booking at all, for the right empty state.

`GET /api/owner/bookings/:id` (O4) adds `visitCount` (completed bookings with this phone in this salon; `null` for a walk-in without phone) and `allowedActions` (e.g. `["waiting", "in_chair", "move", "cancel"]`), and `refund: { status, amountPaise, tries }` if one was started. An `expired` booking opens only if it has a refund (late payment); it has no actions.

### 3.8 `PATCH /api/owner/bookings/:id/status`
Body `{ "status": "waiting" | "in_chair" | "completed" | "no_show" }`. Allowed moves (docs/06 §4): `booked → waiting | in_chair | no_show`, `waiting → in_chair`, `in_chair → completed`; anything else → 409 `INVALID_STATUS`. `no_show` only once the start time has passed, else 409 `NO_SHOW_TOO_EARLY`. Each change appends `{ status, at, by: "salon" }` to `history`. On `completed` / `no_show` the booking's blocks from the next 15-minute mark on are deleted, so the stylist shows as free for walk-ins. Sends `booking.updated` (§4).

### 3.9 `POST /api/owner/walk-ins`
```json
{ "serviceIds": ["…b90"], "staffId": "…b81", "start": "now", "customer": { "name": "Walk-in", "phone": "" } }
```
`start: "now"` = next 15-min mark (docs/07 §7) and status `in_chair`; `"HH:mm"` = that time today, status `booked`. `source: "walk_in"`, `paymentMode: "at_salon"`, phone optional (validated if given), name defaults to "Walk-in", `staffId` may be `"any"`. Same `claimBlocks` as 3.4, so a walk-in can never clash with an online booking (409 `SLOT_TAKEN` + `nearby`). Hidden services are allowed: "shown online" only affects customers.

### 3.10 Owner move, cancel, free-now (endpoints 30–31)
All owner availability checks use the slot engine with **lead time 0** (`dayAvailability({ leadMin: 0 })`), so the next 15-minute mark counts; customers keep the 30-minute lead.
- `POST /api/owner/bookings/:id/move { staffId?, start }`: only `booked` / `waiting`; the new stylist must do every service (else 400 `staffId`). The engine re-checks with the booking's **own blocks counted as free** (`loadTaken(..., { ignoreBookingId })`), so it can shift by 15 minutes. Then the booking itself is changed with one atomic update that still expects it at the old place, so of two moves at the same moment only one goes through (the other: 409 `INVALID_STATUS`). After that the old blocks are deleted and new ones claimed; on E11000 the booking and its blocks go back and the answer is 409 `SLOT_TAKEN` with `nearby`. Asking for the place where the booking already is (a repeated request) answers 200 and changes nothing. History gets `{ status: "moved", by: "salon" }`. A `waiting` booking that moves to another day becomes `booked` again. The customer's link does not change. The customer gets the "Moved" email (§4.1).
- `GET /api/owner/bookings/:id/move-options?staffId=&date=` → `{ totalMin, staff: [{ staffId, name, cannotDo? }], staffId, days: [{ date, status, free }], date, slots: [{ time, start }] }`. Same rules as the move: lead time 0, own blocks free; the place it has now is not offered. `days` covers `bookingWindowDays` from today. Without a query (or if the asked stylist cannot do it, or the asked day has nothing free): the booking's own stylist and day, else the first that works. Nobody can do it → `staffId: null` and empty lists. Not `booked` / `waiting` → 409 `INVALID_STATUS`.
- `POST /api/owner/bookings/:id/cancel { reason? }`: only `booked` / `waiting` → `cancelled`, `cancelledBy: "salon"`, all blocks deleted (the slot is bookable again at once). If `paidPaise > 0` the response has `refund: { pending: true, amountPaise }`; the Razorpay refund itself comes in step 5. The reason is in the cancellation email to the customer (max 200 characters).
- `GET /api/owner/free-now?serviceIds=a,b` → `{ time: "10:30", totalMin, staff: [ { staffId, name, free: true } | { staffId, name, free: false, nextTime: "12:15" | null } ] }` for every active stylist. Who cannot do all services has `free: false, nextTime: null` and `cannotDo: ["Hair colour"]`, so O5 can say why.
- Owner endpoints accept the salon's hidden services; a service or stylist of another salon → 404.

### 3.11 The demo salon: `POST /api/auth/demo` and `POST /jobs/reset-demo`
One salon that everybody may try, "Glow Unisex Salon" (`/s/glow-unisex`). Only with `DEMO_MODE=true`; otherwise both endpoints answer 404. Code: `services/demoSalon.js`, its content: `seed/glowUnisex.js` (not the seed of the tests, `seed/demoSalon.js`).
- **Login:** the answer and the cookies of endpoint 14. There is no password anywhere: `passwordHash` is no bcrypt hash, so endpoint 14 never lets anybody in.
- **Looked after at every demo login and when the server starts:** if the salon is missing, its bookings are not of today, or `setupGaps` is not empty (a visitor hid all services), it is reset first. If not, today's visits only move on to the time of the day: waiting, in the chair, completed. Visits that a visitor has touched (`history.by` = `salon` or `customer`) stay as they are.
- **Bookings are always around today,** in every status an owner can see. Before 10:40 am and after 7:55 pm the demo shows the state of 10:40 or 7:55, so somebody is always in the chair.
- **`reset-demo`** → `{ "reset": true }`: deletes and writes only documents of this salon. The ids of the salon, the owner, the services and the stylists stay, and so does `tokenVersion`: links keep working and nobody is logged out. Twice is the same as once. While it runs the salon is not live; if it stops half-way, the next login starts it again.
- **Locked for the demo owner** (403 `DEMO_LOCKED`): everything in `PATCH /api/owner/salon` except `settings`, and `POST /api/auth/logout?all=true`. "Forgot password" gives its usual answer, but there is no email and no token.
- **No emails:** the address of a customer is not stored, no booking email or reminder leaves, and the daily summary skips the salon.

## 4. Real-time events (Socket.io)
Connect to the Render URL with the token from endpoint 18: `io(API_URL, { auth: (cb) => getSocketToken().then((token) => cb({ token })) })`. A function, because the token lives 60 seconds and every reconnect needs a fresh one. The token must have `typ: "socket"`; missing, wrong or expired → `connect_error` with `UNAUTHENTICATED`. The token carries `tv` too and is checked against the database. The server joins the socket to the rooms `salon:<salonId>` and `owner:<ownerId>` taken from there, never from the client; "log out everywhere" closes everything in the owner's room (the client sees `io server disconnect`, reads Today again and lands on the login). CORS allows `CLIENT_URL` only.

| Event | Payload | When |
|---|---|---|
| `booking.created` | the O3 card (3.7) + `staffId`, `date` | Pay-at-salon booking, walk-in, and an online booking when it becomes `booked` (webhook, "pay at salon" from a hold, late payment, rebook) |
| `booking.updated` | `{ id, status, staffId, date, time, end, paidPaise, dueAtSalonPaise }` | Status change, move, cancel, hold → `booked` (right after `booking.created`), a payment recorded on an already booked visit |

- `held` and `expired` bookings send nothing: the owner never sees them. Play the "new booking" sound on `booking.created` only.
- All events leave from `services/events.js`. A socket problem is logged and never fails the request; O3 polls as a fallback. Customers never use sockets.

### 4.1 Emails
| Email | When | Idea |
|---|---|---|
| Confirmed | The booking becomes `booked`, by any path | Visit, price, cancel rule, manage link `CLIENT_URL/m/<token>` |
| Reminder | `send-reminders` | Link to confirm or cancel |
| Late payment | Paid after the hold ended and the time is taken (or already over) | Amount, link to rebook or refund; the link lives until a day after the visit or the payment, whichever is later |
| Moved | The salon moved the visit | "Your booking moved to Mon 14 Dec · 12:15 pm": new and old time, stylist, the manage link |
| Cancelled | Customer or salon cancel | Refund amount if something was paid, link to book again |

At most one of each per booking, "Moved" once per move (idempotency key `moved/<bookingId>/<number of the move>`); no email address → none. They are sent after the response, and `sendEmail()` never throws, so a slow or failing email service cannot hurt a booking or the webhook. The owner gets the daily summary.

## 5. Implementation order (Phase 4)
1. ✅ Step 1–2: Express skeleton, slot engine, models, unique-index test.
2. ✅ Public read: endpoints 1–4 (salon + availability) with seed data.
3. ✅ `POST /api/bookings` + manage token + endpoint 6 (pay at salon first, no Razorpay yet). Online modes create a `held` booking with `razorpay: null` until step 5.
4. Owner auth (13–18b) ✅, then owner setup (19–25) ✅, then daily work (26–31) ✅.
5. Razorpay order + webhook (12) + hold flows (7, 10, 11) + jobs (32) ✅ (5a: jobs + manage actions without Razorpay; 5b: Razorpay with a fake client in tests, real test keys still to add).
6. Rate limits, Socket.io events, emails, jobs for reminders, daily summary and refund retries ✅ (real Resend key still to add).

Each step: integration tests with `mongodb-memory-server` and Node's built-in `fetch` against `createApp()` listening on a random port (no extra test library).

## 6. Decisions in this step
1. One `POST /api/bookings` for both online pay and pay at salon; `paymentMode` decides `held` vs `booked`.
2. The server recalculates price, duration and slot validity; the client's numbers are never trusted.
3. Bookings are confirmed only from the signed Razorpay webhook; the browser polls the manage endpoint.
4. A failed block claim deletes its own partial blocks (chosen over a transaction in Step 3) — `insertMany` does not roll back.
5. Customers act through a signed manage token; owners through httpOnly cookies scoped to their own salon.
6. A retried booking is recognised by its `Idempotency-Key`; the database (unique index) decides, not a check in code.
7. One error shape with stable `code`s; screens react to the code, not the message text.
