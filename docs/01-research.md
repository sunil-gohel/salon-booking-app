# 01 — Research (Dec 2026)

Lightweight, desk-based research: competitor reviews, Indian salon industry content, and a sweep of Instagram reels/posts for "salon booking app". Goal: understand real customer and owner pain before designing.

> Note: several India stats come from salon-software vendors' blogs (DINGG, Zenoti). Treat numbers as directional, not exact.

---

## 1. Customer pain points

| Pain | Evidence |
|---|---|
| **Waiting** at the salon | Zenoti consumer survey: waiting around for the appointment is the biggest frustration for salon/spa customers. |
| **Can't book when the salon is closed** | Zenoti: ~69% of salon/spa customers skipped booking because it was hard; customers pick salons that let them book at 11:30 PM. |
| **Price surprise** | Indian salon founders report customers' experience of a service starting at one price and ending at another. |
| **Last-minute cancellations & unfair fees** | Urban Company reviews (Trustpilot, consumercomplaints.in): last-minute cancellations, fees charged even when the company cancelled. |
| **No human support** | Urban Company users: only option-based chat, no executive. |
| **Forced app download** | Booksy reviewer: forcing clients to download the app to manage a booking is a big no. |
| **Clunky customer app → back to phone** | Booksy: some customers call instead because the client app feels clunky. |
| **Notification spam** | Fresha: a client got 4 reminders within 30 minutes. |

## 2. Salon owner pain points

| Pain | Evidence |
|---|---|
| **No-shows** | DINGG: 30–32% no-shows in peak season; structured reminders bring it from ~25% to under 8%. |
| **WhatsApp / phone / register chaos** | No automatic follow-up when bookings happen on WhatsApp or calls → customer forgets. |
| **Missed calls during busy hours** | Phone goes unanswered while working → lost bookings. |
| **Commission & hidden fees** | Fresha owners: charged marketplace fees even for clients who booked via the salon's own QR code; "Book Now" buttons sending clients to the marketplace. |
| **Software too expensive** | ₹5K/month software that brings ~10 extra bookings barely breaks even. |
| **Cheap phones, slow internet** | Booking flow should work on an old budget Android on slow 4G. |
| **Tier-2 salons skip websites** | Bookings come straight through WhatsApp and Instagram bio links. |

## 3. Instagram sweep — what automations sellers show

Search: "salon booking app" (24 posts/reels reviewed, frames + captions; no audio).

**Most instructive reels**
- **smartrevenue.ai** (1,600+ comments) — 4 automations for parlours:
  1. *Missed call → WhatsApp auto-reply* with service buttons → slot buttons → "Booking confirmed".
  2. *Reminder + waitlist* — "Kal 4 baje aapki Facial hai" with Confirm / Reschedule / Cancel; cancelled slot offered to waitlist.
  3. *Repeat + win-back* — "21 din ho gaye, threading due hai" with Aaj / Kal / Weekend; list of customers not seen in 75 days.
  4. *Offers + birthday + review* — festival combos, birthday discount, post-visit review request.
- **pws.coding — "Mera Salon"** — HI/EN toggle, "Open now · Closes 21:00", service cards with duration + ₹ price, calendar + time chips, **name + phone only, no OTP, booking link sent**, owner alerted instantly, booked slot **struck through** for others; walk-ins, billing, daily earnings, staff commission.
- **ELPOIR Business** — online + walk-in + phone bookings in one diary, 1-tap check-in, instant new-booking alert, staff salary/leave/access, "Pay at salon, no card", offers to fill empty slots, salon page + QR, **AI setup from a photo of the rate list**.

**Other patterns**
- zoie.app — reads live calendar, offers only open slots, no double booking.
- scalerevenue.ai — auto-assign stylist, WhatsApp confirmation, 24h reminder, tablet check-in notifies barber, feedback + rebook.
- Neexkart X — 2h reminder, waitlist, 30-day follow-up, daily report to owner.
- Fade UI kit — "Any available professional — fastest option, next slot today".
- bookingproai — AI receptionist answering calls 24/7. fiza_ismail.ai — n8n + Claude WhatsApp agent booking into Google Calendar.
- Ehleqli — join the queue remotely.

**Local competitors (Ahmedabad)**
- **Trakky** — discover, compare & book salons; city picker home.
- **StyloSynk** — pitches 3 problems: *Intezaar* (waiting), *Staff ka hisaab*, *Customer wapas nahi*; Refer & Earn.

**Insight:** Instagram is mostly B2B selling to owners; the customer's voice lives in app-store / Trustpilot reviews.

## 4. Market gap & positioning
- Global tools (Fresha, Booksy): powerful, but commission/hidden-fee fear, marketplace steals the relationship.
- Indian salon software (DINGG, MioSalon, ELPOIR): owner-side ERP focus.
- Urban Company: at-home, heavy trust/cancellation complaints.

**Our positioning:** *A simple, commission-free booking link for small Indian salons. Customers book without downloading an app — even at 11 PM — and see the final price upfront. Owners see today on one screen and lose fewer customers to no-shows.*

## Sources
- Zenoti consumer surveys — zenoti.com/thecheckin (salon booking survey data, 2024 Salon & Spa Survey)
- Fresha reviews — Capterra, Software Advice
- Booksy reviews — Trustpilot, BusinessCloud
- Urban Company reviews — Trustpilot, consumercomplaints.in, Business Today
- DINGG blogs on Indian salon operations — dingg.app/blogs
- The Better India — GK Studio salon pricing transparency
- Instagram posts: @smartrevenue.ai, @pws.coding, @elpoir_official, @zoie.app, @scalerevenue.ai, @neexkartxdevelopment, @bookingproai, @fiza_ismail.ai, @trakky_india, @stylosynk, @ehleqli, @yaqoob_developer
