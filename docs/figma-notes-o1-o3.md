# Figma notes — O1, O3 and the simple O4

Read once on 2026-12-23 in the browser (the MCP limit was used up), so nobody has to do it again. Text and looks are as drawn; sizes are measured on the screen.

## O1 · Account (page 05 UI, section "UI · Owner · O1 Account + Forgot password (360)" `137:7923`, step 10b)
This is what counts now; the wireframe below is how it began.
- Every page without a login: `Logo` (Type=Horizontal, mark 32) on top, leads to `/`; then the title. Padding 32 / 16, at most 560, centered.
- Log in, Sign up ("Next: 4 quick setup steps. Free, no card needed."), Forgot password, link sent, new password, too short, link does not work, password changed: texts as drawn, see the table below.
- Reset email (`passwordReset` in `emailTemplates.js`): card 560, padding 32, logo, title, who asked, button, "The link works once and for 30 minutes.", "Was it not you? Then do nothing. Your password stays the same." The other emails are not designed yet and stay plain.

Different from Figma: the mark is `/icons/icon.svg`, with the corners of the app icon (8 at this size, which is no radius token). In the email it is the PNG of the same icon, because Gmail shows no SVG. The logo has a target of 48, it is drawn 32 high.

## O1 · Log in / Sign up (page 04 Wireframes, "Owner · Account, bookings & settings", nodes `13:1116`, `13:1142`)
| Part | Log in | Sign up |
|---|---|---|
| Top line, title | "Salon Booking · for owners", "Welcome back" | same, "Get your salon online" |
| Switch | Log in / Sign up, the current one white on `bg/subtle` | same |
| Error | Banner "Email or password is wrong" / "Check both and try again. After 5 tries, wait 10 minutes." | — |
| Fields | Email, Password with "Show" inside | Your name, Salon name ("Used in your booking link"), Mobile number, Email, Password ("At least 8 characters", "Show") |
| Button | "Log in" | "Create account · free" |
| Below | "Forgot password?" | "Next: 4 quick setup steps (O2). Free, no card needed." |

Designer's notes: the error never says which field is wrong but says what to do next; "Show" and correct autocomplete; the limit is told up front; only what is needed to go live, with a helper text saying why; labels always visible.

In code (`client/src/pages/OwnerLoginPage.jsx`), different on purpose:
- The product name is "SalonBook", as in the `Logo` component.
- **No mobile number** (decided 2026-12-23: name, salon name, email, password). It can be added in O9.
- "Forgot password?" is a ghost button below "Log in" (since step 10a), and takes the email along that is typed already.
- The limit is always on the page, not only in the error. A locked account: "Too many tries. Try again at 7:42 pm", on the salon's clock, rounded up to the next minute.
- The wrong password has no red border: the generic error blames no field.
- Two addresses, `/owner/login` and `/owner/signup`. `?next=` brings the owner back to the page they wanted; only `/owner…` paths are accepted.

## Forgot password (steps 10a and 10b)
Built from the parts of the login page (`AuthParts.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`). API: `docs/08-api.md` #18a, #18b.
| State | Text |
|---|---|
| `/owner/forgot-password` | "Forgot your password?", Email, "Send link", "Back to log in" |
| Sent, or no such account | Banner success "If this email has an account, we sent a link" "It works once and for 30 minutes. Nothing there? Look in your spam folder." The form stays, the button says "Send again" |
| Could not send (no network, too many) | Banner error "Could not send the link" and why |
| `/owner/reset-password` | "Choose a new password", "New password" with Show, "Save new password"; says before that every device is logged out |
| Link too old, used, wrong, or page reloaded | One message: "This link does not work any more", "Send a new link", "Back to log in"; no form |
| Saved | Login page with Banner success "Password changed" |
| Email | see above |

## O3 · Today (page 05 UI, nodes `33:2465` 360, `33:2574` 1440, states `105:738`)
| Part | 360 | 1440 |
|---|---|---|
| Header | "Today · Mon 14 Dec", "Glow Unisex Salon · 10:40 am", bell, full-width "Add walk-in" | "Today · Monday, 14 Dec", "10:40 am · 12 bookings · 3 stylists working", New booking, Add walk-in |
| Menu | — | sidebar 240: salon, area, NavItems Today, Bookings, Services, Staff, Share link, Settings |
| Stats | 2 × 2: Booked, In chair, Waiting, Taken today (brand) | 5 in a row, with To check out |
| Bookings | "Now", then "Later today" | a column per stylist: name, "Hair & colour · free at 12:15", cards, dashed break |
| Toast | bottom | bottom right |

Notes, and where they live:
1. The setup warning comes from `setupGaps` of `GET /owner/salon`, cannot be dismissed, goes away when the gap is fixed. It sits above the stats. One action per gap, in this order: openingHours → "Set opening hours" (O9), services → "Show a service online" (O7), staff → "Add hours for <name>", or "Add a stylist" if there is none (O8).
2. The copy says what the customer sees ("no times"), not a system state.
3. The refund warning sits right under the stats. One refund: "Open booking".
4. Banners are `role="status"`; their action is a real button after the text.
5. The Toast region is polite; every card is one button that opens O4; the sidebar is a `<nav>` with `aria-current`.

In code (`OwnerLayout.jsx`, `OwnerTodayPage.jsx`, `lib/today.js`, `lib/live.js`):
- **"Now"** = waiting, in the chair, then booked visits whose time has come. A third group **"Done"** keeps completed visits and no-shows findable.
- An event only triggers a new `GET /owner/today`; new bookings and status changes come from comparing two answers, so they are told the same way with and without the socket.
- "Connected" / "Reconnecting…" next to the time. Without the socket, or after a failed request: every 30 s.
- 768 and up gets the 1440 layout, with as many columns as fit. Most laptops are narrower than 1440.
- Several refunds: one button per booking (at most 3 at a time), because the filtered O6 list does not exist yet.
- The column says "busy till …" or the next break. "Free at …" and "3 stylists working" would need the working hours in `/owner/today`.

**Decided 2026-12-23:** on a phone an IconButton "Account menu" at the right of the header opens a sheet with all other pages, Log out, Log out everywhere (now in Figma: `figma-notes-c8-c10.md`, Overlays); from 768 log out stays at the bottom of the sidebar. No bell in the MVP. "New booking" opens O5 Add walk-in.

The page links under the list are gone (step 10b): on a phone every owner page has the menu button. **Not designed:** no-bookings texts; tablet.

## O4 · Booking drawer (page 04 Wireframes, node `12:635`)
Bottom sheet: name, X, phone · 3rd visit, Call; box with time and stylist, services with prices, money; status; one main action, Move to…, No-show, Cancel booking. Notes: Esc / X closes and the focus stays inside; one primary action per status; "Move to…" is the keyboard way to drag.

Built now (`BookingDrawer.jsx`): reading, Check in / Start / Complete / No-show (only what `allowedActions` allows, the first one primary) and "Try refund again". Since step 8e also move and cancel: `docs/figma-notes-o4.md`. On a wide screen it is the same centered sheet; no desktop drawer is drawn.
