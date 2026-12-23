# Figma notes — O7 Services and O8 Staff

Read on 2026-12-23. Page 05 UI, section "UI · Owner · O4 sheets + O7 Services + O8 Staff (360)" `118:3720`: O7 list `118:3878`, Add sheet `118:3932`, O8 list `118:4005`, Edit sheet `118:4059`, notes `118:4221`. The older wireframes are `12:704` and `12:745`. No 1440 version.

## Designer's notes
4. O7: one row per service = Toggle (name, time · price). The switch only shows or hides online, a tap on the name edits. No delete: hidden services stay on old bookings. 5. Price typed in ₹, saved as paise; duration in 15-minute steps because the slot engine works in 15-minute blocks. 6. O8: hours as one Toggle per day (on = working); "Copy Tuesday to all working days"; leave = whole day. 7. Changes never move or cancel bookings; the owner sees which ones fall outside and decides. 8. Cards and rows use `border/strong`. (1–3 are about O4: `docs/figma-notes-o4.md`.)

## O7 in code (`OwnerServicesPage.jsx`, `ServiceSheet.jsx`)
- A row is `ToggleRow` (`Toggle.jsx`): the look of Toggle with two targets, the words ("Edit Haircut, 45 minutes, rupees 719") and the switch ("Haircut, shown online").
- Groups by category, in the salon's order; services without a category come last as "Other".
- The switch changes at once and goes back if the server refuses. A second tap waits for the first.
- The sheet: name, category, duration (15 to 480 min; an older 20 min stays possible), price, "Show online". "1,199.50" is sent as 119950 paise, without decimals in between.
- Categories of the salon are chips under the field. A typed "hair" becomes the existing "Hair".
- All mistakes show together, the focus goes to the first one.
- After adding, the toast leads to Staff: nobody can book a service until a stylist does it.

## O8 in code (`OwnerStaffPage.jsx`, `StaffSheet.jsx`, `HoursFields.jsx`, `lib/hours.js`)
- The card: "Mon–Sat · 10 am – 8 pm · Break 2–3 pm", a line for each kind of day, without days on which the salon is closed. Leave chip: `status/warning-subtle`, the month only when it is another one.
- A day is a `ToggleRow`: the switch says working or not, a tap on the day opens its hours. A tap on a day off switches it on.
- "Copy … to all working days" names the first working day. Days off stay off.
- One break for all working days. Breaks that differ from day to day (possible through the API) are listed by day and kept until the owner edits the break. Only the part within a day's hours is saved.
- A date that was chosen but not added with "Add leave" is saved too. Past leave stays stored and is not shown.
- **Works here**: a switch at the end of the edit sheet, on by default, not there for a new stylist. Off: nobody can book them any more (C4, free times, walk-ins, "Move to…"); the name stays on old bookings. In the list they come last, with "Not working here"; the same switch brings them back.
- **Bookings that do not fit any more** (hours, leave, a skill taken away, "Works here" off): "Save changes" first answers with the Banner and "Open 2 bookings", which lists them; each opens the booking drawer on top. "Save changes" again keeps them as they are. It does nothing for the first half second, so a double tap accepts nothing. Any other change except name and role checks again. The title says why: "2 bookings fall outside the new hours", "… need a service Ravi no longer does", "… are still with Ravi", or for a mix "… do not fit Ravi any more".

## Both
- Closing with unsaved changes asks once; cancelling again throws them away. While saving, the sheet stays.
- The setup warning of Today is on both pages and is read again after every save.
- 1440: sidebar. Phone: arrow back to Today, the links under the page, and Services and Staff in the account menu.

## Different from Figma, or not in it: please check
- How to change a day's hours is not drawn. Code: tap on the day, with the line "Tap a day to change its hours."
- Not drawn: editing the break, choosing and removing a leave day, the list behind "Open 2 bookings", "Your changes are not saved", errors, "Works here", "Not working here", the three other titles of the warning.
- O7: the rows have no border in the frame, but note 8 says that rows use `border/strong`. The code follows the frame.
- Save stays at the bottom of the screen with a line above it. The O8 sheet also has "Cancel", like O7.
- The category chips are not in the frame; its helper text says "Pick one".

## Open
- "Move to…" from the warning still offers times by the saved hours, not by the new ones. Save checks again, so nothing slips through.
