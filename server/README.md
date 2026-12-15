# Server (Express + MongoDB)

```bash
npm install
npm test          # unit + integration tests (MongoDB runs in memory, first run downloads it once)
npm run seed      # puts the demo salon "Glow Studio" into MONGODB_URI (dev only)
npm run dev       # http://localhost:4000/api/health
```

Try after seeding:
- `GET /api/salons/glow-studio`
- `GET /api/salons/glow-studio/availability/days?serviceIds=<id>&staffId=any`
- `GET /api/salons/glow-studio/availability?serviceIds=<id>&staffId=any&date=YYYY-MM-DD`
- `POST /api/bookings` (see `docs/08-api.md` §3.4)

## Folders
- `src/models` — Mongoose models (docs/06)
- `src/slots` — pure slot engine: `freeStarts`, `pickStylist`, `dayAvailability` (docs/07)
- `src/services` — database work: loading availability data, creating bookings, claiming time blocks
- `src/routes` — HTTP endpoints (docs/08): `public.js` (customer), `auth.js` (owner login)
- `src/lib` — time zone helpers, error shape, manage-link token, owner auth (JWT cookies, `requireOwner`), rate limit
- `src/seed` — demo data for tests and `npm run seed`
