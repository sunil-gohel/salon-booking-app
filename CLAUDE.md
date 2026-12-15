# CLAUDE.md — Salon Booking App

## Who I am
- Sunil Gohel — Product Designer (5+ yrs UI/UX), learning MERN to move into Frontend / Full Stack / MERN Developer roles.
- This is a **portfolio project** for job applications. GitHub: `sunil-gohel`.
- I want to **learn**, not just get code. Explain every step: *what* we are doing and *why*.

## How to work with me
- Reply in **Hinglish** (Hindi + English mix). Code, comments, commit messages and docs stay in **English** (recruiters read them).
- Work in **small steps, one phase at a time**. Finish a step → explain → wait for my "next". Do not jump ahead.
- Before writing code for a step, give a 3–5 line plan. After writing, tell me how to run/test it and what I learned.
- Prefer simple, readable code over clever code. No unnecessary libraries.
- **Everything must be free** (frontend → backend → DB → deploy). Never add a paid service.
- If a decision has trade-offs, show 2 options in a short table and recommend one.
- Commit after each meaningful step with a clear Conventional Commit message (`feat:`, `fix:`, `docs:`, `chore:`).

## Product (short)
Salon booking web app for small Indian salons.
- **Customer:** find salon → choose services → choose stylist (or "Any") → pick slot → pay (Razorpay test) or "Pay at salon" → confirmation.
- **Salon owner/admin:** services, staff, working hours, bookings, walk-ins, daily view.
- Positioning: simple, commission-free booking link + QR for small salons; customer books without downloading an app, sees final price upfront, even at 11 PM.

Full details: `docs/01-research.md`, `docs/02-ux-phase1.md`, `docs/03-design-inspiration.md`.

## Tech stack (fixed)
| Layer | Choice |
|---|---|
| Frontend | React (Vite) + Tailwind CSS, PWA (installable) |
| Backend | Node.js + Express |
| Database | MongoDB Atlas (free M0) + Mongoose |
| Auth | JWT (access token) + bcrypt |
| Payments | Razorpay **test mode** |
| Email | Nodemailer / Resend free tier |
| Real-time | Socket.io (new booking alert on owner dashboard) |
| Deploy | Vercel (frontend), Render free (backend) |
| Later | React Native (Expo) app on same backend |

Breakpoints: **360 / 768 / 1440**. Design is done by me in Figma.

## Repo structure (monorepo)
```
salon-booking-app/
├── client/     # React + Vite + Tailwind (created in build phase)
├── server/     # Node + Express API (created in build phase)
├── docs/       # research, UX, PRD, schema, API docs, decisions
├── CLAUDE.md
└── README.md
```

## Key product rules (do not break)
- **Slot = a stylist's time**, not the salon's. 3 stylists → 3 bookings possible at 3:00 PM.
- Show only slots that fully fit the total duration of selected services (before breaks/closing).
- Slot is **held for 10 min** during payment; auto-released if payment not done. No double booking (use a DB-level guard).
- Booked slots disappear / strike-through instantly for other customers.
- Total price + duration + cancellation rule visible **before** confirming.
- If the salon cancels → full refund, no fee.
- One reminder only (24h before), with Confirm / Cancel links. No notification spam.
- Must work smoothly on a cheap Android phone on slow 4G (light images, fast load).

## Known gotchas
- Render free instances sleep when idle → in-process `node-cron` is unreliable. Trigger scheduled jobs (reminders, slot release, daily summary) by hitting a protected endpoint from GitHub Actions / cron-job.org.
- WhatsApp Business API is **not free** → MVP uses email + in-app; WhatsApp only via free `wa.me` click-to-chat links.
- Never commit secrets. Use `.env` (git-ignored) + `.env.example`.

## Accounts & environments (no secrets here)
- MongoDB Atlas: project **salon-booking**, cluster **salon-booking** (free tier, AWS Mumbai ap-south-1). Databases: `salon-dev` (local), later `salon-prod`. DB user and password: only in `server/.env`.
- Network Access currently allows only Sunil's home IP. **Before deploy:** create a new DB user with a neutral name and a 24+ char random password, update `server/.env` + Render env, delete the old user (its name was once committed), then add 0.0.0.0/0 for Render.
- `server/.env` exists locally (git-ignored) with MONGODB_URI and generated JWT / link / jobs secrets. Razorpay and Resend keys are still empty.

## Current phase
- [x] Phase 1 — UX discovery: research, problem, personas, flows, MVP scope (see docs)
- [x] Phase 2 — Screen inventory, design system (17 components + 38 icons), all MVP wireframes, 4 key UI screens (Figma) — see `docs/design-system-state.md`
- [ ] Phase 3 — Build plan: architecture, DB schema, API design, weekly roadmap
- [ ] Phase 4 — Build (backend → frontend → payments → PWA → deploy)
- [ ] Phase 5 — Case study + README polish

## Design system rules (always)
Before ANY Figma or UI work, read `docs/04-design-system-rules.md` (12 rules) and `docs/design-system-state.md` (current state, IDs, next step). Update the state file after every step.
