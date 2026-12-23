# Figma notes — C8 Payment, C9 Booked, C10 Manage, and the overlays

Read once on 2026-12-23 (browser, page 05 UI, sections `118:1420` and "UI · Overlays"), so nobody has to spend Figma MCP calls on it again.

## Screens (360 × 800, padding 16, gap 16, buttons 8 apart)
| Screen | Header | Content |
|---|---|---|
| C8 Waiting `118:1422` | "Payment", Stepper 4 | Info "Confirming your payment…" / "Keep this page open. Your slot is held · 08:12 left." · SummaryCard · "We check with Razorpay every few seconds. This usually takes under 30 seconds." |
| C8 Failed `118:1535` | same | **Error** "Payment didn't go through" / "No money was taken. If your bank shows a debit, it is refunded automatically in 5–7 days." · Info "Your slot is still held · 06:10 left" · card · "Try again · ₹200", "Use another method", "Pay at salon instead" |
| C8 Cancelled `118:1677` | same | **Warning** "You closed the payment window" / "Nothing was charged." · Info "Slot held for you · 07:55 left" · card · "Continue payment", "Change payment option" |
| C8 Hold expired `118:1812` | same | Warning "Your 10-minute hold ended" / "The slot was released so others could book. You were not charged." · "Still free with Shreya on Mon 14 Dec" + 3 TimeSlotChips · "Hold 10:30 am again", "Pick another day or stylist" |
| C8 Paid after hold ended `118:1938` | same | Warning "Your payment came in after the hold ended" / "Someone else booked 10:30 am with Shreya. Your ₹200 is safe." · "Use your ₹200 for another time" + chips · "Book 11:15 am with this ₹200", "Refund my ₹200" · "Refunds reach your bank or UPI in 5–7 working days. We email you the refund ID." |
| C9 Confirmed `118:2065` | "You're booked!", no Stepper | Success "Booking confirmed" / "Mon 14 Dec · 10:30 am with Shreya at Glow Unisex Salon." · card · "₹200 paid · ₹1,419 to pay at the salon" · "Add to calendar", "Get directions", "Manage booking" · "We emailed your booking link to priya@example.com. Bookmark this page to change or cancel later." |
| C10 Manage `118:2200` | "Your booking" | card · "₹200 paid · ₹1,419 at the salon" · "Yes, I'm coming", "Get directions", "Cancel booking" · "Free cancellation until 8:30 am today (2 hours before). Your ₹200 advance is refunded." |
| C10 Coming confirmed `118:2328` | same | Success "Thanks — the salon knows you're coming" · card · "Get directions", "Cancel booking" · "Free cancellation until 8:30 am today." |
| C10 Past cutoff `118:2455` | same | card · Info "Free cancellation ended at 8:30 am" / "To change plans now, please call the salon." · "Call salon", "Get directions" |
| C10 Cancelled `118:2582` | same | Success "Booking cancelled" / "Your ₹200 refund is on its way (5–7 working days)." · card · "Book again" |

Designer's notes: 1. The hold timer lives on C8 only and uses server time. 2. Waiting: poll every 2 s, at most 30 s, then "Still confirming — we will email you" and poll slower; never say "paid" from the browser alone. 3. Failed = red, cancelled = amber; both keep the hold and say how long. 4. Hold expired: the same time if still free, else the nearest; "not charged" is said first. 5. Paid after hold ended: money first, then rebook or refund, one tap each. 6. C9: success in the banner, then what to do next; Add to calendar = `.ics`. 7. "Cancel booking" is a Ghost button with the refund rule next to it; after the cutoff "Call salon" takes its place. 8. Status banners use `role="status"`; timers are announced only at 5 min and 1 min.

## Overlays
- **One Sheet for all**: `overlay/scrim` (#1A1716 at 50 %, the same as in code), `bg/surface`, radius 16 on top, handle, padding 16. Esc or a tap on the scrim closes; focus trapped; focus returns to the opener.
- **Demo checkout** `118:2713`: "Demo checkout", "Glow Unisex Salon · Advance", Info "Demo payment — no real money" / "This portfolio app uses a test checkout. Nothing is charged.", "Pay now ₹200", three buttons. Close = Cancelled (amber) on C8.
- **Account menu** `118:2773`: salon name, email, Today, Bookings, Services, Staff, Share link, Settings (order of the sidebar, with its icons), divider, "Log out", "Log out everywhere", "“Log out everywhere” signs out every phone and laptop right away." No bell. The same sheet is behind the menu button of every owner page up to 767 px; there are no links under the page any more. From 768 the sidebar has the same list (`components/ownerPages.js`). All pages are always in it (step 10c); the one that is open has `aria-current="page"` and the highlight of the sidebar, and a tap on it only closes the menu. After a tap on another one the focus is on the heading of the new page.
- **Cancel confirm** `118:3652` (added and read 2026-12-23): "Cancel this booking?", "Mon 14 Dec · 10:30 am with Shreya" in `text/secondary` (4 under the title), Info Banner "You'll get your ₹200 back" / "Refunds reach your bank or UPI in 5–7 working days.", "Yes, cancel booking" (primary), "Keep my booking" (ghost), gaps 16. Note 5: a second step because it cannot be undone; the money comes right after the question; "Keep my booking" is the safe way out; same pattern for the owner in O4. In code: `CancelSheet.jsx` for both.

## In code
`pages/ManagePage.jsx` (loads and decides), `PaymentStates.jsx` (C8), `BookingStates.jsx` (C9, C10), `ManageFrame.jsx`, `lib/manage.js` (polling), `lib/book.js`, `lib/calendar.js`.

- **C9 or C10?** The same address. C9 for who has just booked on this device, C10 for the link in the email. "Manage booking" adds a history entry, so "back" returns to C9.
- **Polling**: every 2 s for 30 s, then every 10 s, at most 20 minutes, then "Check again". If the hold ends while a payment is being confirmed, the page keeps waiting and never says "not charged".
- **Timer for screen readers**: the running seconds are hidden from them; they hear "until 10:15 am" once, and "5 minutes left to pay" / "1 minute left to pay" when that moment passes.
- **News is read with the heading**: a new state moves the focus to the `h1`, which is described by the banner.
- **Hold again** is one tap: a new booking with the name and number from C7, and straight to the payment. They are kept only in this tab's history entry. Opened from the link they are unknown: then the button says "Book 10:30 am again" and leads to C7.
- **Three chips** = the nearest to the old time, same stylist, same day. The chosen one (looks of Selected) is the same time or the closest one.
- **`.ics`** without the booking link: calendars are often shared, and the link can cancel the visit.
- **The API got four additions** for these screens (`docs/08-api.md` §3.6): `staffId` + `serviceIds`, `confirmedByCustomer`, `cancelledBy`, and `refund` / `latePayment`.

## Different from Figma, on purpose
- "We email you the refund ID" is left out: no email contains it.
- The email line on C9 only if an address was given, and "we will email you" too. The API never sends the address: the link may be passed on.
- "Pay now ₹200 · At salon ₹1,419" in the card only on C8. On C9 and C10 the money is paid, and the line under the card says so.
- The two messages that must start with the money do: "You were not charged. …" and "Your ₹200 is safe. …" (notes 4 and 5; the screens have them second).
- C10 Coming confirmed also shows what is paid and the refund rule (note 7: always next to "Cancel booking").

## Not designed, built from existing parts: please check
- "Cancel this booking?" when nothing was paid: the Banner says "You have nothing to pay".
- Decided 2026-12-23: no "Use another method" (the methods are chosen inside the Razorpay window) and no "Change payment option". Failed and cancelled both have the payment button and "Pay at salon instead", the second only if the salon allows it. Still to change in Figma.
- Link opened later while the hold runs ("Payment not finished"), no free time left that day, refund started / delayed / done, cancelled by the salon, visit over.
- The account menu has a "Close" button that shows only when it has the keyboard focus (phones with a screen reader have no Esc).
