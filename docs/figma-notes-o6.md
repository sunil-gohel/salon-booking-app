# O6 · Bookings: how the code follows Figma

Source: 04 Wireframes → "Owner · Account, bookings & settings (360)" → O6 · Bookings (wf), and its three notes. Read on 2026-12-23.
Code: `client/src/pages/OwnerBookingsPage.jsx`, `client/src/lib/bookings.js`. API: `docs/08-api.md` #27.

## Notes
1. Today is for running the day, this list is for planning ahead and finding a booking. So without a date filter it starts today and has no end.
2. Search by name or phone; the status is a word (StatusPill), not only a colour.
3. A row opens the same booking drawer as O4: moving, cancelling and the status all happen there.

## How it works
- **Search** waits 300 ms after the last key; Enter does not wait. At most 60 characters. A phone number is found with spaces, `+91` or a `0` in front.
- **Filters** are in the address bar, so refresh, "back" and a bookmark keep them. They replace the address instead of adding to the history: "back" leaves the page, not the last filter.
- **Dates**: Today, Tomorrow, This week (Monday to Sunday, so also the days already gone), Pick dates (from today at first). One at a time; a second tap takes it off.
- **Money** of a cancelled booking: "Refunded", "Refund on its way", "Refund needs you", "₹200 kept", "Nothing paid".
- **Load more**: 20 at a time. The focus goes to the first new row. If a booking came or went meanwhile, all loaded pages are read again, so none is missing or there twice.
- **Screen reader**: the number of bookings is a status line ("12 bookings", "31 bookings · 20 shown"). The focus stays on the filter; "Clear filters" gives it to the search field.
- The last list stays on the screen while the next one loads.
- After a change in the drawer the loaded pages are read again. There is no live update here as on Today.

## Different from the wireframe: please check
- The day title is "Tomorrow · Tue 15 Dec" as asked for in step 9c, without "4 bookings · ₹3,240": with pages of 20 those numbers would be wrong for a day that is only half loaded.
- Stylist and Status are selects with a label, not chips with an arrow (allowed in step 9c).
- "Pick" is called "Pick dates". The icons in the chips are left out: FilterChip has none.
- On a phone the status is next to the name and goes below it when the name is long.
- Not drawn: the table for 1440 (there the day is in the first column, so there are no day titles), loading, errors, "No bookings from today on" (only old ones).
- "New" opens the walk-in sheet, like "New booking" on Today.

## Open
- A phone number someone searches for is in the address bar, so also in the browser history of a shared computer.
