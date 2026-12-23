# Figma notes — C7 Confirm & pay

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
- **"Change"** (SummaryCard, Type "Booking with change", 328 × 316): one link each for time, stylist and services, to C5, C4 and C3. Rows 36 high, gap 8, so each link has a target of 44. Screen readers hear "Change time", "Change stylist", "Change services". C8, C9 and C10 use Type "Booking" without links.
- **The time is checked again on opening.** Not free any more → C5 with "Just booked". The booking is sent with the stylist the card names, also for "Any".
- **Options:** advance only if the salon asks for one and it is smaller than the total; full always (the salon has no setting for it); pay at salon if allowed. The first one is selected.
- **Mobile number:** "+91" is fixed in front. Spaces, a leading 0 or a pasted +91 are fine; 10 digits must be left.
- **Errors** appear on submit: Banner "Check 2 fields", all fields at once, focus on the first wrong one.
- **Cancel line:** start minus `cancellationHours`, in the salon's time zone. If that moment is over: "… can't be cancelled online. Please call the salon."
- **No online payment** (502, or Razorpay's script does not load): "Online payment isn't available right now" / "You can pay at the salon." The button only selects "Pay at salon"; the customer still confirms.
- **The answer got lost** (no connection after the tap): the form stays, and the next tap gets the same booking, not "Just booked" (`lib/attempt.js`). Also after a reload.
- **After booking** C7 is replaced in the history, so "back" cannot book twice.

## After C7
C8, C9, C10 and the demo checkout have their own notes: `docs/figma-notes-c8-c10.md`.

## States (page 05 UI, section `140:9398`, read 2026-12-23)
| State | In code |
|---|---|
| Check 2 fields | Banner under "Your details", errors after the first tap, focus on the first one |
| No online payment | Banner and "Pay at salon" above the options; if the salon does not allow it, "Call" |
| Did not go through | "Check your internet and tap the button again. You are never booked twice." The form stays, the same key goes out again. A refusal by the server shows its own message |
| Booking… | spinner, the button keeps its width |
| Checking the time | only the card is a block (316 high), the form can be filled in; footer "Checking your time…", "Continue" off |
| Couldn't check the time | Banner and "Try again"; footer "Time not checked yet", "Continue" off |
| The time is gone | no state here: C5 "Just booked" |

Different from Figma: the line about free cancellation comes with the checked time, because it depends on it. Without that answer it is not there.
