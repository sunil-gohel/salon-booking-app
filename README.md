# Salon Booking App

SalonBook — salon booking app (portfolio project)

A commission-free booking web app for small Indian salons — customers book a slot (even at 11 PM) without downloading an app and see the final price upfront; owners manage today's bookings, walk-ins and staff from one screen.

> 🚧 Work in progress — built end-to-end (UX research → design → full-stack build) as a portfolio project.

## Tech stack
React (Vite) · Tailwind CSS · PWA · Node.js · Express · MongoDB · JWT · Razorpay (test mode) · Socket.io · Vercel · Render

## Docs
- [Research](docs/01-research.md)
- [UX Phase 1 — problem, personas, flows, scope](docs/02-ux-phase1.md)
- [Design inspiration](docs/03-design-inspiration.md)
- [Design system rules](docs/04-design-system-rules.md)
- [Architecture](docs/05-architecture.md) · [Database schema](docs/06-database-schema.md) · [Slot engine](docs/07-slot-engine.md) · [API](docs/08-api.md)

## Run it locally
You need Node.js 24 (or 22.22.2+) and a MongoDB connection string (a free Atlas cluster is fine).

**1. API** (terminal 1)
```bash
cd server
npm install
cp .env.example .env   # fill in MONGODB_URI and the secrets
npm run seed           # demo salon "glow-studio"
npm run dev            # http://localhost:4100
```
### Payments: demo mode
By default (`PAYMENT_PROVIDER=demo`) online payment is a demo: a "Demo checkout" sheet lets you pay, fail or close, and **no money moves**. No Razorpay account is needed, only a random `RAZORPAY_WEBHOOK_SECRET` in `server/.env`. Behind the sheet it is the real flow: a signed webhook confirms the booking, holds run out after 10 minutes, refunds and late payments work.

With Razorpay test keys: set `PAYMENT_PROVIDER=razorpay` and the three `RAZORPAY_…` values. `npm run tunnel` in another terminal gives Razorpay's webhook a public URL (needs `cloudflared`); stop it after testing. Details: [API §3.5b](docs/08-api.md).

**2. Client** (terminal 2)
```bash
cd client
npm install
npm run dev            # http://localhost:5180
```
The dev server passes `/api` on to `localhost:4100`, so app and API share one origin, like in production, and the login cookies work. Both ports must be free. Another API address: `VITE_API_PROXY=http://localhost:4200 npm run dev`.

| Page | What |
|---|---|
| `/s/glow-studio` | Salon page (customer) |
| `/owner` | Owner dashboard |
| `/dev/components` | All UI components with every Figma variant (dev server only, not in the build) |

**Tests and build**
```bash
npm test               # in server/ or client/
npm run build          # in client/ → client/dist
```

## Roadmap
- [x] Phase 1 — UX discovery
- [x] Phase 2 — Screens + design system (Figma)
- [x] Phase 3 — Architecture, schema, API design
- [ ] Phase 4 — Build & deploy (API done, client: customer booking and payment done, manage booking next)
- [ ] Phase 5 — Case study

## Author
Sunil Gohel — Product Designer → Full Stack Developer · [LinkedIn](https://www.linkedin.com/in/sunil-gohel-9949ba147/) · [GitHub](https://github.com/sunil-gohel)
