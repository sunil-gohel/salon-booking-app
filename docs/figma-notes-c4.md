# Figma notes — C4 and the 2026-12-22 update

Read once on 2026-12-22, so nobody has to spend Figma MCP calls on it again. Same conventions as `figma-notes-c2-c3.md`.

## C4 · Stylist (page 05 UI, node `105:1052`, 360 × 800)
| Part | Layout | Look |
|---|---|---|
| Header (360 × 113) | as C3 | "Choose a stylist", "Glow Unisex Salon · Satellite", Stepper Current=2 |
| Content | vertical, padding 16, gap 12 | the rows below |
| → OptionCard (selected) | 328 × 68 | "Any available stylist" / "Earliest: Today, 10:30 am · Shreya" |
| → Heading | | "Or pick a stylist" `Body/Strong` `text/secondary` |
| → OptionCards | 328 × 66 | "Shreya" / "Next free: Today, 10:30 am" (no role: it does not help to choose); "Ravi" disabled / "Doesn't do Hair spa"; "Neha" disabled / "Doesn't do Haircut & blow dry or Hair spa" |
| → Helper | | `Caption` `text/secondary`: "Only stylists who can do all your services can be picked. To book Ravi, go back and remove Hair spa." |
| StickyFooter (360 × 73) | as C3 | same summary, Continue |

Designer's notes, and where they live in code (`client/src/pages/StylistStep.jsx`):
1. "Any" is first and selected by default; its line names the stylist the engine would pick → `any` of `GET /availability/next`.
2. Each stylist shows the next free time for these services → `staff[].next`, one request for the whole list.
3. Who cannot do every service stays visible, disabled, with the reason. The helper says how to fix it: it names the stylist with the fewest missing services.
4. No free time in the booking window → disabled, "No free time in the next 14 days" (the number is the salon's `bookingWindowDays`).
5. Continue is on whenever one option can be selected. Exceptions: the states below.
6. Radio group "Stylist" (`RadioGroup.jsx`): arrows only move the focus, Space selects; disabled options keep the focus so the reason is read.
7. No photos in the MVP.

## C4 · states (page 05 UI, section "UI · Customer · C4 states (360)", node `106:1164`)
| State | Content | Continue |
|---|---|---|
| Loading | 4 grey cards `border/default` (68 + 3 × 66), "Finding free times…" as live text; after 3 s the "Waking up…" line of C2 / C3 | off |
| Times failed to load | Banner Error "Couldn't load free times" / "Check your internet and try again. Your services are saved.", Button Secondary "Try again" (asks only `/availability/next`) | off: no booking without times |
| No stylist fits | every card disabled, "Any": "No stylist does all of these together"; Banner Info "Book these as two visits" / "Or go back and remove one service. The salon can also help on a call."; "Change services" (C3, choice kept) and "Call salon" (`tel:`) | off |
| All full | same layout, "Any": "No free time in the next 14 days", Banner "Fully booked" + "Call salon" | off |

Decided in code: no request at all when no stylist fits; "separate visits" for 3 or more services; no "Call salon" without a phone number; "Fully booked" has a "Change services" button too, because fewer services may fit in.

## Tokens and components
| Item | Spec |
|---|---|
| Sizes | `size/icon-sm` 16, `icon-md` 20, `icon-lg` 24, `touch` 44, `control` 48, `button-min-width` 96 |
| Border widths | `border-width/default` 1, `border-width/strong` 2 |
| `Shadow/Toast` | y 4, blur 16, black 16% |
| OptionCard | padding 12 / 16, gap 12, `radius/md`, colors and states as ServiceCard. Radio on the left: 24, `radius/full`, `bg/surface`, border 2 (`border/strong`, selected `brand/primary`, disabled `border/default`), dot 12 `brand/primary`. Title `Body/Strong`, description `Caption`, gap 4. |
| Toast Error | icon, message, action, IconButton X 44 × 44 inside the padding 12 / 16; 328 × 68 with two lines |
| Input Error focus | border 2 `status/error` inside, ring 2 `border/focus` outside, 2 gap |
| Button Loading | same width as Default; label at opacity 0, spinner 20 (`size/icon-md`) centered over it: three quarters of a ring, 2.8 thick |
| Icons in StatusPill and TimeSlotChip | 16 (`size/icon-sm`), were 14 |
| Button Secondary | border 1 (`border-width/default`), was 1.5 |
| Focus ring | radius of the control + 4 (2 gap + 2 ring). A rule, not a token; CSS outlines do it by themselves |
| Logo · App icon | 64 × 64, radius 16, `brand/primary`, Lucide scissors 36 centered, stroke 2, `text/on-brand` |
| Logo · Horizontal | app icon + "SalonBook" as real text; meant for the headers of C2 and O1 |

**App icon files** (`client/public/icons`): `icon.svg` is the source. The PNGs are the same drawing at 192 and 512; maskable 512 and apple-touch 180 have `rx` removed. Rendered on macOS: set `width` / `height` in a copy of the SVG, then `sips -s format png copy.svg --out icon-192.png`.
