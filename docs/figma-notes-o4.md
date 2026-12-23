# Figma notes — O4 Booking drawer

## The drawer (`BookingDrawer.jsx`), 05 UI, section "UI · Owner · O4 Booking drawer (360)" `140:10875`
Name (H2) + Close · phone, "3rd visit" and "Call" · box with day, time, stylist, services with prices, money · StatusPill · actions, gap 8.

| Status | Buttons, first one primary |
|---|---|
| Booked | Check in, Start, Move to…, (No-show), Cancel booking |
| Waiting | Start, Move to…, Cancel booking |
| In chair | Complete |
| Completed, No-show | none; "₹1,619 collected", "₹200 advance kept" |
| Cancelled | none; "Cancelled by you · Stylist unwell", Info "Refund of ₹200 is on its way" |
| Refund failed | Warning "Refund of ₹200 did not go through" / "Tried 5 times. …", "Try refund again" |

- Which buttons there are comes only from `allowedActions` of the API; the drawer knows only their order and words. "No-show" comes once the visit should have started.
- After a tap the drawer stays open, shows the new status, and the focus is on it.
- No line about money when the booking is cancelled: the refund says it.

# Move and cancel

Both sheets are on 05 UI since 2026-12-23, section "UI · Owner · O4 sheets + O7 Services + O8 Staff (360)" `118:3720`: Move `118:3722`, Cancel `118:3819`, notes `118:4221`.

## Move booking (`MoveSheet.jsx`)
Handle · "Move booking" · "Priya Shah · Haircut + Hair spa · 1h 45m. Now: Mon 14 Dec, 10:30 am with Shreya." · Stylist (OptionCards; "Current stylist"; "Doesn't do Hair spa" is disabled) · Day and Time with the date strip and chips of C5 (`TimePicker.jsx`) · sticky button · "Keep current time" · who tells the customer: "We email Priya the new time.", or "No email on file. Call Priya after the move: 98250 12345" with a `tel:` link.

- Nothing is chosen for the owner except the stylist and day the booking has now. Button: "Pick a time" (disabled) → "Move to 12:15 pm" → "Move to Wed 16 Dec, 11:00 am" on another day.
- A chosen time stays with another stylist who is free then too; another day needs a new one.
- Taken meanwhile (409): warning Banner "12:15 pm was just booked" with the focus, times read again, choice cleared.
- Not movable any more (e.g. cancelled by the customer): back to the drawer, which says so.
- Done: both sheets close, Toast "Moved to 12:15 pm with Ravi", focus on the card, or on the page heading if it is now on another day.

## Cancel this booking? (`CancelSheet.jsx`)
Same component as C10: question, "Priya Shah · Mon 14 Dec · 12:15 pm with Ravi", Info Banner "Customer gets a full refund of ₹200" / "Refunds reach their bank or UPI in 5–7 working days." (nothing paid: "Nothing was paid, so there is nothing to refund"), "Yes, cancel booking", "Keep booking".

Only for the owner, between the Banner and the buttons: "Reason (optional)", which the customer reads in the cancellation email (note 3; without an address the helper says that only the owner sees it), then "We email Priya that the salon cancelled." or the number to call.

- "Yes, cancel booking" does nothing for the first half second, so a double tap on "Cancel booking" never cancels.
- Afterwards the drawer stays open: Cancelled, "Cancelled by you · reason", and the refund (on its way, done, or refused with "Try refund again").

## Accessibility
- Esc closes the top sheet only. The focus goes back to "Move to…" or "Cancel booking", and after the drawer to the card.
- Both sheets start with the focus on their heading, not on a field, so no keyboard covers them.
- "3rd visit" counts this visit; a walk-in without a phone has no such line.

## Decided and open
- Decided: a moved customer gets an email. The sheet says so. Without an address it asks to call after the move, and the toast has a "Call" link and stays until dismissed (a Toast with an X, not red: not drawn in Figma yet).
- A reminder that was already sent before the move is not sent again (one reminder only).
- Different from Figma: the frame shows both sentences about email and phone; the code shows the one that is true. "Day" also names the month, because the strip can cross it, and the times keep the headings Morning / Afternoon / Evening of C5.
