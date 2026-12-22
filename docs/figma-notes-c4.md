# Figma notes — C4 and the 2026-12-22 update

Read once on 2026-12-22, so nobody has to spend Figma MCP calls on it again. Same conventions as `figma-notes-c2-c3.md`.

## C4 · Stylist (page 05 UI, node `105:1052`, 360 × 800)
| Part | Layout | Look |
|---|---|---|
| Header (360 × 113) | as C3 | "Choose a stylist", "Glow Unisex Salon · Satellite", Stepper Current=2 |
| Content | vertical, padding 16, gap 12 | the rows below |
| → OptionCard (selected) | 328 × 68 | "Any available stylist" / "Earliest: Today · 10:30 am with Shreya" |
| → Heading | | "Or pick a stylist" `Body/Strong` `text/secondary` |
| → OptionCards | 328 × 66 | "Shreya" / "Senior stylist · Next free: Today · 10:30 am"; "Ravi" disabled / "Doesn't do Hair spa"; "Neha" disabled / "Doesn't do Haircut & blow dry or Hair spa" |
| → Helper | | `Caption` `text/secondary`: "Only stylists who can do all your services can be picked. To book Ravi, go back and remove Hair spa." |
| StickyFooter (360 × 73) | as C3 | same summary, Continue |

Designer's notes, and where they live in code (`client/src/pages/StylistStep.jsx`):
1. "Any" is first and selected by default; its line names the stylist the engine would pick → `any` of `GET /availability/next`.
2. Each stylist shows the next free time for these services → `staff[].next`, one request for the whole list.
3. Who cannot do every service stays visible, disabled, with the reason. The helper says how to fix it: it names the stylist with the fewest missing services.
4. No free time in the booking window → disabled, "No free time in the next 14 days" (the number is the salon's `bookingWindowDays`).
5. Continue is always on, because one option is always selected.
6. Radio group "Stylist" (`RadioGroup.jsx`): arrows only move the focus, Space selects; disabled options keep the focus so the reason is read.
7. No photos in the MVP.

**Not designed, decided in code**
- While the times load: "Finding the earliest time…" / "Senior stylist · Finding the next free time…". Names, reasons and Continue work already.
- The times do not load: error Banner + Retry; choosing and Continue still work.
- No stylist does all services, or everybody is full: every option is disabled, nothing is selected, the footer gives the reason, Continue is off, and a "Call" button shows. This is the one exception to note 5.
- Longer lines wrap ("Senior stylist · Next free: Tomorrow · 10:00 am" → the card is 82 high at 360). The time itself never breaks.

## Tokens and components
| Item | Spec |
|---|---|
| Sizes | `size/icon-sm` 16, `icon-md` 20, `icon-lg` 24, `touch` 44, `control` 48, `button-min-width` 96 |
| Border widths | `border-width/default` 1, `border-width/strong` 2 |
| `Shadow/Toast` | y 4, blur 16, black 16% |
| OptionCard | padding 12 / 16, gap 12, `radius/md`, colors and states as ServiceCard. Radio on the left: 24, `radius/full`, `bg/surface`, border 2 (`border/strong`, selected `brand/primary`, disabled `border/default`), dot 12 `brand/primary`. Title `Body/Strong`, description `Caption`, gap 4. |
| Toast Error | icon, message, action, IconButton X 44 × 44 inside the padding 12 / 16; 328 × 68 with two lines |
| Input Error focus | border 2 `status/error` inside, ring 2 `border/focus` outside, 2 gap |
| Button Loading | same width as Default; label at opacity 0, spinner 18 centered over it: three quarters of a ring, 2.5 thick |
| Logo · App icon | 64 × 64, radius 16, `brand/primary`, Lucide scissors 36 centered, stroke 2, `text/on-brand` |
| Logo · Horizontal | app icon + "SalonBook" as real text; meant for the headers of C2 and O1 |

**App icon files** (`client/public/icons`): `icon.svg` is the source. The PNGs are the same drawing at 192 and 512; maskable 512 and apple-touch 180 have `rx` removed. Rendered on macOS: set `width` / `height` in a copy of the SVG, then `sips -s format png copy.svg --out icon-192.png`.
