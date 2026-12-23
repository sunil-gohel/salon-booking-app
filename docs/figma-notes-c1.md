# C1 Home and the demo salon (Figma: 05 UI, section `137:6847`)

## Demo Banner (note 8)
- Info Banner, first thing in the content of C2 to C7 and of every owner page of the demo salon: "Demo salon" / "Don't enter real details. Everything resets every night." It cannot be closed. Code: `DemoBanner.jsx`. C8 to C10 have none.
- **Not drawn, built from what is there:**
  - O9: "Salon details", "Opening hours" and "Closed dates" are rows without an arrow. Under the card: "Everybody shares the demo salon, so its details, opening hours and closed dates cannot be changed."
  - "Log out everywhere" is `Disabled`, with "Everybody shares the demo salon, so “Log out everywhere” is switched off." under it (menu, sidebar, O9).
  - C7: the help under "Email" is "The demo salon sends no emails". The drawing says "We send your booking link and reminder here", which would not be true.
- **The data differs from the drawing where it had to:** open every day from 9 am (Rahul comes at 9:30, and on a Sunday the demo must not be empty); more visits in the afternoon and evening, so the day is full at any time; Neel K. ends at 1:00 (20 + 40 minutes), Meera K. at 2:00; phone numbers start with 5, because the ones in Figma may belong to somebody.

## C1 Home (`137:6849` at 360, `137:7265` at 1440)
Code: `client/src/pages/HomePage.jsx`. No new component, no new token.
- 360 up to 1439: one column, at most 560. From 1440: content 1200 wide, words 420 on the left, screens 716 × 500 on the right, the phone lies over the dashboard.
- "Open the owner dashboard": `POST /api/auth/demo`, then Today. After 3 seconds without an answer the Info Banner "Waking up the server"; if it fails, the Error Banner above the buttons gets the focus. After too many tries the Banner says so ("Too many tries. Please wait a few minutes."): not drawn.
- Nothing is loaded from the API when the page opens, so it is there at once even if the server sleeps.
- The screens are pictures of the running app with the data of the demo salon, taken without the demo Banner, as drawn: `client/public/screens`, WebP, 13 to 57 KB, phones never load the wide one. The date strip and the names change with a new design: take them again then.
- Link preview (title, description, `client/public/og.jpg`, 1200 × 630) has no design. Built from the logo, the headline and the two screens. JPEG, because not every app shows WebP there. `vite.config.js` puts the full address in; Vercel gives it while building.
