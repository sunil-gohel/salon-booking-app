# Figma notes — O4 Booking drawer: move and cancel

Drawer: page 04 Wireframes, node `12:635`, described in `docs/figma-notes-o1-o3.md`. The cancel sheet follows "C10 · Cancel confirm (sheet)" (`118:3652`, 05 UI, Overlays; note 5: "Same pattern for owner cancel in O4"). **The move sheet is not drawn**: built from existing components, please check it.

## Move booking (`MoveSheet.jsx`)
Handle · "Move booking", X · "Priya Shah · 1h 45m · now 10:30 am with Shreya" · Stylist (OptionCards; "Doesn't do Hair spa" is disabled) · date strip and time chips of C5 (`TimePicker.jsx`) · "Priya Shah gets no message about this. Please call." · sticky button.

- Nothing is chosen for the owner except the stylist and day the booking has now. Button: "Pick a time" (disabled) → "Move to 12:15 pm" → "Move to Wed 16 Dec, 11:00 am" on another day.
- A chosen time stays with another stylist who is free then too; another day needs a new one.
- Taken meanwhile (409): warning Banner "12:15 pm was just booked" with the focus, times read again, choice cleared.
- Not movable any more (e.g. cancelled by the customer): back to the drawer, which says so.
- Done: both sheets close, Toast "Moved to 12:15 pm with Ravi", focus on the card, or on the page heading if it is now on another day.

## Cancel this booking? (`CancelSheet.jsx`)
Same component as C10: question, "Priya Shah · Today, 12:15 pm with Ravi", Info Banner "Customer gets a full refund of ₹200" / "Refunds reach their bank or UPI in 5–7 working days." (nothing paid: "Nothing was paid, so there is nothing to refund"), "Yes, cancel booking", "Keep booking".

Only here, between the Banner and the buttons (not in Figma): whether the customer gets an email or needs a call, and "Reason (optional)", only for the salon.

- "Yes, cancel booking" does nothing for the first half second, so a double tap on "Cancel booking" never cancels.
- Afterwards the drawer stays open: Cancelled, "Cancelled by you · reason", and the refund (on its way, done, or refused with "Try refund again").

## Accessibility
- Esc closes the top sheet only. The focus goes back to "Move to…" or "Cancel booking", and after the drawer to the card.
- Both sheets start with the focus on their heading, not on a field, so no keyboard covers them.
- "3rd visit" counts this visit; a walk-in without a phone has no such line.

## Decided and open
- Decided: a moved customer gets an email. The sheet says so. Without an address it asks to call after the move, and the toast has a "Call" link and stays until dismissed (a Toast with an X, not red: not drawn in Figma yet).
- A reminder that was already sent before the move is not sent again (one reminder only).
