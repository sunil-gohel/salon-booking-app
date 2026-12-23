# 06 — Database schema (Phase 3 · Step 2)

MongoDB Atlas (free cluster) + Mongoose. Seven collections. Every field below is used by a screen or a rule; if nothing uses it, it is not here.
Builds on `05-architecture.md` (15-min time blocks, holds, webhook, UTC + paise).

## 1. Collections at a glance

```mermaid
erDiagram
  OWNER ||--|| SALON : runs
  SALON ||--o{ SERVICE : offers
  SALON ||--o{ STAFF : employs
  STAFF }o--o{ SERVICE : "can do"
  SALON ||--o{ BOOKING : receives
  STAFF ||--o{ BOOKING : serves
  BOOKING ||--o{ TIMEBLOCK : "claims 15-min"
  BOOKING ||--o{ PAYMENT : "paid by"
```

| Collection | One document = | Main screens |
|---|---|---|
| `owners` | A salon owner's login | O1 |
| `salons` | One salon + its rules | C2, O2, O9, O10 |
| `services` | One service with price + duration | C2, C3, O7 |
| `staff` | One stylist + working hours, breaks, leave | C4, O8, slot engine |
| `bookings` | One visit (online or walk-in) | C7–C10, O3–O6 |
| `timeblocks` | 15 minutes of one stylist's time that is taken | Double-booking guard |
| `payments` | One Razorpay order / payment / refund | C7, C8, webhook |

No `customers` collection in MVP: customers book as guests. "3rd visit" in O4 is a count of bookings with the same phone in that salon.

## 2. Conventions
- `_id` is a MongoDB ObjectId; references are named `salonId`, `staffId`, … (ObjectId).
- Every document has `createdAt` / `updatedAt` (Mongoose `timestamps: true`).
- **Times** are `Date` in UTC. Clock-only values that repeat weekly (opening hours, breaks) are strings `"HH:mm"` in the salon's local time, because "10:00 every Monday" is not a single moment.
- **Money** is an integer in paise (`71900` = ₹719).
- **Durations** are integer minutes.
- Soft delete with `isActive: false` for services and staff, so old bookings still point to something.

## 3. Collections

### 3.1 `owners`
| Field | Type | Why |
|---|---|---|
| name | String, required | Shown in emails |
| email | String, required, lowercase, **unique** | Login (O1) |
| passwordHash | String, required | bcrypt hash, never the password |
| phone | String | Shown to customers to call the salon |
| salonId | ObjectId → salons | One owner = one salon in MVP |
| tokenVersion | Number, default 0 | Bump to log out all devices (every access, refresh and socket token carries it) |
| failedLogins, lockedUntil | Number, Date | "After 5 tries, wait 10 minutes" (O1) |
| isDemo | Boolean | The shared owner of the demo salon: no password, no reset, no "log out everywhere" |
| resetTokenHash, resetExpiresAt | String, Date | "Forgot password": SHA-256 of the token in the email (never the token) and its end after 30 minutes. Both are removed when it is used. Sparse index on the hash |

### 3.2 `salons`
| Field | Type | Why |
|---|---|---|
| name | String, required | C2 header |
| slug | String, required, **unique** | Booking link `salonbook.in/s/glow-unisex` (O10) |
| address | `{ line, area, city }` | C1 / C2 |
| phone | String | "Call salon" (C10, O4) |
| timezone | String, default `"Asia/Kolkata"` | Slot engine works in local time |
| openingHours | `[{ day: 0–6, open: "10:00", close: "21:00", closed: Boolean }]` | "Open now · Closes 9 pm", slot engine |
| closedDates | `[String "YYYY-MM-DD"]` | Holidays → DateChip "Closed" |
| settings.cancellationHours | Number, default 2 | Cancellation rule for new bookings (C7); each booking keeps its own (§3.5) |
| settings.bookingWindowDays | Number, default 14 | How far ahead the date strip goes |
| settings.advance | `{ enabled: Boolean, amountPaise: Number }` | C7 option "Pay ₹200 advance" |
| settings.payAtSalonAllowed | Boolean | C7 option "Pay at salon" |
| settings.dailySummaryEmail | Boolean | O9 toggle |
| photos | `[String]` (URLs, max 3) | C2; small images only (slow 4G) |
| isDemo, demoDate | Boolean, String "YYYY-MM-DD" | Only the demo salon (docs/08 §3.11): no emails, some settings locked; the day its bookings were written for |
| lastSummaryDate | String "YYYY-MM-DD" (salon-local) | One daily summary email per day |
| isLive | Boolean, default false | Link works only after onboarding (O2) |

Hold time is a constant in code (10 min), not a setting, so the backend stays simple (decided in O9).

### 3.3 `services`
| Field | Type | Why |
|---|---|---|
| salonId | ObjectId, required | Owner |
| name | String, required | "Haircut & blow dry" |
| category | String | Groups in C3 ("Hair", "Skin & massage") |
| durationMin | Number, required, 5–480 | Slot engine needs it |
| pricePaise | Number, required, ≥ 0 | Price shown before booking |
| isActive | Boolean, default true | O7 "shown online" toggle |
| sortOrder | Number | Owner's order in the list |

### 3.4 `staff`
| Field | Type | Why |
|---|---|---|
| salonId | ObjectId, required | Owner |
| name | String, required | C4, BookingCard |
| role | String | "Hair & colour" (O8) |
| serviceIds | `[ObjectId → services]` | Who can do what (C3 meta "Shreya, Ravi"; slot engine) |
| weeklyHours | `[{ day: 0–6, start: "10:00", end: "20:00" }]` | Working hours (O8) |
| breaks | `[{ day: 0–6, start: "14:00", end: "15:00" }]` | Grey break block (O3), slot engine |
| leaves | `[{ date: "YYYY-MM-DD", reason: String }]` | Leave chip (O8); whole day blocked |
| isActive | Boolean, default true | Stylist left → hide, keep history |
| sortOrder | Number, default 0 | Order in C4 / O3 columns; last tie-break for "Any stylist" (docs/07 §5). Added in Phase 4 Step 2 |

Why `serviceIds` lives on staff, not on services: the owner edits skills per person in O8, and the slot engine starts from "which stylists can do all selected services?".

### 3.5 `bookings`
| Field | Type | Why |
|---|---|---|
| salonId, staffId | ObjectId, required | Who and where |
| source | `"online" \| "walk_in"` | Walk-ins (O5) skip payment and hold |
| customer | `{ name, phone, email? }` | Guest booking (C7); phone required, email optional |
| items | `[{ serviceId, name, durationMin, pricePaise }]` | **Snapshot** at booking time: if the owner changes a price later, old bookings keep the price that was agreed |
| start, end | Date (UTC) | Time range; `end = start + sum(durationMin)` |
| totalPaise | Number | SummaryCard total |
| payment | `{ mode: "advance" \| "full" \| "at_salon", paidPaise, dueAtSalonPaise }` | "₹200 paid · ₹1,419 to collect" (BookingCard) |
| status | see §4 | StatusPill, owner actions |
| cancellationHours | Number | **Snapshot** of the salon's rule at booking time: a new rule in O9 is only for new bookings. Missing on bookings made before 2026-12-23, see docs/08 |
| holdExpiresAt | Date | Only while `status = "held"` (10 min) |
| manageTokenVersion | Number, default 0 | Bump to invalidate old "Manage booking" links |
| reminderSentAt | Date | Exactly one reminder (24 h before) |
| idempotencyKey | String, `select: false` | The client's UUID for one booking attempt; a retry finds this booking (docs/08 §3.4). Missing for walk-ins |
| cancelledBy, cancelReason | `"customer" \| "salon"`, String | Salon cancel → full refund |
| history | `[{ status, at, by }]` | Audit trail for disputes; small |

### 3.6 `timeblocks` (the double-booking guard)
| Field | Type | Why |
|---|---|---|
| staffId | ObjectId, required | Whose time |
| start | Date, required, aligned to :00/:15/:30/:45 | Which 15 minutes |
| bookingId | ObjectId → bookings | Who owns this block |
| expiresAt | Date | Auto-delete (TTL index) |

- **Unique index `{ staffId: 1, start: 1 }`** — a second hold on the same stylist minutes fails with a duplicate-key error → API returns 409 "Just booked — here are nearby times".
- A booking claims `ceil(totalMinutes / 15)` blocks (1h 45m → 7 blocks; a 20-min service → 2 blocks = 30 min).
- **TTL index on `expiresAt`**: hold blocks get `expiresAt = holdExpiresAt`, so MongoDB frees them by itself (runs about once a minute) even if the release job is late. On confirm, `expiresAt` is moved to `end + 1 day`, so past blocks also clean themselves up and storage stays small.

| Option | Good | Bad |
|---|---|---|
| **15-min blocks (chosen)** | Few documents, slot starts every 15 min (what salons use), small services get a natural buffer | A 20-min service holds 30 min |
| 5-min blocks | Exact durations | 3× more documents and inserts; Atlas free has ~100 ops/sec |

### 3.7 `payments`
| Field | Type | Why |
|---|---|---|
| bookingId, salonId | ObjectId | Link |
| razorpayOrderId | String, **unique** | Created when Pay is tapped |
| razorpayPaymentId | String, **unique, sparse** | Set by the webhook; unique = the same webhook processed twice does nothing (idempotent) |
| amountPaise | Number | ₹200 advance or full |
| status | `"created" \| "captured" \| "failed" \| "refunded"` | C8 states |
| refundId | String | "Refund ID sent to your email" |
| refundStatus | `"pending" \| "processed" \| "failed" \| "needs_attention"` | `failed` → the retry-refunds job; `needs_attention` after 5 tries → O3, the owner can retry |
| refundAttempts, refundTriedAt | Number, Date | Max 5 tries, at least 25 min apart |
| lateAfterHold | Boolean | C8 · Paid after hold ended |
| lateChoice | `"rebook" \| "refund"` | Claimed atomically, so never both |
| amountMismatch | Boolean | Captured amount ≠ order amount: not booked, a human must look |

## 4. Booking status lifecycle

```mermaid
stateDiagram-v2
  [*] --> held: customer taps Pay (online)
  [*] --> booked: Pay at salon / walk-in scheduled
  [*] --> in_chair: walk-in "start now"
  held --> booked: webhook payment.captured
  held --> expired: 10 min passed, no payment
  expired --> booked: late payment, slot still free
  booked --> waiting: owner taps Check in (customer arrived)
  waiting --> in_chair: service starts
  booked --> in_chair: service starts
  in_chair --> completed: owner taps Complete
  booked --> cancelled: customer (before cutoff) or salon
  booked --> no_show: owner taps No-show
  completed --> [*]
```

StatusPill mapping: `booked` → Booked · `waiting` → Waiting · `in_chair` → In chair · `completed` → Completed · `cancelled` → Cancelled · `no_show` → No-show. `held` and `expired` are never shown to the owner.

## 5. Indexes (each one serves a real query)

| Collection | Index | Used by |
|---|---|---|
| owners | `{ email: 1 }` unique | Login |
| salons | `{ slug: 1 }` unique | Open booking link |
| services | `{ salonId: 1, isActive: 1, sortOrder: 1 }` | C3 list, O7 |
| staff | `{ salonId: 1, isActive: 1 }` | C4, slot engine |
| bookings | `{ salonId: 1, start: 1 }` | O3 Today, O6 by date |
| bookings | `{ staffId: 1, start: 1 }` | Stylist column, slot engine |
| bookings | `{ salonId: 1, "customer.phone": 1 }` | O6 search, "3rd visit" |
| bookings | `{ status: 1, holdExpiresAt: 1 }` | Release-holds job |
| bookings | `{ status: 1, start: 1, reminderSentAt: 1 }` | Reminder job |
| bookings | `{ salonId: 1, idempotencyKey: 1 }` **unique, partial** (only documents with a key) | Retry of `POST /bookings`. Not `sparse`: a compound sparse index also holds documents that have only the `salonId`, so a second walk-in would be a duplicate |
| timeblocks | `{ staffId: 1, start: 1 }` **unique** | Double-booking guard + free-slot lookup |
| timeblocks | `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 0`) | Auto-release |
| payments | `{ razorpayOrderId: 1 }` unique, `{ razorpayPaymentId: 1 }` unique sparse | Webhook |
| payments | `{ refundStatus: 1, refundTriedAt: 1 }` | Retry-refunds job, O3 count |

## 6. Example booking document

```json
{
  "_id": "6761a0f2c1d4e5f6a7b8c9d0",
  "salonId": "6760f1aa0b1c2d3e4f5a6b7c",
  "staffId": "6760f1aa0b1c2d3e4f5a6b81",
  "source": "online",
  "customer": { "name": "Priya Shah", "phone": "+919825012345", "email": "priya@example.com" },
  "items": [
    { "serviceId": "6760f1aa0b1c2d3e4f5a6b90", "name": "Haircut & blow dry", "durationMin": 45, "pricePaise": 71900 },
    { "serviceId": "6760f1aa0b1c2d3e4f5a6b91", "name": "Hair spa", "durationMin": 60, "pricePaise": 90000 }
  ],
  "start": "2026-12-15T05:00:00.000Z",
  "end": "2026-12-15T06:45:00.000Z",
  "totalPaise": 161900,
  "payment": { "mode": "advance", "paidPaise": 20000, "dueAtSalonPaise": 141900 },
  "status": "booked",
  "manageTokenVersion": 0,
  "history": [
    { "status": "held", "at": "2026-12-14T15:02:10.000Z", "by": "customer" },
    { "status": "booked", "at": "2026-12-14T15:04:41.000Z", "by": "razorpay" }
  ]
}
```
(`05:00Z` = 10:30 am IST.)

## 7. Size check (Atlas free = 512 MB)
A booking is ~1 KB. A busy salon with 60 bookings/day → ~22,000 bookings a year ≈ 22 MB. Time blocks are deleted a day after the visit. One salon fits for years; ten demo salons still fit comfortably.

## 8. Decisions in this step
1. Seven collections; customers are guests (no customer accounts in MVP).
2. Booking `items` are a snapshot of name, duration and price.
3. Weekly hours and breaks are `"HH:mm"` strings in salon time; real moments are UTC `Date`s.
4. Double booking is stopped by `timeblocks` with a unique index on `{ staffId, start }`, 15-minute blocks.
5. TTL index frees expired holds automatically; the release job is the second safety net.
6. Webhook is idempotent thanks to the unique `razorpayPaymentId`.
