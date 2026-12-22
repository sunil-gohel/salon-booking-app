# Figma notes — O5 · Add walk-in

Read once on 2026-12-23 in the browser. Page 04 Wireframes, "Owner · Setup & manage (360)", node `12:666`, notes `12:806`. Wireframe only: no UI screen, no states, no 1440 version.

Bottom sheet, top to bottom: title "Add walk-in" and X; "Who's free now?" with radio cards (Ravi "Free now", chosen; Neha "Free now"; Shreya "Free at 12:15 pm"; "Free now" in green); "Service" with chips (Haircut, Beard trim chosen, Head massage, "Hair spa · Not shown online"); "Customer phone (optional)", "98xxx xxxxx", "Add it to send a receipt and remember them next time"; button "Add walk-in · start now".

Designer's notes: 1. Two taps, stylist and service; name and phone are optional, so the queue never waits. 2. "Who's free now" uses the same slot engine as online booking, so no double booking. 3. Walk-ins count in the Today stats and in the daily summary.

In code (`WalkInSheet.jsx`), different on purpose:
- **Service first, then the stylist** (decided 2026-12-23): who is free depends on how long the services take. Several services can be chosen.
- One more line under the chips: total time and price ("45 min · ₹500").
- A stylist who cannot do all of it is listed, disabled, with the reason: "Doesn't do Hair colour". Nothing fits any more: "No time left today".
- The first free stylist is chosen. If nobody is free now, nobody is chosen: a later start is the owner's decision.
- While the sheet is open the list is read again after every change on Today and at every new quarter of an hour. The choice never moves to another stylist by itself.
- **409**: "Shreya just got booked — pick another time or stylist" above the fresh list, the focus goes there, nothing is chosen until the owner taps.
- The button stays in reach at the bottom of the sheet; while something is missing it says what.
- "Free now" is not green on the chosen card: green on `brand/primary-muted` has a contrast of 4.2 (4.5 needed).
- "New booking" (wide screens) opens the same sheet.
- Own walk-in: only the toast "Walk-in added for Shreya", never also "New booking". The focus goes back to the button that opened the sheet.

**Missing in Figma:** a chip component with a checkbox (code: `ServiceChip`, looks of `TimeSlotChip`); the states loading, nobody free, disabled stylist, 409; the account menu sheet of O3 (code: `AccountMenu`).

**Not true yet:** the helper text promises a receipt, but nothing sends one: there is no email address, and WhatsApp needs a tap on a free `wa.me` link. "Remember them" works: visits are counted by phone number.
