# Figma notes — C2, C3 and their components

Read once on 2026-12-22, so nobody has to spend Figma MCP calls on them again. Names are Figma tokens (`client/tailwind.config.js`). Sizes in px at 360.

## C3 · Services (page 05 UI, node `16:1983`, 360 × 800)
Frame: vertical, fill `bg/canvas`, no gap.

| Part | Layout | Look |
|---|---|---|
| Header (360 × 113) | vertical, padding 12 / 16, gap 12 | fill `bg/surface`, bottom border 1 `border/default` |
| → Top bar (328 × 44) | horizontal, gap 8, centered | IconButton chevron-left ("Back to salon") + title block |
| → Title | vertical, gap 0 | "Choose services" `Heading/H3` `text/primary`; "Glow Unisex Salon · Satellite" `Caption` `text/secondary` |
| → Stepper | | Current=1 |
| Content (fills) | vertical, padding 16, gap 12 | group headings `Body/Strong` `text/secondary`, then ServiceCards |
| StickyFooter (360 × 73) | | "2 services · 1h 45m", "₹1,619", Button "Continue" |

Designer's notes: plum only for what the user chose and the one main action. Unavailable services stay visible with a reason. Each group = `<fieldset>` + `<legend>`, each card = checkbox. Footer total is `aria-live` and stays above the fold; focused items are never hidden behind it (WCAG 2.4.11).

## C2 · Salon page (page 05 UI, section `140:8366`, read 2026-12-23)
Content: padding 16, gap 16, one column, at most 560.

| State | Content |
|---|---|
| Open | Name `Heading/H1`; address `text/secondary`; dot + "Open now · Closes 9:00 pm" `status/success` · "Call" and "Directions" side by side (Secondary, with icon) · card with 3 services · "See all 24 services" (Ghost) · "Good to know" · footer "Book now" |
| Closed now | "Closed now · Opens tomorrow 10:00 am" in `text/secondary`: grey, not red, booking works all the same |
| With a photo | 16:9 on top. No photo = no empty box |
| Loading, slow start | after 3 s "Waking up the salon's booking page… this can take up to a minute", blocks 32, 20, 48, 208, 96 high |
| No services yet | Info "No services to book online yet" / "Please call the salon to book a visit.", then the two buttons |
| Could not load | Error "Could not load the salon" / "Check your internet and try again.", "Retry" |
| Not found | "Salon not found", "Please check the link, or ask the salon for a new one.", "Go to SalonBook" (leads to `/`) |

Services card: `bg/surface`, border 1 `border/default`, `radius/lg`, padding 4 / 16; rows 64 with a line between; name `Body/Strong`, minutes `Caption`, `Price`. To read, not to choose: that is C3.

"Good to know" (`GoodToKnow` in `SalonPage.jsx`) comes from the settings:
- "Book in 4 steps. No app, no login."
- "Free cancellation until 2 hours before."; with 0 hours "… until your visit starts."
- "₹200 advance now, or pay at the salon." Without "Pay at salon": "…, the rest at the salon." Without an advance: "Pay online, or pay at the salon." or "Pay online when you book."

"Opens …" comes from the API (`openNow`): today, tomorrow, a weekday, from a week on with the date; nothing within two weeks: only "Closed now".

Different from Figma: without an address there is no "Directions". A server error shows its own message, only a missing connection says "Check your internet".

## Components (page 03.1)
| Component | Spec |
|---|---|
| IconButton | 44 × 44, `radius/full`, icon 24 `text/primary`. Hover `bg/subtle`, Pressed `border/default`, Disabled icon `text/disabled` and not focusable. Focus ring 2 `border/focus`, 2 gap. Label required. |
| ServiceCard | padding 12 / 16, gap 12, `radius/md`. No: `bg/surface`, border 1 `border/strong` (66 high). Yes: `brand/primary-muted`, border 2 `brand/primary` (68 high). Hover: `bg/subtle` (border `border/hover` if not selected). Pressed: `bg/subtle`. Disabled: `bg/subtle`, border `border/default`, all text `text/disabled`, reason in Meta. Name `Body/Strong`, Meta `Caption`, gap 4; `Price`; checkbox 24, `radius/sm`, border 2 `border/strong` / filled `brand/primary` with check 16 `text/on-brand`. A11y: whole card is a `<label>` around a native checkbox; the price is read as "rupees 719". |
| Stepper | gap 8. "Step 1 of 4" `Caption` `text/secondary`, step name `Body/Strong`; 4 segments, 4 high, gap 4, `radius/sm`, `brand/primary` up to the current one, then `border/default`. `<nav aria-label="Booking progress">` with `<ol>`, `aria-current="step"`, segments `aria-hidden`. Not interactive. |
| StickyFooter | padding 12 / 16, gap 12, `bg/surface`, top border 1 `border/default`. Summary `Caption` `text/secondary`, total `Price`; Disabled: "Pick at least 1 service", "₹0" in `text/disabled`. Total in an `aria-live="polite"` region: "2 services, 1 hour 45 minutes, rupees 1619". Disabled button stays focusable and has a visible reason. |

## Decisions after the design (Sunil, 2026-12-22)
- Error Toast: an IconButton (X, "Dismiss") closes it. The shadow came later the same day.
- Input with Error + Focus: the border stays `status/error`, the focus ring sits outside the border.

Newer: `figma-notes-c4.md` (tokens, Toast shadow, C4).
