# Figma notes — O7 Services and O8 Staff

Read on 2026-12-23. Page 04 Wireframes, section "Wireframes · Owner · Setup & manage (360)": O7 `12:704`, O8 `12:745`, with their notes. Component `Toggle` on 03.1 Components. No UI frames, no 1440 version; the add and edit sheets are not drawn.

## Designer's notes
- **O7**: 1. Price and duration on every row, the same as customers see. 2. "Shown online" toggle: hide a service without deleting it. 3. The empty state is designed up front.
- **O8**: 1. Hours, breaks and leave in one card: these three decide every slot. 2. Leave as a chip, seen at a glance. 3. Salary and commission are v2.
- **Toggle**: role switch with the visible label as its name; the whole row is the target; track 44 × 24; on and off differ by the place of the knob too; ring around the track; no Pressed state.

## O7 in code (`OwnerServicesPage.jsx`, `ServiceSheet.jsx`)
- Groups by category, in the salon's order; services without a category come last as "Other".
- The switch changes at once and goes back if the server refuses. A second tap waits for the first.
- The sheet: name, category, duration (15 min to 8 h in steps of 15; an older 20 min stays possible), price in ₹. "1,199.50" is sent as 119950 paise, without decimals in between.
- Categories of the salon are chips under the field. A typed "hair" becomes the existing "Hair".
- All mistakes show together, the focus goes to the first one.
- After adding, the toast leads to Staff: nobody can book a service until a stylist does it.

## O8 in code (`OwnerStaffPage.jsx`, `StaffSheet.jsx`, `HoursFields.jsx`, `lib/hours.js`)
- The card shows today's hours and breaks, or "Not working today" / "Salon closed today", and the next leave from today on.
- Breaks belong to a day and stand under its hours, so "Copy Monday to all days" copies both. Days on which the salon is closed are left out, and a line says so.
- A new stylist starts with the salon's opening hours.
- A date that was chosen but not added with "Add leave" is saved too. Past leave stays stored and is not shown.
- **Bookings outside the new hours**: Save first answers with a Banner, "2 bookings fall outside new hours: open them", and a button per booking. Each opens the booking drawer on top, where it can be moved or cancelled. "Save anyway" keeps them as they are. Any other change of hours or leave checks again.

## Both
- Closing with unsaved changes asks once; closing again throws them away. While saving, the sheet stays.
- The setup warning of Today is on both pages and is read again after every save.
- 1440: sidebar. Phone: arrow back to Today, the links under the page, and Services and Staff in the account menu.

## Different from the wireframes: please check
- O7: groups with headings instead of filter chips per category.
- O7: a pencil opens the edit sheet (the wireframe has no way to edit).
- O8: today's hours instead of the whole week ("Mon–Sat"); no photo, because the API has none.
- "Add" is the primary button, not a text link.

## Open
- A stylist who leaves the salon: the API can switch them off (`isActive`), the sheet has no switch for it yet.
- Taking away a skill does not warn about booked visits that need it.
- "Move to…" from the warning still offers times by the saved hours, not by the new ones. Save checks again, so nothing slips through.
