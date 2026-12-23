# O2 · Setup, O9 · Settings, O10 · Share link: how the code follows Figma

Source: 05 UI → "UI · Owner · O9 Settings (360 + 1440)", "UI · Owner · O10 Share link (360 + A4 poster)", "UI · Owner · O2 Set up your salon (360)". Read on 2026-12-23.
Code: `client/src/pages/OwnerSettingsPage.jsx`, `OwnerSharePage.jsx`, `OwnerSetupPage.jsx`, `client/src/components/SettingsSheets.jsx`, `ShareLink.jsx`, `client/src/lib/setup.js`. API: `docs/08-api.md` #19–25.

## Decided (2026-12-23)
| Where | Decision |
|---|---|
| O3 | The connection says "Connected" (was "Live"), so that it is not mixed up with a salon that is live. |
| O9 | Closed dates have their own row and their own sheet, as in Figma. |
| O9 | Booking link row and Log out stay, as in the code. |
| O9 | 1440: one column, at most 720. O10 stays at 560. |
| O2 | Opening hours are in step 1, as in Figma. Step 3 is only about the staff. |
| O2 | "Skip for now" stays, as in the code. Step 4 says what is left. |
| O2 | "Almost there": the main button does what is missing, e.g. "Add hours for Shreya". |
| O10 | The QR code in Figma is only a drawing. The code makes the real one from the booking link. |

## O9 · Settings
Designer's notes: 1. One place for every rule a customer sees; a row with an arrow opens a sheet, switches save at once with a Toast. 2. "Advance amount" only while the advance is on; turning it on asks for the amount first. 3. New cancellation and advance rules are for new bookings only. 4. Opening hours and closed dates can push bookings outside: the "Bookings to check" list of O8. 5. Closed dates = the Leave sheet of O8 with other words. 6. Slot hold without an arrow: fixed. 7. The helper of Free cancellation shows a real example. 8. No photos row; the setup warning is on top. 9. 1440: one column, max 720.

- A switch counts at once and goes back if the server says no.
- **Opening hours**: the day rows and the day sheet of O8, here with "Opens" and "Closes". A new salon starts with 10 to 8 on every day.
- **Closed dates**: the row says the next one ("Fri 25 Dec · 1 day", "Fri 25 Dec +2 more", "None"). The sheet has the same list and field as Leave days (`useDays`), with Save and Cancel, because it is not on top of another form. A day still in the field counts with Save. Past days stay in the data and are not shown.
- **Bookings outside** new hours or on a closed date: the list "Bookings to check", with the stylist on each card. Each sheet sends only its own part, so the list is only about that change.
- **Advance**: "Pay full now" is always offered, so with "Pay at salon" off a customer can still book.
- Phone is required in the sheet, address is not. The number is saved with +91; a landline with its area code works too.

## O10 · Share link
Designer's notes: 1. WhatsApp first, `wa.me` with a ready message. 2. "Link copied" in a polite live region. 3. The QR is made in the browser from the real link. 4. Dark on white, empty edge of 4 modules, alt text "QR code for …". 5. The poster is a print page (A4); "Save as PDF" comes from the browser. 6. Not live: no link and no QR, show what is left.

- The QR code: package `uqr` (MIT, no dependencies, about 4 KB gzip, loaded only when a code is shown), error correction M.
- Live with a gap: the setup warning on top, the link stays.

## O2 · Setup
Designer's notes: 1. 4 steps with the Stepper of the customer flow, every step saves to the server. 2. Coming back opens the first unfinished step; a finished step can be opened from the summary. 3. Lists are short cards that open the sheets of O7, O8 and O9: no second set of forms. 4. With no service or stylist the card is gone and the button says "Add your first …". 5. "Do this later" goes to O3, where the warning stays. 6. Go live 409 → "Almost there": the main button is the missing thing itself. 7. You are live: focus on the title, the Banner is `role="status"`.

- Sign up leads here. The page has no menu. The step is in the address, so Back and Reload work.
- Step 1 is done with a phone number and opening hours. The phone is no gap for the API, but customers need it.
- Step 3 without opening hours leads back to step 1: a new stylist starts with the same hours, so the sheet would start with a week off. A new one also starts with every service that is shown online.
- "Almost there": the first missing thing is the main button, others are secondary buttons below. One single thing opens its sheet right there (opening hours, first service, first stylist, a stylist without hours). "Show a service online" and "Check your stylists" lead to the list of that step, because there it can be several. After a save the page asks the API what is left; nothing left → "Go live" again. It never goes live by itself.

## Other differences, not changed: please decide
**O9**
- Title: Figma "Settings", code "Salon settings".
- Row names: Figma "Free cancellation", "Book ahead", "Slot hold while paying"; code "Free cancellation until", "Customers can book up to", "Slot hold during payment".
- Last group: Figma "Emails" and "Daily summary"; code "Notifications" and "Daily summary email".
- One box per group with lines between the rows; the code has one box per row. Salon details on one line with "·"; the code uses three lines.
- "Advance amount" is a row of its own; in the code a tap on "Ask for advance" opens it.
- Under the page: "New rules apply to new bookings only …". In the code this is in the sheets of the rules.
- Salon details: "Address" and Area next to City; the code says "Shop and street" and has one field per line. The note on the booking link is at the end; in the code it is under the name.
- Opening hours: "Tap a day to change its hours." and "Save hours"; the code says who the hours are for, and "Save".
- Free cancellation: a real example ("A 10:30 am visit can be cancelled until 8:30 am."); not in the code yet.

**O10**
- Title: Figma "Share your link", code "Share your booking link". Text: Figma "No app, no login.", code "No app needed."
- Order: Figma link, WhatsApp, QR code; code link, QR code, WhatsApp.
- Not live: Figma title "Your booking page is not live yet", rows with a reason and a "Finish setup" button; code a list of links to the steps, with general words.
- Poster: Figma "Scan to book your visit" above the code and "Pick a service, a stylist and a time. No app needed." at the end; code "Scan to book" below the code and no last line.

**O2**
- Step 1: Figma has the fields on the page; the code uses the sheet of O9, as designer's note 3 says ("No second set of forms").
- Headings: Figma "Where can customers find you?", "What do you offer?", "Who works here?", "Ready to take bookings"; code "Your salon", "Add your services", "Staff & hours", "Go live".
- Stylists: Figma a short row with ›, code the card of O8 with "Edit".
- Step 4: Figma a summary of Salon, Services and Staff that opens the steps; not in the code, only Back.
- "Almost there": Figma also has a row for the missing thing above the button and "1 thing left before you go live"; the code says the reason in the Banner.
- Live: Figma title "You're live!" without the Stepper and a green Banner; code "You are live" as heading of step 4.

**Not drawn**: O2 with nothing entered yet, no QR code (offline), tablet, the closed dates sheet itself (only described in note 5).
