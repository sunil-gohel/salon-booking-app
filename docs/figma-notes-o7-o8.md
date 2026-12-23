# Figma notes — O7 Services and O8 Staff

Read on 2026-12-23. Page 05 UI, section "UI · Owner · O4 sheets + O7 Services + O8 Staff (360)" `118:3720`: O7 list `118:3878`, Add sheet `118:3932`, O8 list `118:4005`, Edit sheet `118:4059`, notes `118:4221`. The older wireframes are `12:704` and `12:745`. No 1440 version. O8 details (Day hours, Daily break, Leave days, Bookings to check, Not working here): "UI · Owner · O8 details (360)", notes 1–6.

## Designer's notes
4. O7: one row per service = Toggle (name, time · price). The switch only shows or hides online, a tap on the name edits. No delete: hidden services stay on old bookings. 5. Price typed in ₹, saved as paise; duration in 15-minute steps because the slot engine works in 15-minute blocks. 6. O8: hours as one Toggle per day (on = working); "Copy Tuesday to all working days"; leave = whole day. 7. Changes never move or cancel bookings; the owner sees which ones fall outside and decides. 8. Cards and rows use `border/strong`. (1–3 are about O4: `docs/figma-notes-o4.md`.)

O8 details: 1. A tap on a day opens Day hours; times are Selects in 15-minute steps, never typed. 2. "Done" goes back to the edit sheet with the change; only "Save changes" there writes to the server: one save, one check. 3. Leave uses the phone's own date picker; × is called "Remove Wed 16 Dec". 4. Bookings to check is one list for hours, leave, a removed skill and "Works here" off; each card says why; a tap opens the O4 drawer. 5. "Back to editing" is the main button, "Save anyway" is a Ghost: it leaves customers with a booking the stylist cannot do. 6. "Works here" off hides the stylist everywhere; old bookings keep the name; "Not working here" lists them.

## O7 in code (`OwnerServicesPage.jsx`, `ServiceSheet.jsx`)
- A row is `ToggleRow` (`Toggle.jsx`): the look of Toggle with two targets, the words ("Edit Haircut, 45 minutes, rupees 719") and the switch ("Haircut, shown online").
- Groups by category, in the salon's order; services without a category come last as "Other".
- The switch changes at once and goes back if the server refuses. A second tap waits for the first.
- The sheet: name, category, duration (15 to 480 min; an older 20 min stays possible), price, "Show online". "1,199.50" is sent as 119950 paise, without decimals in between.
- Category is a Select of the salon's categories, with "No category" and "New category…", which opens a text field. A typed "hair" becomes the existing "Hair". A salon without categories gets the text field only.
- All mistakes show together, the focus goes to the first one.
- After adding, the toast leads to Staff: nobody can book a service until a stylist does it.

## O8 in code (`OwnerStaffPage.jsx`, `StaffSheet.jsx`, `HoursFields.jsx`, `HoursSheets.jsx`, `BookingsToCheck.jsx`, `lib/hours.js`)
- The card: "Mon–Sat · 10 am – 8 pm · Break 2–3 pm", a line for each kind of day, without days on which the salon is closed. Leave chip: `status/warning-subtle`, the month only when it is another one.
- A day is a `ToggleRow`: the switch says working or not, a tap on the day opens its hours in a sheet.
- "Copy … to all working days" names the first working day. Days off stay off.
- One break for all working days. Breaks that differ from day to day (possible through the API) are listed by day and kept until the owner edits the break. Only the part within a day's hours is saved.
- Day hours and Daily break: Cancel, Esc or a tap outside drops the change. Leave days has no Cancel, so there every change counts at once (still only in the form). A date in the field counts with "Done". Past leave stays stored and is not shown.
- **Works here**: a switch at the end of the edit sheet, on by default, not there for a new stylist. Off: nobody can book them any more (C4, free times, walk-ins, "Move to…"); the name stays on old bookings. In the list they are under "Not working here"; the same switch brings them back.
- **Bookings to check**: "Save changes" first answers with the list. Reasons: "Outside the new Tuesday hours", "Ravi will not work on Tuesdays any more", "In the new break", "Ravi is on leave that day", "Ravi will no longer do Beard trim", "Ravi will not work here any more". "Save anyway" keeps exactly the listed bookings; if another one came in meanwhile, the list comes back. Once a booking is moved or cancelled in the drawer it leaves the list; after the last one the form is back.
- After "Back to editing" a Banner stays above Save ("2 bookings fall outside the new hours") with "Open 2 bookings", which opens the list again. "Save changes" always checks again and never accepts anything.
- **Double taps**: "Done", "Cancel", "Back to editing" and "Save anyway" lie where Save is. So saving does nothing for half a second after a sheet has come or gone.

## Both
- Closing with unsaved changes asks once; cancelling again throws them away. While saving, the sheet stays.
- The setup warning of Today is on both pages and is read again after every save.
- 1440: sidebar. Phone: arrow back to Today, the links under the page, and Services and Staff in the account menu.

## Different from Figma, or not in it: please check
- Not drawn: the reasons for leave, break, a day off and "Works here" off; "Your changes are not saved"; errors; the titles of the Banner.
- A second break: the frame has one. A stylist who has two from before keeps both, and each can be changed or removed; adding a second is not possible any more.
- The button is called "Edit leave days", not "Add a leave day", because the sheet removes days too (decided 2026-12-23).
- "Old bookings keep the name" instead of "his name": the app does not know anyone's pronouns.
- Settled: cards use `border/strong`, the rows of O7 have no border.
- Save stays at the bottom of the screen with a line above it. The O8 sheet also has "Cancel", like O7.
- O7 draws Category as a text field with "Pick one or type a new category". The code uses Select, as decided; typing a new one is behind "New category…".

## Open
- "Move to…" from the warning still offers times by the saved hours, not by the new ones. Save checks again, so nothing slips through.
