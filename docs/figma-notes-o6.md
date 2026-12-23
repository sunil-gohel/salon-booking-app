# O6 · Bookings: how the code follows Figma

Source: 05 UI → "UI · Owner · O6 Bookings (360 + 1440)", notes 1–8, and 03.1 Components → Select. Read on 2026-12-23. (The older wireframe is on 04.)
Code: `client/src/pages/OwnerBookingsPage.jsx`, `client/src/lib/bookings.js`, `client/src/components/Select.jsx`, `FilterRadio` in `FilterChip.jsx`. API: `docs/08-api.md` #27.

## Designer's notes
1. O3 runs today, O6 finds any booking: search comes first. 2. Search waits 300 ms; search, date, stylist and status live in the URL. 3. Date chips look like FilterChip, but only one can be on: a radio group. Stylist and Status are the new Select. 4. Mobile reuses BookingCard; a card or a row opens the O4 drawer. 5. In the table the customer's name is the real button; the whole row is clickable for the mouse; the header row sticks. 6. "Load more" adds 20 and moves the focus to the first new booking; no infinite scroll. 7. "27 bookings" is a polite live region; "No match" offers Clear filters; "No bookings yet" hides the filters and points to the booking link. 8. Loading: 3 skeleton cards, the filters stay usable; failed: Error banner and "Try again".

## Select
- A native `<select>`: the phone shows its own list. 48 high, chevron-down 20, value in Body/Default 14, 12 px on the left (Input: 16 px text, 16 px). Label, helper text, error and disabled come from Input, because Figma draws only Default and Focus.
- Used for the filters, the category and duration of a service, and every time in 15-minute steps.

## How it works
- **Search**: Enter does not wait. At most 60 characters. A phone number is found with spaces, `+91` or a `0` in front.
- **Filters** replace the address instead of adding to the history: "back" leaves the page, not the last filter. Without a date filter the list starts today and has no end.
- **Dates**: This week is Monday to Sunday, so also the days already gone. Arrow keys move, Space chooses, as in every RadioGroup here. A second tap on the chosen one takes it off; with the keyboard that is "Clear filters" or Space on it.
- **Money**: cards as on Today; the table says "₹200 of ₹1,619" and "₹499 · paid in full". Cancelled: "₹150 refunded", "Refund of ₹150 on its way", "Refund of ₹150 needs you", "₹200 kept", "Nothing paid".
- **No match** says what was looked for: "Nothing for "Kavita" with Ravi today."
- **Load more**: if a booking came or went meanwhile, all loaded pages are read again, so none is missing or there twice.
- While another query loads, the skeletons take the place of the old list.
- After a change in the drawer the loaded pages are read again. There is no live update here as on Today.

## Not in Figma: please check
- "Pick dates" opens From and To. "No bookings from today on" (only old ones). An error of "Load more". Status "Refund … on its way / needs you".
- Tablet (768) has the cards of the phone in the full width.
- 14 px in a select: Safari on an iPhone zooms in when a field below 16 px gets the focus. Android does not.

## Open
- A phone number someone searches for is in the address bar, so also in the browser history of a shared computer.
