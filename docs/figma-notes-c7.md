# Figma notes — C7 Confirm & pay (and C8, C9 in code)

Read once on 2026-12-22 (browser, page 05 UI, node 17:2326), so nobody has to spend Figma MCP calls on it again. Same conventions as `figma-notes-c2-c3.md`.

## Screen (360 × 1304, full scroll)
| Part | Layout | Look |
|---|---|---|
| Header | as C3 | "Confirm & pay", "Glow Unisex Salon · Satellite", Stepper Current=4 |
| Content | vertical, padding 16, gap 16 | the rows below |
| → Banner Info | | "Slot held for you · 09:42 left" / "Finish within 10 minutes. Shreya won't be offered to anyone else until then." |
| → SummaryCard | 328 × 208, padding 16, gap 8, `radius/lg` | `bg/surface`, border 1 `border/default`. Salon `Body/Strong`; "Mon 14 Dec · 10:30 am – 12:15 pm · Shreya" `Caption` `text/secondary`; divider; service rows `Body/Default`; divider; "Total · 1h 45m" `Body/Strong` + `Price`; "Pay now ₹200 · At salon ₹1,419" `Caption` |
| → "Your details" | | `Body/Strong` |
| → Input × 3 | as Input | Name "So the salon knows who is coming" · Mobile number "The salon may call if something changes. No OTP." · Email (optional) |
| → "How do you want to pay?" | | `Body/Strong`, then OptionCard × 3: advance / full / pay at salon |
| → Rules | | `Caption` `text/secondary`: "Free cancellation until 8:30 am on Mon 14 Dec (2 hours before). If the salon cancels, your advance is refunded in full." · lock icon + "Payment opens Razorpay. We never see your card or UPI PIN." |
| StickyFooter | as C3 | "Advance now · ₹1,419 at salon", "₹200", button "Pay ₹200" |

Notes in Figma: the order is what matters first; the footer follows the chosen option; labels are always visible; errors inline plus a Banner on submit; the timer is announced once a minute; more services = more rows in the card; the same card on C9 and C10.

## Decided in code — C7 (`client/src/pages/ConfirmStep.jsx`)
- **No hold timer here.** The hold starts with `POST /bookings`, so before the tap nothing is held and the Banner would not be true. The timer is on C8.
- **Edit links** (not drawn): one each for time, stylist, services. Date and stylist are therefore two rows, and the card is 268 px high with two services. On C8 and C9 it has no links and looks as drawn.
- **The time is checked again on opening.** Not free any more → C5 with "Just booked". The booking is sent with the stylist the card names, also for "Any".
- **Options:** advance only if the salon asks for one and it is smaller than the total; full always (the salon has no setting for it); pay at salon if allowed. The first one is selected.
- **Mobile number:** "+91" is fixed in front. Spaces, a leading 0 or a pasted +91 are fine; 10 digits must be left.
- **Errors** appear on submit: Banner "Check 2 fields", all fields at once, focus on the first wrong one.
- **Cancel line:** start minus `cancellationHours`, in the salon's time zone. If that moment is over: "… can't be cancelled online. Please call the salon."
- **No online payment** (502, or Razorpay's script does not load): "Online payment isn't available right now. You can pay at the salon." The button only selects "Pay at salon"; the customer still confirms.
- **The answer got lost** (no connection after the tap): the form stays, and the next tap gets the same booking, not "Just booked" (`lib/attempt.js`). Also after a reload.
- **After booking** C7 is replaced in the history, so "back" cannot book twice.

## Decided in code — C8 and C9 (`client/src/pages/ManagePage.jsx`)
Built from existing components; the UI design comes later.

| State | Shown |
|---|---|
| Popup finished | "Checking your payment", asks every 2 s for 30 s, then "Check again" |
| Popup closed / payment failed | "Payment cancelled" / "Payment failed", timer, "Try payment again" (same order, no new booking), "Pay at salon instead" if allowed |
| Hold over | "Your 10 minutes are over", "Pick a new time" |
| Paid too late | "Your payment came after the time was released", "Call salon" |
| Booked | C9 "Booking confirmed": card, cancel rule, booking link + Copy |

**Demo checkout** (`components/DemoCheckout.jsx`, only with `PAYMENT_PROVIDER=demo`): a bottom sheet instead of Razorpay's popup. Banner Info "Demo payment — no real money", amount, "Pay ₹200 (demo)", "Simulate failure", "Close". On C7 the Razorpay texts say "demo" then. The page behind is darkened with `text/primary` at 50 %: Figma has no scrim token.

**Not designed:** the demo sheet and a scrim color, Edit links, loading and "couldn't check your time" on C7, the errors above, C8 and C9 in UI.
