# 05 — Architecture (Phase 3 · Step 1)

How the Salon Booking App is put together, which part does what, and the few big decisions behind it.
Next steps build on this: `06-database-schema.md` → `07-slot-engine.md` → `08-api.md` → `09-roadmap.md`.

## 1. Goals and constraints

| Constraint | What it means for the architecture |
|---|---|
| Everything free | Vercel (frontend), Render free (API), MongoDB Atlas free, Resend free, Razorpay test mode, GitHub Actions / cron-job.org |
| Cheap Android on slow 4G | Small JS bundle, no heavy images, API returns only what a screen needs, PWA caching |
| Customer books without an app or login | Guest booking; "Manage booking" works from a signed link in the email |
| Slot = a stylist's time, no double booking | Booking rules live on the **server**; the database refuses two holds on the same stylist minutes |
| Owner sees new bookings live | Socket.io push, with polling as a fallback |
| Portfolio project | Simple, readable, well-documented; one person can build it |

## 2. Big picture

```mermaid
flowchart LR
  subgraph Browser["Browser (phone or laptop) · PWA"]
    C["Customer pages<br/>/s/:salonSlug → book"]
    O["Owner dashboard<br/>/owner …"]
  end
  subgraph Vercel["Vercel (free)"]
    FE["React + Vite build<br/>static files"]
    RW["Rewrite /api/* → Render"]
  end
  subgraph Render["Render web service (free)"]
    API["Express REST API"]
    IO["Socket.io (owner live updates)"]
    JOBS["/jobs/* endpoints<br/>(release holds, reminders, daily summary, refund retries)"]
  end
  DB[("MongoDB Atlas<br/>free cluster")]
  RZ["Razorpay (test mode)<br/>Checkout + webhook"]
  EM["Resend<br/>email"]
  CRON["cron-job.org / GitHub Actions<br/>calls /jobs/* on a schedule"]

  C -- loads app --> FE
  O -- loads app --> FE
  C -- "/api (same origin)" --> RW --> API
  O -- "/api (same origin)" --> RW
  O <-. WebSocket direct to Render .-> IO
  API --> DB
  C -- pays in popup --> RZ
  RZ -- webhook payment.captured --> API
  API --> EM
  CRON --> JOBS
  JOBS --> DB
```

## 3. Parts and their jobs

| Part | Tech | Responsible for | Not responsible for |
|---|---|---|---|
| Client | React (Vite) + Tailwind, PWA | Screens from Figma, form checks, showing slots, timer, toasts | Deciding if a slot is free (server decides) |
| API | Node + Express | Auth, salons, services, staff, **slot engine**, holds, bookings, payments, emails | Rendering pages |
| Database | MongoDB Atlas + Mongoose | Data + unique indexes that make double booking impossible | Business logic |
| Real-time | Socket.io on the same Render service | Push "new booking / status changed" to the owner's open dashboard | Customers (they don't need live updates) |
| Payments | Razorpay test mode | Checkout popup, payment, refunds | Our booking state (we confirm only after verifying the webhook) |
| Email | Resend REST API over `fetch` (`EMAIL_TRANSPORT=log` locally and in tests) | Confirmation, one 24 h reminder, daily owner summary | Marketing |
| Scheduler | cron-job.org (or GitHub Actions) | Calls protected `/jobs/*` URLs on time | Running code itself |

## 4. Key decisions

### 4.1 One app, two areas (customer + owner)
One React app with two route groups: public customer pages (`/s/:salonSlug/...`) and the owner area (`/owner/...`, login required). Shared design system, one deploy. Code-splitting keeps the customer bundle small.

### 4.2 REST, not GraphQL
| Option | Good | Bad |
|---|---|---|
| **REST (chosen)** | Easy to learn and test (curl/Postman), matches Express, simple caching | A few extra requests |
| GraphQL | Flexible queries | More setup and concepts; overkill for ~25 endpoints |

### 4.3 Owner login: JWT in an httpOnly cookie on the same origin
Vercel rewrites `/api/*` to the Render URL, so the browser sees the API on the **same domain** as the app.
| Option | Good | Bad |
|---|---|---|
| Token in localStorage | Simplest | Any XSS bug can steal it |
| **httpOnly cookie via same-origin rewrite (chosen)** | JS cannot read the token; no CORS or third-party-cookie problems | Need the rewrite + CSRF care (SameSite=Lax, JSON-only API) |

- Access token (JWT, 15 min) + refresh token (7 days), both httpOnly cookies. Every owner request also compares the token's `tokenVersion` with the database: one small read more, but "log out everywhere" works at once and not only when the 15 minutes are over. Passwords hashed with bcrypt.
- "Forgot password" sends a one-time link by email (30 minutes, only its hash in the database) and logs out every device: `08-api.md` §1.2.
- Socket.io connects **directly** to the Render URL (WebSockets are not sent through the rewrite). It authenticates with a short-lived socket token from `GET /api/auth/socket-token`.
- Customers never log in. "Manage booking" uses a signed link token that only works for that one booking.

### 4.4 No double booking: database-level guard
The rule "one stylist, one customer at a time" must hold even if two people tap the same slot in the same second.
| Option | Good | Bad |
|---|---|---|
| Check for overlap, then insert (in a transaction) | Fewer documents | Easy to get wrong under race conditions; needs careful transaction code |
| **Time blocks with a unique index (chosen)** | Database itself rejects the second hold; simple to explain and test | More small documents (cleaned up after the day) |

Each booking or hold claims 15-minute blocks for one stylist (`staffId + blockStart` is unique). Inserting the blocks for a 1h 45m service claims 7 blocks at once; if any block is taken, the insert fails and the customer sees "Just booked — here are nearby times". Details in `06-database-schema.md`.

### 4.5 10-minute hold and payment
1. Customer taps Pay → API creates a **hold** (claims the blocks, `expiresAt = now + 10 min`).
2. Razorpay order is created; popup opens.
3. Razorpay calls our **webhook** → we verify the signature → hold becomes a confirmed booking → email + owner live alert.
4. No payment in 10 min → `/jobs/release-holds` frees the blocks.
5. Payment arrives after release → same slot still free: confirm it; taken: offer nearest time with the same payment, or refund (C8 · Paid after hold ended).

"Pay at salon" skips steps 2–3: the booking is confirmed straight away.

### 4.6 Scheduled jobs on a sleeping free server
Render's free web service sleeps after 15 minutes without traffic and needs about a minute to wake up, so an in-process cron is not reliable.
- cron-job.org calls protected endpoints (secret header): `/jobs/release-holds` (every 5 min), `/jobs/send-reminders` (hourly), `/jobs/retry-refunds` (every 30 min), all three from 8 am to 10 pm IST, `/jobs/daily-summary` (8:10 am), `/jobs/reset-demo` (0:15 and 0:20 am). Details: [docs/09 §6](09-deploy.md).
- These calls also keep the API awake during salon hours, so customers rarely hit the ~1 min cold start. At night it sleeps: the 750 free instance hours per month are shared with other services.
- The client shows a friendly "Waking up the salon…" skeleton if the first request is slow.

### 4.7 Time and money
- Store times in **UTC**; each salon has `timezone: "Asia/Kolkata"`. The slot engine works in the salon's local time. Use `dayjs` + timezone plugin (small).
- Store money as **integer paise** (`71900` = ₹719). Never floats.

### 4.8 Real-time with a fallback
Owner dashboard listens on Socket.io room `salon:<id>` for `booking.created`, `booking.updated`. If the socket drops (server asleep, bad network), the Today screen polls `GET /api/owner/today` every 30 s. The customer flow does not use sockets.

## 5. Main request flows

```mermaid
sequenceDiagram
  participant U as Customer (C7)
  participant API as Express API
  participant DB as MongoDB
  participant RZ as Razorpay
  participant OW as Owner dashboard
  U->>API: POST /api/bookings (services, staff, start, paymentMode)
  API->>DB: insert 15-min blocks (unique index)
  alt block already taken
    DB-->>API: duplicate key
    API-->>U: 409 + nearest free times
  else free
    API->>RZ: create order (₹200 advance)
    API-->>U: holdId, expiresAt, orderId
    U->>RZ: pay in Razorpay popup
    RZ->>API: webhook payment.captured (signed)
    API->>DB: hold → booking (confirmed)
    API-->>OW: socket booking.created
    API->>API: send confirmation email
    U->>API: GET /api/bookings/:token (C9 Confirmed)
  end
```

## 6. Environments and config

| | Local | Production |
|---|---|---|
| Client | Vite dev server `:5180`, proxy `/api` and `/socket.io` → `:4100` (`VITE_API_PROXY`) | Vercel, rewrite `/api/*` → Render; `VITE_SOCKET_URL` = the Render URL for live updates |
| API | `node --watch` on `:4100` | Render free web service |
| DB | Atlas free cluster (separate `dev` database) | Atlas free cluster (`prod` database) |
| Payments | Razorpay test keys | Razorpay test keys (portfolio stays in test mode) |

`server/.env.example` (real `.env` is git-ignored):
```
MONGODB_URI=
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
BOOKING_LINK_SECRET=
JOBS_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
PAYMENT_PROVIDER=demo      # demo | razorpay (docs/08 §3.5b)
RAZORPAY_WEBHOOK_SECRET=  # needed in both modes
EMAIL_TRANSPORT=log
RESEND_API_KEY=
EMAIL_FROM="SalonBook <onboarding@resend.dev>"
EMAIL_TEST_TO=
CLIENT_URL=http://localhost:5180
ORIGIN_SECRET=            # only behind Vercel, docs/09 §5
DEMO_MODE=false
```

- `EMAIL_TRANSPORT`: `log` (default, nothing is sent) or `resend`. Production needs `resend` + `RESEND_API_KEY`.
- `EMAIL_TEST_TO`: if set, every email goes to this one address, with `[to: real@address]` in the subject. Resend's `onboarding@resend.dev` sender only delivers to your own address, so keep it set until a domain is verified. A password reset is not sent at all then, unless the account has this address.
- A missing value stops the server at the start; only its name is printed (`src/lib/env.js`).
- `CLIENT_URL`: links in emails and the only origin Socket.io accepts.

### 6.1 Client (`client/`)
- **Routes** (`src/routes.jsx`), each page loaded on demand: `/` C1 · `/s/:slug` C2 · `/s/:slug/book` C3–C7 · `/m/:token` C8–C10 · `/owner/login` O1 · `/owner` O3–O5 · `/owner/services` O7 · `/owner/staff` O8. `/dev/components` exists only on the dev server.
- **Tokens**: `tailwind.config.js` holds the Figma variables under their Figma names (`brand/primary` → `bg-brand-primary`) and replaces Tailwind's theme, so a value that is not in Figma has no class.
- **API**: only through `src/lib/api.js`. Cookies always, errors as `{ code, message, details }` (plus `NETWORK_ERROR`, `BAD_RESPONSE`), one shared `/auth/refresh` after a 401 `UNAUTHENTICATED`, then the request once more.
- **Money and time**: `src/lib/format.js`. Every time function needs the salon timezone and throws without it.
- **Salon data**: `src/lib/salon.js` keeps the answer of `GET /salons/:slug` in memory for 5 minutes, so C2 → C3 → C4 costs one request. C4 adds one more for the free times (`src/lib/nextFree.js`, never cached). `pages/WithSalon.jsx` handles loading, slow start (after 3 s), 404 and errors for every page that needs a salon.
- **Booking state** lives in the URL: `/s/:slug/book?services=id1,id2&staff=any|id&date=2026-12-14&time=10:30&step=time`. `pages/StepPage.jsx` is the frame of every step. Each tap replaces the history entry, each step adds one, so "back" goes one step back. Unknown or unavailable ids are ignored.
- **Bookings list (O6)**: `src/pages/OwnerBookingsPage.jsx` keeps every filter in the address bar (`?q=&date=&from=&to=&staff=&status=`), `src/lib/bookings.js` turns it into the API query. "today" and "week" stay words in the address. Paging is by page number, so when the total changes between two pages, all loaded pages are read again.
- **Checkout (C7 → C8)**: `src/lib/checkout.js` adds Razorpay's script only on C7 and before `POST /bookings`, so a script that fails never leaves a hold behind. When the popup closes, paid or not, the page goes to `/m/:token`. That page asks `GET /manage/:token` every 2 s for 30 s, then every 10 s if the checkout said "paid" (`src/lib/manage.js`), because only the webhook confirms a payment. The hold timer uses the server's clock (`now` in that answer). Name and mobile number stay in `localStorage`; the email only in the history entry of that tab, for C9 and "Hold again".
- **PWA**: manifest and icons only; no service worker yet.

## 7. Free-tier limits we design around (checked 15 Dec 2026)

| Service | Limit that matters | How we live with it |
|---|---|---|
| Render free web service | Sleeps after 15 min idle, ~1 min wake-up; 750 instance hours / month; filesystem is wiped | `release-holds` keeps it awake from 8 am to 10 pm only (about 450 h), the hours are shared with other services; no files on disk (photos as small URLs or skipped in MVP) |
| MongoDB Atlas free cluster | 512 MB storage, ~100 operations / second, 3-node replica set | Tiny documents, indexes on every query, delete old time blocks |
| Resend free | 3,000 emails / month, 100 / day | Max 3 emails per normal booking (confirm, reminder, cancel), 1 more for a late payment, 1 per move by the salon + 1 daily summary per salon |
| Vercel Hobby | Personal, non-commercial use | Fine for a portfolio demo |
| Razorpay | Test mode is free | No real money; clearly labelled "Demo" in the UI |

Limits change; re-check the provider pages before deploying.

## 8. What this step decided (summary)
1. Monorepo, one React app (customer + owner areas), one Express API, one MongoDB.
2. REST API under `/api`, same origin via Vercel rewrite → httpOnly cookie auth for owners; signed link for customers.
3. Double booking is blocked by the database (15-min blocks + unique index).
4. Payments are confirmed only from the verified Razorpay webhook; holds expire after 10 min via a scheduled job.
5. Scheduled work runs by calling `/jobs/*` from cron-job.org, which also keeps the free server awake during the day.
6. UTC + salon timezone; money in paise.
