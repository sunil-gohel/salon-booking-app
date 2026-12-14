# 02 — UX Phase 1: Problem, Personas, Flows, Scope

## 1. Problem statements
**Customer:** Customers of small and mid-size salons don't know whether a slot is free or what the final price will be. They have to call (often unanswered) or walk in and wait.

**Owner:** Salon owners manage bookings across WhatsApp, calls and a paper register. This causes double bookings, missed calls, no-shows and wasted staff time.

### How Might We
- HMW let a customer book a confirmed slot in under a minute — even when the salon is closed?
- HMW reduce no-shows without spamming customers?
- HMW show the owner the whole day — bookings + walk-ins — on one screen?
- HMW make the final price clear before the customer commits?

## 2. Personas

| | **Priya — Customer** | **Rakesh — Salon Owner** |
|---|---|---|
| Profile | 27, IT professional, Ahmedabad | 38, unisex salon, 4 staff |
| Device | Mobile (90%), UPI user | Mostly mobile; old laptop at counter |
| Goals | Book a weekend slot fast; know price upfront; book at night | Keep chairs full; fewer no-shows; less phone time |
| Frustrations | Calls go unanswered; waiting at salon; bill surprise | Missed calls while working; WhatsApp bookings get lost; staff clashes; fear of app commissions |
| Tech comfort | High | Medium — big buttons, little typing |
| Design implications | ≤ 4 steps, clear total, guest booking (no app/OTP) | "Today" as home screen, walk-in in 2 taps, instant alerts |

Secondary persona: **Stylist** (no separate login in MVP).

## 3. User flows

**A. Customer booking (core)**
```
Salon link / QR / search → Salon page → Select service(s)
→ Select stylist or "Any (fastest)" → Date (2-week strip, free-count per day)
→ Time (Morning / Afternoon / Evening chips; only slots that fit)
→ Confirm & pay: name + phone (+ email, no OTP) + review (total ₹, duration, deposit, cancellation rule)
  + Pay (Razorpay) OR Pay at salon — all on one screen → Confirmation + "Manage booking" link
```
Stepper = 4 steps: **Services → Stylist → Date & time → Confirm & pay** (meets the "≤ 4 steps" goal for Priya). Details, review and payment were merged on 14 Dec because name + phone are only 2 required fields.

**B. Owner onboarding**
```
Sign up → Salon details (name, address, photos, hours) → Services (name, ₹, duration)
→ Staff (+ working hours, breaks) → Get booking link + QR → Live
```

**C. Owner daily use**
```
Login → Today (stats strip + chair/stylist columns) → New booking alert (live)
→ Check-in / Complete / No-show / Cancel → Add walk-in (who's free now?)
```

**D. Customer manage booking**
```
Email link → Booking details → Confirm / Cancel (within cutoff) → Slot released
```

### Edge cases (must be designed)
- Two customers pick the same slot → first to hold wins; second sees "Just booked — here are nearby times".
- Payment fails / times out (10 min) → slot auto-released, retry option.
- Payment confirms late (UPI) after the hold ended → same slot still free: just confirm; slot taken: offer nearest free time using the same payment, or one-tap refund (C8 · Paid after hold ended).
- Customer cancels after cutoff → rule shown upfront; owner decides fee (MVP: no online fee).
- Salon cancels → full refund + apology message.
- Salon closed / stylist on leave → day disabled, not shown as empty.
- Services longer than remaining time before break/closing → slot not offered.
- Empty states: no services yet, no bookings today, no salons in area.

## 4. Feature scope

| Area | MVP (v1) | Later |
|---|---|---|
| Auth | Owner: email + password (JWT). Customer: guest booking (name + phone) + optional account | Phone OTP, Google login |
| Discovery | Salon public page via link/QR; simple city/area list | Map, ratings sort, near me |
| Salon page | Info, photos, services (₹ + duration), hours | Reviews, offers, gallery |
| Booking | Multi-service, stylist or Any, fitted slots, 10-min hold, cancel | Reschedule, waitlist, queue |
| Payments | Razorpay test (full/advance) + Pay at salon | Refunds via API, wallet |
| Owner | Today view, bookings list, services, staff, hours, walk-ins, check-in | Analytics, staff salary/commission, multi-branch |
| Notifications | Confirmation + one 24h reminder email (Confirm/Cancel links); live in-app alert for owner | WhatsApp, SMS, push |
| Platform | Responsive 360/768/1440 + PWA | React Native (Expo) |

## 5. Automations (from research)

| Automation | When | What it teaches |
|---|---|---|
| Slot hold + DB guard against double booking; strike-through for others | MVP | Transactions, unique indexes, race conditions |
| Auto-release unpaid holds after 10 min | MVP | TTL / scheduled jobs |
| Live new-booking alert on owner dashboard | MVP | Socket.io |
| "Any stylist" → auto-assign first free stylist | MVP | Scheduling logic |
| Confirmation + 24h reminder email with signed Confirm/Cancel links | MVP | Email, cron, signed tokens |
| Daily summary email to owner | MVP+ | Cron + aggregation |
| Walk-in add + who's free + 1-tap check-in | MVP+ | Owner UX |
| Waitlist for cancelled slots | v2 | Queues |
| Win-back ("21 days since your threading") | v2 | Service cycle + cron |
| Hindi / English toggle | v2 | i18n |

**MVP done when:** Priya can book and pay for a slot, and Rakesh sees it live on his Today view and marks it complete.
