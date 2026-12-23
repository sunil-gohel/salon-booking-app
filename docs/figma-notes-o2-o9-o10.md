# O2 · Setup, O9 · Settings, O10 · Share link: how the code follows Figma

Source: 04 Wireframes → "Setup & manage (360)" (O2) and "Account, bookings & settings (360)" (O9, O10). Read on 2026-12-23. There is no UI design yet.
Code: `client/src/pages/OwnerSetupPage.jsx`, `OwnerSettingsPage.jsx`, `OwnerSharePage.jsx`, `client/src/components/SettingsSheets.jsx`, `ShareLink.jsx`. API: `docs/08-api.md` #19–25.

## Designer's notes
- **O2**: 1. Four short steps, each can be skipped: owners are busy. Live in about 5 minutes. 2. Duration is required, the slot engine needs it. 3. Idea for v2: read the services from a photo of the rate list.
- **O9**: 1. Every rule a customer sees is set here, one source of truth. 2. A grouped list in plain words; toggles have visible labels, and on/off shows by position too. 3. The hold time is fixed: shown, not editable.
- **O10**: 1. A screen of its own and step 4 of the setup. 2. WhatsApp through `wa.me` (free), a QR poster for walk-ins, the link for Instagram. 3. "Link copied" is a status message.

## O9 · Settings
- A row with › opens a sheet (FormSheet) and saves with it. Booking link and slot hold are only shown: lighter border, no ›. A switch counts at once and goes back if the server says no.
- **Opening hours**: the day rows and day sheet of O8, here with "Opens" and "Closes", and closed dates in the sheet of the leave days. One "Save" for both. A new salon starts with 10 to 8 on every day.
- **Bookings outside** new hours or on a closed date: the list "Bookings to check" of O8, with the stylist on each card.
- **Free cancellation**: the sheet says that visits already booked keep their rule.
- **Advance**: switching it on without an amount opens the sheet; the amount is required. "Pay full now" is always offered, so with "Pay at salon" off a customer can still book.
- Phone is required in the sheet, address is not. The number is saved with +91; a landline with its area code works too.

## O10 · Share link
- The QR code is drawn on the device (package `uqr`, MIT, no dependencies, about 4 KB gzip, loaded only when a code is shown). Error correction M, quiet zone of 4.
- The poster is an A4 page that exists only on paper (`print:`): name, QR code of 11 cm, "Scan to book", link. "Save as PDF" of the browser makes the file, so no PDF library.
- Not live yet: what is missing, each with a link to its step, instead of the link and the code. Live with a gap: the setup warning on top, the link stays.

## O2 · Setup
- Sign up leads here. The page has no menu: one thing at a time. Each step uses the sheets of O7, O8 and O9, so everything is saved at once.
- Without a step in the address it opens at the first one with something missing (`setupGaps`). A missing phone number is no gap for the API, but step 1 counts as open then. The step is in the address, so Back and Reload work.
- Step 3 asks for the opening hours first: a new stylist starts with the same hours, and here with every service that is shown online.
- "Continue" when the step has what it needs, before that "Skip for now". "Do this later" goes to Today, where the warning "Your salon is not live yet" leads back.

## Different from the wireframes
- O2: services are added in the sheet of O7, not in a form on the page. The progress is the Stepper component; "Salon → Services → …" is not written out.
- O9: no photos (there is no file storage). New rows: Booking link; closed dates inside Opening hours. "Log out" also has "Log out everywhere", as in the menu. From 768 both are in the sidebar only.
- O10: the button is "Print QR poster", not "Download (PDF)".

## Please decide in the UI design
- Today says "Live" for the connection. Next to "Your salon is not live yet" this can be misunderstood. "Connected"?
- Desktop: O9 and O10 are one column of 560 next to the sidebar.
- States not drawn: all empty boxes of O2, 409 "Almost there", O10 before going live, no QR code (offline), the poster.
