# Figma notes — C5 Date & time

Read once on 2026-12-22 (browser), so nobody has to spend Figma MCP calls on it again. Same conventions as `figma-notes-c2-c3.md`.

## Screen (page 05 UI, 360 wide)
| Part | Layout | Look |
|---|---|---|
| Header (360 × 113) | as C3 | "Pick date & time", "Shreya · 2 services · 1h 45m", Stepper Current=3 |
| Content | vertical, padding 16, gap 16 | the rows below |
| → Month row | 328 × 44, gap 4 | "December 2026" `Body/Strong`; IconButtons previous / next |
| → Date strip | 328 × 76, gap 8, scrolls sideways | DateChips |
| → Hint | | `Caption` `text/secondary`: "Only times that fit your 1h 45m visit are shown." |
| → Groups | gap 8; chips wrap, gap 8 | Morning / Afternoon / Evening, `Body/Strong` `text/secondary` |
| StickyFooter (360 × 73) | as C3 | "Mon 14 Dec · 10:30 am – 12:15 pm", total, Continue |

## Components
| Item | Spec |
|---|---|
| DateChip | 60 × 76 (code: 66 wide, so that at 360 the fifth chip is cut in half and shows that there are more days; with 60 only its last 4 px are cut), padding 4 / 8, `radius/md`. Weekday `Caption`, date `Heading/H3`, "6 free" `Caption` `status/success`. Available: `bg/surface`, border 1 `border/strong`. Hover: `bg/subtle`, `border/hover`. Pressed: `bg/subtle`, border `text/primary`. Selected: `brand/primary`, text `text/on-brand`. Full / Closed: `bg/subtle`, `border/default`, text `text/disabled`. |
| TimeSlotChip | 96 × 52, padding 12 / 8, `radius/md`. Time `Body/Strong`, stylist `Caption`. Available: as DateChip. Hover: `brand/primary-subtle`, border 1.5 `brand/primary`. Pressed: `brand/primary-muted`, same border. Selected: `brand/primary`, check 14, gap 4. Taken: `bg/subtle`, `border/default`, time `text/disabled`, "Booked" `text/secondary`. |
| Both | Focus: ring 2 `border/focus`, 2 gap |

## Decided in code (`client/src/pages/TimeStep.jsx`)
- **Requests:** `/availability/days` for the strip, `/availability?date=` for the times. A date in the link is asked for at once, not after the strip. Both are asked again when the customer comes back to the tab.
- **URL:** `&date=2026-12-14&time=10:30`. A new day drops the time. A new stylist or new services drop both.
- **Strip:** fixed chip width, scrolls sideways; the selected day is always scrolled to the middle.
- **First day:** the first open one. Full and closed days stay in the strip, can get the focus, and cannot be selected.
- **"Just booked":** the time in the URL is still ahead (30 min lead) but not free any more → Banner "Just booked — here are nearby times", that chip as Taken, Continue off, and a live region says it. If that day became full, the next open day opens. C7 sends people back to this URL after a 409 `SLOT_TAKEN`. With "Any", another stylist can still be free at that time: then the Banner adds "10:30 am is still free with Ravi." A time this customer booked or holds is never called "just booked".
- **Taken chips:** only the time the customer had chosen. The API returns free starts only; every booked quarter of an hour would be clutter.
- **Stylist on the chip** only for "Any" (hidden in the Figma screen, where a stylist is chosen).
- **Times** come from the API as the salon's clock; the footer range is formatted in the salon's time zone.
- **Two months in the strip:** "Dec 2026 – Jan 2027".

**Not designed:** loading (skeleton chips), dates or times that do not load (error Banner + Retry), no free day in the window (Banner + Call), Hover / Pressed border of 1.5 has no token.

**Figma to check:** the notes ask for a strike-through on Taken, Full and Closed, but the variants are drawn without it. Code follows the notes.
