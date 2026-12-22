# Figma notes — O5 · Add walk-in

Read on 2026-12-23. Page 05 UI, section "UI · Owner · O5 Add walk-in (360)" `118:3007`; component `FilterChip` `118:2998` on 03.1 Components. The older wireframe is `12:666`. No 1440 version: the same sheet, centered, max 560.

## The sheet (padding 16, everything 16 apart)
Handle · "Add walk-in" · "Service" with FilterChips (8 apart) · "45 min · ₹500" (Caption) · "Who's free now?" with OptionCards · "Customer phone (optional)" with the phone icon, "98765 43210", "Add it to remember them next time" · button.

| Frame | What is different | Button |
|---|---|---|
| Add walk-in `118:3009` | Ravi chosen, "Free now"; Shreya "Free at 12:15 pm"; Neha disabled, "Doesn't do Haircut" | "Add walk-in · start now" |
| Checking who is free `118:3091` | 3 blocks of 66 in `border/default`, "Checking who is free…" under them | "Add walk-in", disabled |
| Just booked (409) `118:3161` | Warning under the title: "Ravi just got booked" / "Pick another time or stylist."; nobody chosen | "Pick a stylist", disabled |
| Nobody free now `118:3250` | Nobody chosen; "Nobody is free right now. Pick a later time, or tell the customer the wait." under the cards | "Pick a stylist", disabled |

**FilterChip**: 46 high, radius full, Body/Default. Not selected: `bg/surface`, `border/strong` (decided 2026-12-23, was `border/default`). Selected: check mark, `brand/primary-subtle`, `brand/primary` border, `text/brand`. Tag: Caption, `text/secondary`. Hover: `bg/subtle` + `border/hover`; selected: only the border changes, `brand/primary-hover`. Pressed: `border/default` fill, border stays `border/strong`; selected: `brand/primary-muted` + `brand/primary-pressed` border. Focus: the usual ring.

Designer's notes: 1. Services first, several possible; hidden ones have the tag "Not shown online", because the counter can still sell them. 2. The total under the chips updates live. 3. The first free stylist is chosen only when someone is free now; if nobody is, or after a 409, nobody is chosen. 4. "Free now" on the selected card is `text/primary` (green fails with 4.2). 5. The button says what will happen; "Pick a stylist" when nothing is selected. 6. The phone number is optional, and the helper text promises only what we do. FilterChip: role checkbox, `aria-checked`, Space toggles; not color alone; the tag is part of the name.

## In code (`WalkInSheet.jsx`, `FilterChip.jsx`)
- FilterChip is a `<button role="checkbox">`: Tab and Space come from the browser. Name: "Hair spa, Not shown online".
- **Our suggestion lives only as long as it is true.** If the suggested stylist gets booked while the sheet is open, nobody is chosen any more. A stylist the owner tapped stays, with the new time on the button. The choice never moves to another stylist by itself.
- The list is read again after every change on Today and at every new quarter of an hour.
- After a 409 the focus goes to the banner, and the list is read again.
- When the sheet opens, the focus is on its title. In the phone field it would open the keyboard over half of the sheet.
- No visible X, as in Figma: Esc or a tap on the scrim closes. A Close button shows when it has the keyboard focus, as in the account menu.
- "New booking" (wide screens) opens the same sheet. An own walk-in shows only the toast "Walk-in added for Shreya", and the focus goes back to the button that opened the sheet.

## Different from Figma, or not in it: please check
- The button stays at the bottom of the screen with a line above it, however many stylists there are.
- "Free now" on a card that is not selected is green, as in the wireframe; the new frames do not show that case.
- "Pick a service" on the button before a service is chosen, "Choose a service first." under "Who's free now?".
- Nobody can take the visit today ("No time left today"), or nobody does all of the services: "Add walk-in", disabled.
- Also not drawn: services loading, no services yet, errors with Retry.
