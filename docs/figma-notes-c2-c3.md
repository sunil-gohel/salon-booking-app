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

## C2 · Salon page (page 04 Wireframes, node `11:32`, 360 × 694, wireframe only)
Frame: vertical, padding 16 (top/bottom), gap 16. Top to bottom:
1. Header: ← + salon name
2. Photo 16:9, `bg/subtle`, `radius/md`: **one** light image, lazy, no carousel (budget Android on slow 4G)
3. Salon name (H2), "★ 4.6 (212) · Satellite, Ahmedabad · 1.2 km", "● Open now · Closes 9:00 pm" in `status/success`
4. Category chips
5. Three services: name (`Body/Strong`), "45 min · ₹719" (`Body/Default`, `text/secondary`), "+ Add" on the right
6. "See all 24 services ›"
7. Sticky footer with one full-width button

Designer's notes: "Open now" answers the first question without a call. Price + duration on every row, because a surprise bill is a top complaint.

**Built differently, and why**
- No header with ←: people arrive from a link or QR code, there is no page before this one, and the name is right below.
- No rating or distance: reviews are v2 and the API has no such data.
- No category chips: there is no chip component yet, and C3 groups by category.
- No "+ Add" on the rows: one main action, services are chosen on C3. "See all" shows only with more than 3 services.
- Added: address and a "Call" button (Step 7b brief). The button says "Book now".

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
