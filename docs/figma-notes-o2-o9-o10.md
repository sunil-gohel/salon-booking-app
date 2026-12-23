# O2 · Setup, O9 · Settings, O10 · Share link: how the code follows Figma

Source: 05 UI → "UI · Owner · O9 Settings (360 + 1440)", "UI · Owner · O10 Share link (360 + A4 poster)", "UI · Owner · O2 Set up your salon (360)". Read on 2026-12-23.
Code: `client/src/pages/OwnerSettingsPage.jsx`, `OwnerSharePage.jsx`, `OwnerSetupPage.jsx`, `client/src/components/SettingsSheets.jsx`, `ShareLink.jsx`, `client/src/lib/setup.js`. API: `docs/08-api.md` #19–25.

## Decided (2026-12-23)
| Where | Decision |
|---|---|
| O3 | The connection says "Connected" (was "Live"), so that it is not mixed up with a salon that is live. |
| O9 | Closed dates have their own row and their own sheet, as in Figma. |
| O9 | Booking link row and Log out are in Figma now. Log out only up to 767 px, from 768 it is in the sidebar. |
| O9 | 1440: one column, at most 720. O10 stays at 560. |
| O2 | Opening hours are in step 1, as in Figma. Step 3 is only about the staff. |
| O2 | "Skip for now" is there while a step is empty (steps 2 and 3). Step 4 says what is left. |
| O2 | "Almost there": the main button does what is missing, e.g. "Add hours for Shreya". |
| O10 | The QR code in Figma is only a drawing. The code makes the real one from the booking link. |

## O9 · Settings
Designer's notes: 1. One place for every rule a customer sees; a row with an arrow opens a sheet, switches save at once with a Toast. 2. "Advance amount" only while the advance is on; turning it on asks for the amount first. 3. New cancellation and advance rules are for new bookings only. 4. Opening hours and closed dates can push bookings outside: the "Bookings to check" list of O8. 5. Closed dates = the Leave sheet of O8 with other words. 6. Slot hold without an arrow: fixed. 7. The helper of Free cancellation shows a real example. 8. No photos row; the setup warning is on top. 9. 1440: one column, max 720.

- A switch counts at once and goes back if the server says no.
- **Opening hours**: the day rows and the day sheet of O8, here with "Opens" and "Closes". A new salon starts with 10 to 8 on every day.
- **Closed dates**: the row says the next one ("Fri 25 Dec · 1 day", "Fri 25 Dec +2 more", "None"). The sheet has the same list and field as Leave days (`useDays`), with Save and Cancel, because it is not on top of another form. A day still in the field counts with Save. Past days stay in the data and are not shown.
- **Bookings outside** new hours or on a closed date: the list "Bookings to check", with the stylist on each card. Each sheet sends only its own part, so the list is only about that change.
- **Advance**: "Pay full now" is always offered, so with "Pay at salon" off a customer can still book.
- **Advance amount**: a row of its own while the advance is on. Turning the advance on opens the amount first, also when there is one from before; Cancel leaves it off. Whole rupees, at least 1.
- **Free cancellation**: the example follows the choice ("… until 10:30 pm the day before.").
- Phone is required, address is not. The number is saved with +91; a landline with its area code works too.

## O10 · Share link
Designer's notes: 1. WhatsApp first, `wa.me` with a ready message. 2. "Link copied" in a polite live region. 3. The QR is made in the browser from the real link. 4. Dark on white, empty edge of 4 modules, alt text "QR code for …". 5. The poster is a print page (A4); "Save as PDF" comes from the browser. 6. Not live: no link and no QR, show what is left.

- Not live: a row for each thing that is missing, to its step, and "Finish setup" to the first open one.
- No QR code (offline): a warning in its place, no poster to print, the link still works.
- The QR code: package `uqr` (MIT, no dependencies, about 4 KB gzip, loaded only when a code is shown), error correction M.
- Live with a gap: the setup warning on top, the link stays.

## O2 · Setup
Designer's notes: 1. 4 steps with the Stepper of the customer flow, every step saves to the server. 2. Coming back opens the first unfinished step; a finished step can be opened from the summary. 3. Lists are short cards that open the sheets of O7, O8 and O9: no second set of forms. 4. With no service or stylist the card is gone and the button says "Add your first …". 5. "Do this later" goes to O3, where the warning stays. 6. Go live 409 → "Almost there": the main button is the missing thing itself. 8. A new salon starts with 10 to 8 on every day. 9. Step 3 without opening hours leads back to step 1. 7. You are live: focus on the title, the Banner is `role="status"`.

- Sign up leads here. The page has no menu. The step is in the address, so Back and Reload work.
- Step 1: the fields are on the page and Continue saves them. A new salon shows "Every day · 10 am – 8 pm"; Continue saves these hours too, "Do this later" does not. A name and a phone number are needed: the phone is no gap for the API, but customers need it.
- Step 3 without opening hours leads back to step 1: a new stylist starts with the same hours, so the sheet would start with a week off. A new one also starts with every service that is shown online.
- Step 4: a summary, each row opens its step.
- "Almost there": a row for each missing thing, the main button does the first. One single thing opens its sheet right there (opening hours, first service, first stylist, a stylist without hours). "Show a service online" and "Check your stylists" lead to the list of that step, because there it can be several. After a save the page asks the API what is left; nothing left → "Go live" again. It never goes live by itself.
- "You're live!": no Stepper, focus on the title.

## Different from Figma on purpose (2026-12-23)
All other differences of the first version are gone: titles, rows, texts and order now follow Figma.

| Where | Code | Why |
|---|---|---|
| O2, O9 | The address field is called "Shop and street" | Decided: it says what to type, Area and City have fields of their own |
| O2, step 3 | The stylist card of O8 with "Edit", not a short row | Decided: it also says if the stylist can be booked |
| O2, "Almost there" | "Without hours there are no free times" instead of "She has no working days yet" | We do not know who "she" is; the same words as in O10 |
| O2, "Almost there" with several things | One row for each, the main button does the first | Figma shows one |
| O2, step 1 | "Do this later" also saves what is typed, if it can be saved | The fields are on the page, so there is no sheet that has saved it |
| O2, step 3 without opening hours | "Your opening hours come first" with "Go to opening hours" | Designer's note 9 asks for the way back, not drawn |
| O9 | Advance off: "Customers pay a part when they book" under the switch | Not drawn |
| O9 | "Log out everywhere" has its explanation only for screen readers | Figma has two buttons without a text |
| O9, "Book ahead" | Text and hint of the sheet are ours | Figma: "same sheet with a Select" |
| O10 | The link is shown without https://; Copy, WhatsApp and the QR code have the whole link | It would not work without |
| Sheets | Save stays in reach at the bottom, gaps of 24 as in O7 and O8 | One pattern for all forms (`FormSheet`) |

**Components:** `RowCard` and `SettingRow` (O2, O9, O10), `useSalonForm` in `SalonFields.jsx` (the fields of "Salon details", in the sheet of O9 and on the page of O2), `LogOut` in `AccountMenu.jsx`. `EmptyBox` has the look of the empty steps of O2; O7 and O8 use it too, so an empty list looks the same everywhere.

**Not drawn**: tablet.
