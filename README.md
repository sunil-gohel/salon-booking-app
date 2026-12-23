# SalonBook

Online booking for small salons. Customers pick a service, a stylist and a time from one link, without an app or a login, and see the final price first. The salon sees the visit on its dashboard at once, next to its walk-ins.

A portfolio project, from research and UX over the design system in Figma to the running app. Designed and built by **Sunil Gohel**, product designer moving into full stack development: [LinkedIn](https://www.linkedin.com/in/sunil-gohel-9949ba147/) · [GitHub](https://github.com/sunil-gohel).

> Not deployed yet: the link to the live demo comes here. Until then it [runs on your computer](#run-it-locally).

![Today in the owner dashboard: how many bookings, who is waiting, who is in the chair, one column per stylist](client/public/screens/today-wide.webp)

<img src="client/public/screens/date-time-512.webp" width="256" alt="Customer on a phone: pick date and time"> <img src="client/public/screens/today-512.webp" width="256" alt="Owner on a phone: today's bookings">

## What it does
**Customer**
- Services → stylist (or "any") → date and time → pay. Only times that fit the whole visit are shown.
- A time is held for 10 minutes while the customer pays, then it is free again.
- Pay an advance, everything, or at the salon. Total, duration and the cancellation rule are there before the last tap.
- Confirm or cancel the visit from a private link. One reminder, 24 hours before.

**Salon**
- Today: who is waiting, in the chair, to check out, and what was taken. New bookings show up without a reload.
- Walk-ins in a few taps, in the same calendar. Move, cancel (with refund), no-show.
- Services, staff with their hours and days off, opening hours, closed dates, booking rules.
- A booking link with a QR code and a poster to print.

**Demo salon**: "Glow Unisex Salon" with a full day of bookings, whatever the time is. One tap opens its dashboard as the owner. It resets every night.

## How it is built
React 19 (Vite) · Tailwind CSS 4 with the design tokens from Figma · Node.js · Express 5 · MongoDB (Mongoose) · Socket.io · JWT in httpOnly cookies · Vitest. Made for Vercel, Render and MongoDB Atlas, all on free plans.

```mermaid
flowchart LR
  C[React app<br/>customer + owner] -->|/api| X[Express API]
  X --> D[(MongoDB)]
  X -->|booking created / changed| S[Socket.io]
  S -->|live| C
  J[Scheduled jobs] -->|secret header| X
  X --> P[Payments<br/>demo or Razorpay test]
  X --> M[Email<br/>log or Resend]
```

Some decisions worth a look:
- **No double bookings, guaranteed by the database.** A visit claims 15-minute blocks of one stylist; a unique index lets only one booking have each block, even if two people tap in the same second. [Slot engine](docs/07-slot-engine.md)
- **A payment is confirmed by a signed webhook**, never by the browser. The demo payment takes the same way. [API](docs/08-api.md)
- **One link instead of an account**: signed, tied to one booking, and valid until a day after the visit.
- **Rate limits behind two proxies**, without trusting a header that anybody can write. [Deploy](docs/09-deploy.md)

## Run it locally
You need Node.js 24 (or 22.22.2+) and a MongoDB connection string (a free Atlas cluster is fine).

**1. API** (terminal 1)
```bash
cd server
npm install
cp .env.example .env   # fill in MONGODB_URI and the secrets; DEMO_MODE=true for the demo salon
npm run dev            # http://localhost:4100
```
If something is missing in `.env`, the server stops and names it.

**2. Client** (terminal 2)
```bash
cd client
npm install
npm run dev            # http://localhost:5180
```

| Page | What |
|---|---|
| `/` | Home, with both sides of the demo salon (needs `DEMO_MODE=true`) |
| `/s/glow-unisex` | Booking as a customer |
| `/owner` | Owner dashboard |
| `/dev/components` | All UI components with every Figma variant (dev server only, not in the build) |

The dev server passes `/api` on to `localhost:4100`, so app and API share one origin, like in production, and the login cookies work. Both ports must be free. Another API address: `VITE_API_PROXY=http://localhost:4200 npm run dev`. `npm run seed` in `server/` adds a second, smaller salon (`/s/glow-studio`).

**Tests and build**
```bash
npm test               # in server/ or client/; the server tests bring their own MongoDB
npm run build          # in client/ → client/dist
```

### Payments
`PAYMENT_PROVIDER=demo` (default): a "Demo checkout" sheet lets you pay, fail or close. No account is needed, only a random `RAZORPAY_WEBHOOK_SECRET` in `server/.env`. Behind the sheet it is the real flow: signed webhook, holds that run out, refunds, late payments.

With Razorpay test keys: `PAYMENT_PROVIDER=razorpay` and the three `RAZORPAY_…` values. `npm run tunnel` in another terminal gives Razorpay's webhook a public URL (needs `cloudflared`); stop it after testing. Details: [API §3.5b](docs/08-api.md).

## Limits
- **Payments are a demo.** No real money moves. The code for Razorpay's test mode is there, but was never run with real test keys.
- **Emails only reach one test inbox**, because there is no verified domain. The password reset is not sent to other inboxes at all, and the demo salon sends no emails.
- **Everybody shares the demo salon**, so do not enter real details. Its opening hours, address and login cannot be changed.
- **The free server can sleep.** The first visit may then take up to a minute; the app says so.
- One time zone per salon, English only, no app for the phone yet (it can be added to the home screen).

## Docs
[Research](docs/01-research.md) · [UX: problem, personas, flows, scope](docs/02-ux-phase1.md) · [Design inspiration](docs/03-design-inspiration.md) · [Design system rules](docs/04-design-system-rules.md) · [Architecture](docs/05-architecture.md) · [Database schema](docs/06-database-schema.md) · [Slot engine](docs/07-slot-engine.md) · [API](docs/08-api.md) · [Deploy](docs/09-deploy.md)

## Roadmap
- [x] UX discovery, screens and design system (Figma)
- [x] Architecture, schema, API
- [x] Customer booking, manage booking, owner dashboard, demo salon
- [ ] Deploy
- [ ] Case study
