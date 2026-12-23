# Design System State (checkpoint)

_Last updated: 2026-12-22_

## Figma
- File: Salon Booking App (Drafts, free Starter plan)
- URL: https://www.figma.com/design/hDFGQbdL5nYEoBPFKgrUL5/Salon-Booking-App
- File key: `hDFGQbdL5nYEoBPFKgrUL5`
- Pages: `0:1` 01 Screen Inventory · `1:2` 02 Moodboard · `1:3` 03 Design System (Foundations) · 03.1 Components · 03.2 Icons · `1:4` 04 Wireframes · `1:5` 05 UI · `1:6` 06 Prototype
- Note: Figma MCP Starter plan call limit was hit on 2026-12-14.

## Decisions
- Brand: deep plum (`plum/600` #6E3466) + warm gold (`gold/400` #DFAA35), warm neutrals.
- Font: Plus Jakarta Sans (Google Fonts). Icons: Lucide (lucide-static 1.91.0, ISC) → `lucide-react` in code.
- Mobile design width: 360. Breakpoints 360 / 768 / 1440.
- WCAG 2.2 AA. Fixed failing tokens: status/success → #177A4C, status/warning → #955A00, border/strong → neutral/500, new accent/gold-strong (gold/700).

## Done
- [x] 02 Moodboard — 9 source cards (Tressnook, Branja, Sheikh Naeem, ILmix, BARBR/Sentobar, pws.coding, smartrevenue, Fade UI kit, ELPOIR) with "Used in" screen IDs + Take vs avoid + direction swatches; section locked
- [x] Foundations sheet now inside section "Foundations · Salon Booking App" on 03 Design System (rule 7), locked
- [x] Full-file audit (read-only script) 14 Dec: 0 issues — vars/aliases OK, all contrast pairs pass AA, no missing fonts, all wireframes tokenized + text-styled, no overlaps
- [x] 01 Screen Inventory — 25 frames in 4 sections (Customer booking flow, Customer account, Owner dashboard, Common)
- [x] Variables: Primitives (37), Color semantic (29, Light mode; verified by audit 14 Dec), Spacing & Radius (11 + 5)
- [x] Text styles: 10 (Display, Heading/H1–H3, Body/Large, Body/Default, Body/Strong, Label/Button, Caption, Price)
- [x] Foundations specimen sheet + Accessibility (WCAG 2.2 AA) section — node `4:93` (locked)
- [x] Button — component set `6:43`, 18 variants (Style × State), props: Label, Leading icon, Icon (instance swap). Section `6:44` (named "Button", page 03.1 Components, locked)
- [x] Input — section "Input" on 03.1 Components (locked), 6 variants (State=Default/Hover/Focus/Filled/Error/Disabled; Hover uses new token `border/hover` → neutral/600; Focus caret sits right after value), props: Label, Value, Helper text, Error message, Leading icon, Icon (instance swap). Version saved before it: "Before Input component"
- [x] TimeSlotChip — section "TimeSlotChip" on 03.1 Components (locked), 6 variants (State=Available/Hover/Focus/Pressed/Selected/Taken), 96×52, props: Time, Stylist, Show stylist. Includes a 360px "Morning" example and A11y notes (radio group). Version saved before it.
- [x] Icons — 38 Lucide components, section `7:2` (page 03.2 Icons, locked)

## Pending fixes (from rules audit)
- [x] Rule 7: Components → `03.1 Components` (section renamed "Button"), Icons → `03.2 Icons`
- [x] Rule 9: Foundations, Button and Icons sections locked

## Wireframes (page 04 Wireframes, low-fi greyscale, built from tokens)
- [x] Customer booking flow (360): C2 Salon page, C3 Services, C4 Stylist, C5 Date & time, C7 Confirm & pay, C9 Confirmed — each with a "Why this layout" note (research + inspiration source)
- [x] Owner Today: O3 mobile 360 + O3 desktop 1440 (per-stylist columns, stats strip, walk-in, live toast, drag + "Move to…")
- [x] Customer Home & manage booking (360): C1 Home (upcoming card, next-free time on salon cards, no map in MVP), C10 Manage booking (no-login link, "Yes, I'm coming", cancel cutoff + past-cutoff state)
- [x] Owner Setup & manage (360): O2 Onboarding step 2 of 4 (services), O4 Booking drawer (bottom sheet, one primary action per status, "Move to…"), O5 Add walk-in (who's free now, phone optional), O7 Services (shown-online toggle + empty state), O8 Staff (hours, breaks, leave chip)
- [x] Customer Payment (360): C8 Pay (10-min hold timer as live status, advance / full / pay at salon from O9 settings, cancel + refund rule before paying), C8 Payment failed (no money taken + auto-refund line, hold continues, retry / other method / pay at salon), C8 Payment cancelled (Razorpay dismissed = amber not error, hold kept), C8 Hold expired (slot released, same time offered again if free, else nearest)
- [x] Owner Account, bookings & settings (360): O1 Log in (generic error, show password, rate-limit told up front), O1 Sign up (only go-live fields, helper says why), O6 Bookings list (search name/phone, date + stylist + status filters, status as word, empty state, row → O4 drawer), O9 Salon settings (single source for cancellation / advance / pay at salon / hours; hold fixed 10 min), O10 Share link + QR (copy, wa.me share, QR poster PDF, Instagram bio tip, 'Link copied' toast)
- [x] 4-step flow (14 Dec): C8 Pay became **C7 · Confirm & pay** (details + review + payment on one screen, Step 4 of 4); old C6 Details and C7 Review frames kept but dimmed with a "Merged into C7" tag; new state **C8 · Paid after hold ended** (late UPI: re-book nearest time with same payment or one-tap refund). Section renamed "Wireframes · Customer · Confirm & pay + payment states (360)". 01 Screen Inventory updated with Sunil's OK: C6 dimmed "merged into C7", C7 → Confirm & pay, C8 → Payment states; wireframe stepper labels now end with "Confirm & pay"
- [x] All MVP wireframes done (20 screens/states). Deferred to v2 (optional customer account): C11 My bookings, C12 Customer login
- Inspiration used: Tressnook (two-week strip, grouped slots, summary card, per-chair columns, stats strip), Sheikh Naeem (stepper), Fade UI kit ("Any available · fastest"), pws.coding (open-now line, no-OTP booking link), ELPOIR (instant alert, walk-in, pay at salon), Branja (breaks as grey blocks), smartrevenue (reminder with Confirm/Cancel), BARBR/Sentobar (owner sidebar)

## Components the wireframes need (built 14 Dec, page 03.1 Components, each in its own locked section with A11y notes; version saved before each batch)
- [x] StatusPill — 6 variants (Status=Booked/Waiting/In chair/Completed/Cancelled/No-show), icon + word, non-interactive
- [x] Toggle — 8 variants (Checked=On/Off × State=Default/Hover/Focus/Disabled), props Label, Description, Show description; APG Switch; whole row 328×48
- [x] Banner — 4 variants (Style=Info/Success/Warning/Error), props Title, Message, Show message; error = role="alert"
- [x] Toast — 3 variants (Style=Default/Success/Error), props Message, Action label, Show action; aria-live polite, auto-hide 6s paused on hover/focus
- [x] ServiceCard — 10 variants (Selected=No/Yes × State=Default/Hover/Focus/Pressed/Disabled), props Service name, Meta, Price, Show meta; APG Checkbox
- [x] Stepper — 4 variants (Current=1–4: Services, Stylist, Date & time, Confirm & pay); text carries meaning, segments decorative. (Was 5 steps by mistake; fixed 14 Dec to match UX goal ≤ 4 steps and the wireframes)
- [x] DateChip — 7 variants (State=Available/Hover/Focus/Pressed/Selected/Full/Closed), props Day, Date, Free slots; APG Radio group; 360 example strip
- [x] StatCard — 2 variants (Tone=Neutral/Brand), props Label, Value, Hint, Show hint; 2×2 stats strip example (360)
- [x] BookingCard — 4 variants (State=Default/Hover/Focus/Pressed), props Time, Customer, Service, Payment; nested StatusPill exposed; status examples
- [x] IconButton — 5 variants (State=Default/Hover/Focus/Pressed/Disabled), 44×44 round, Icon instance swap (default chevron-left); aria-label required
- [x] OptionCard — 10 variants (Selected=No/Yes × State=Default/Hover/Focus/Pressed/Disabled), props Title, Description, Show description; APG Radio group
- [x] SummaryCard — 1 variant (Type=Booking), props Salon, When, Item 1/2 + prices, Total label, Total, Split, Show item 2, Show split; used in C7, later C9/C10
- [x] NavItem — 4 variants (State=Default/Hover/Focus/Current), props Label, Icon (instance swap); owner sidebar, aria-current="page"
- [x] StickyFooter — 2 variants (State=Default/Disabled), props Summary, Total; nested Button exposed; WCAG 2.4.11 note
- Build notes: all spacing/radius bound to space/* and radius/* tokens; all text/background pairs ≥ 4.5:1 (lowest status/info on info-subtle 4.56); focus ring = absolute 2px border/focus rectangle, parent clipsContent off
- Gotcha (Scripter): binding several variants' text to one TEXT property makes them all show the property default → keep variant-specific words out of shared properties (StatusPill has no Label prop for this reason)
- Gotcha (Scripter): a bound colour on a RECTANGLE rendered as its raw fallback (black) → set the paint colour to the token's resolved value AND bind the variable
- Gotcha (Scripter): combineAsVariants needs the components on the same page as the parent → setCurrentPageAsync(componentsPage) before creating them
- Known issue: Input State=Default shows a placeholder text layer that is NOT bound to the Value property (C7 email needed a text override) → bind it when Input is next edited
- Not needed yet: Tabs, Badge (= StatusPill), Slot placeholder, Checkbox/Radio as standalone (inside ServiceCard / TimeSlotChip / DateChip)

## 05 UI (brand colours, built only from component instances)
- [x] C3 · Services (360) — section "UI · Customer · C3 Services (360)": header (back 44×44 + title + salon), Stepper Current=1, 2 category groups, ServiceCard ×6 (2 selected, 1 disabled with reason), StickyFooter "2 services · 1h 45m · ₹1,619". Notes: plum only for selection + main action, gold for highlights
- [x] C5 · Date & time (360) — IconButton back + prev/next, Stepper Current=3, DateChip strip (Mon 14 selected, Wed 16 Full), "only times that fit 1h 45m" hint, TimeSlotChip groups Morning/Afternoon/Evening (2 Taken, 10:30 Selected, Show stylist off), StickyFooter "Mon 14 Dec · 10:30 am – 12:15 pm · ₹1,619". C3 back button swapped to IconButton
- [x] C7 · Confirm & pay (360, full scroll 1304px, fold line at 800) — IconButton, Stepper Current=4, Banner Info hold timer, SummaryCard, Input ×3 (name, mobile, email optional), OptionCard ×3 (advance selected / full / pay at salon), cancellation rule + Razorpay note, StickyFooter "Advance now · ₹200" with Button "Pay ₹200"
- [x] O3 · Today (360 + 1440) — section "UI · Owner · O3 Today (360 + 1440)". Mobile: title + bell IconButton + full-width "Add walk-in" Button, 2×2 StatCards, BookingCards grouped Now / Later today, Toast new booking. Desktop: NavItem sidebar (Today current), title + New booking / Add walk-in Buttons, 5 StatCards, one column per stylist (Shreya, Ravi, Neha) with BookingCards + dashed break block, Toast bottom-right
- [ ] Later (during build): C9 Confirmed, C10 Manage booking, O4 Booking drawer in UI — wireframes exist

## Next
- Phase 2 (design) is closed for now: foundations, 17 components + 38 icons, all MVP wireframes, 4 key UI screens.
- Phase 3 — build plan: 05 architecture ✅, 06 DB schema ✅, 07 slot engine ✅, 08 API ✅. Still open: step 5 folder structure & weekly roadmap (`docs/09`).
- **Now: Phase 4 — build.** Step 1–2 ✅ (skeleton, slot engine, models). Step 3 ✅ in code: endpoints 2–6 (`server/src/routes/public.js`), demo seed (`npm run seed`), unit tests + API integration tests (`public.integration.test.js`). Integration tests run on the Mac only (Claude's sandbox can't download the MongoDB binary). Step 4a ✅ owner auth (endpoints 13–18: signup, login + 5-try lock, refresh, logout / log out everywhere, me, socket token; bcryptjs + jsonwebtoken + cookie-parser). Step 4b ✅ owner setup (endpoints 19–25: salon get/patch with key-by-key settings merge, go-live with `SETUP_INCOMPLETE` checklist, services, staff; `server/src/routes/owner.js` + `lib/ownerInput.js`, 19 integration tests in `owner.integration.test.js`). Go-live fix: a stylist is ready only if they work on an open day with overlapping hours; `GET /owner/salon` returns `setupGaps`. Step 4c ✅ owner daily work (endpoints 26–31: Today with stats, bookings list with escaped search, booking drawer with visitCount + allowedActions, status moves with `NO_SHOW_TOO_EARLY`, move with block restore, salon cancel with pending refund, free-now, walk-ins; `server/src/routes/ownerBookings.js`, fake-clock tests in `ownerBookings.integration.test.js`). Expired hold blocks are cleared inside `claimBlocks`. Step 5 ✅: 5a jobs router (`/jobs`, constant-time `X-Jobs-Secret`, idempotent `release-holds`) and manage actions (`can` flags, pay at salon, confirm, customer cancel with `CUTOFF_PASSED`); 5b Razorpay (`services/razorpay.js` over fetch, order on online bookings with 502 cleanup, signed raw-body webhook with duplicate/amount/late-payment handling, rebook or refund of a late payment via an atomic `lateChoice`, real refunds on customer and salon cancel). Fake Razorpay client in tests, no network. 172 tests. Real Razorpay test keys still to add in `server/.env`. Step 6 ✅: rate limits; Socket.io (`src/socket.js`, `services/events.js`, room per salon from the signed socket token); emails (`services/email.js` log/resend, `emailTemplates.js`, confirmed + cancelled + reminder); jobs `send-reminders`, `daily-summary`, `retry-refunds` (5 tries, then O3 `stats.refundsNeedingAttention`). 219 tests. Real Resend key still to add; O3 has no design yet for the refunds-needing-attention hint. Step 7a ✅ client foundation (`client/`): all Figma tokens in `tailwind.config.js`, API client, money/time helpers, routes with empty pages, PWA manifest + icons, and 5 components built from the Figma sets: Button, Input, StatusPill, Banner, Toast (`src/components`, all variants on `/dev/components`). Step 7b ✅ C2 salon page and C3 services with real data: IconButton, ServiceCard, Stepper, StickyFooter; loading / waking up / 404 / error / no-services states; choices in the URL. Specs kept in `docs/figma-notes-c2-c3.md`. Step 7c ✅ C4 stylist: OptionCard + OptionGroup, next free time per stylist from `GET /availability/next`, owner endpoint `retry-refund`; Figma tokens, Toast shadow, Button spinner and logo icons synced. Specs in `docs/figma-notes-c4.md`. Step 7d ✅ C5 date & time: RadioGroup (arrows move, Space selects), DateChip, TimeSlotChip, date and time in the URL, "Just booked" banner. Specs in `docs/figma-notes-c5.md`. Step 7e ✅ C7 Confirm & pay (step 4 of 4: details + review + payment on one screen; there is no C6): SummaryCard, Input with a fixed prefix, Razorpay popup, C8 payment states with the hold timer, a simple C9 with the booking link. Specs in `docs/figma-notes-c7.md`. Razorpay is mocked in tests; the real popup is not tried yet (no keys). Retried bookings are safe: `Idempotency-Key` per attempt, unique per salon (docs/08 §3.4). `npm run tunnel` gives Razorpay's test webhook a public URL. Demo payments (`PAYMENT_PROVIDER=demo`, the default) stand in for Razorpay, whose test keys need a finished onboarding: same webhook code, own bottom sheet (docs/08 §3.5b). Next: step 7f, C10 Manage booking (cancel, confirm, late payment) and C9 in its final look, once both are designed in Figma.
- [x] Figma C5 shows Mon 14 now.
- C5: strike-through on Taken / Full / Closed is in the notes but not in the drawn variants; the Button note on `03.1 Components` still says min width 88 (seen 2026-12-22), the token is 96. To fix in Figma.
- Optional: show O3 Today to 2–3 real salon owners and note their feedback in `docs/01-research.md`.

- Step 8a ✅ (2026-12-23) owner app: O1 log in / sign up, session with `?next=`, O3 Today (live + polling, setup and refund warnings, toast), simple O4 drawer. New components in code: StatCard, BookingCard, NavItem, Sheet. Next: O5.

- Step 8b ✅ (2026-12-23) O5 Add walk-in as a sheet on Today, account menu on a phone, "log out everywhere" at once on every device. New in code: WalkInSheet, ServiceChip, AccountMenu. Notes: `docs/figma-notes-o5.md`. Next: the rest of O4 (move, cancel), O6–O10.

- Step 8c ✅ (2026-12-23) Figma sync C8–C10 + Overlays: payment states with the hold timer, C9 with `.ics`, C10 (coming, cancel, past cutoff), one Sheet pattern (handle, tap on the scrim closes), demo checkout and account menu as drawn. Notes: `docs/figma-notes-c8-c10.md`. Next: "Forgot password" or the rest of O4 (move, cancel).

- Step 8d ✅ (2026-12-23) Figma sync O5: FilterChip (was ServiceChip), states loading, just booked (409) and nobody free, "Free now" in `text/primary` on the selected card. Notes: `docs/figma-notes-o5.md`. Next: "Forgot password" or the rest of O4 (move, cancel).

- Step 8e ✅ (2026-12-23) O4 complete: "Move to…" and "Cancel booking" as sheets on the drawer. New in code: MoveSheet, CancelSheet, TimePicker (date strip and times, shared with C5). C8 has only "Pay at salon instead" next to the payment button. The app is called SalonBook. Notes: `docs/figma-notes-o4.md`. Next: "Forgot password" or O6–O10.

- Step 8f ✅ (2026-12-23) Figma sync: FilterChip states; "Cancel this booking?" is one component for C10 and O4. Next: "Forgot password" or O6–O10.

- Step 9a ✅ (2026-12-23) O7 Services and O8 Staff, email after a move. New in code: Toggle (as in Figma), select as a look of Input, FormSheet, HoursFields, OwnerPageHeader. Notes: `docs/figma-notes-o7-o8.md`. Next: O6, O9, O10 or "Forgot password".

- Step 9b ✅ (2026-12-23) Figma sync: O4 Move and Cancel sheets, O7 and O8 as drawn on 05 UI. New in code: ToggleRow (words open, switch switches), TellCustomer. The salon's reason is in the cancellation email. Notes: `docs/figma-notes-o4.md`, `docs/figma-notes-o7-o8.md`. Next: O6, O9, O10 or "Forgot password".

- Step 9c ✅ (2026-12-23) O6 Bookings: search, filters in the address bar, list by day, table from 1440, "Load more". O8: "Works here" and a warning when a skill is taken away. No new component. Notes: `docs/figma-notes-o6.md`, `docs/figma-notes-o7-o8.md`. Next: O9, O10 or "Forgot password".

- Step 9d ✅ (2026-12-23) Figma sync: O6 at 360 and 1440, O8 details, Select. New in code: Select, FilterRadio (FilterChip as a radio), sheets for day hours, break and leave, BookingsToCheck. The 409 of a stylist's change now brings whole cards and a finer reason. Notes: `docs/figma-notes-o6.md`, `docs/figma-notes-o7-o8.md`. Next: O9, O10 or "Forgot password".

- Step 9e ✅ (2026-12-23) O9 Settings, O10 Share link, O2 Setup in 4 steps, built from the wireframes on 04 with existing components and tokens. New in code: SettingRow, ShareLink (QR code and A4 poster), SetupToDo, EmptyBox and LoadState (were copied in O7 and O8), `useBookingsToCheck` (O8 and O9), Stepper with other steps. Sign up leads to O2. All owner pages exist now. Notes and open questions: `docs/figma-notes-o2-o9-o10.md`. Next: UI design of O2, O9 and O10 on 05 UI, then sync; "Forgot password".

- Step 9f ✅ (2026-12-23) Figma sync O9, O10 and O2 (05 UI): closed dates with their own row and sheet, O9 at most 720 wide, opening hours in step 1 of the setup, the main button of "Almost there" does what is missing, O3 says "Connected". No new component or token. Open differences: `docs/figma-notes-o2-o9-o10.md`.

- Step 10a ✅ (2026-12-23) "Forgot password": link on O1, `/owner/forgot-password`, `/owner/reset-password`, endpoints 18a and 18b, one-time link by email. Built from the parts of the login page, no new token or component look. Notes: `docs/figma-notes-o1-o3.md`. Next: its UI design in Figma, then the deploy.
- Step 10b ✅ (2026-12-23) The whole app follows 05 UI: C2, C5 and C7 states; O4 drawer; one menu sheet on every owner page up to 767; O2, O9 and O10; O1 with the `Logo`, and the reset email. New components: `Logo`, `RowCard`, `SalonFields` (`useSalonForm`), `ownerPages`. The label `openNow` of the public salon API now says when a closed salon opens.
- Step 10c ✅ (2026-12-23) C1 Home, the demo salon with its Banner on C2–C7 and all owner pages, all pages in the phone menu. No new token or component look; `DemoBanner` is the Info Banner. Notes: `docs/figma-notes-c1.md`. Deploy is prepared, not done: `docs/09-deploy.md`. **Next: the deploy, then the case study.**

## Backlog
- [x] "Forgot password" (step 10a) and its UI design (step 10b). Still open: a real email through Resend.

## Gaps found while building the components (Figma has no token or no answer; nothing invented as a color)
- [x] Sizes and border widths are Figma variables now (`size/*`, `border-width/*`) and in `client/tailwind.config.js`: `size-icon-md`, `size-touch`, `h-control`, `min-w-button-min-width` (96, was 88), `border-width-strong`. A test keeps the raw numbers out of components.
- [x] Icons 14 → 16 (`size/icon-sm`), spinner 18 → 20 (`size/icon-md`), Button Secondary border 1.5 → 1. Focus ring radius = control radius + 4 is a rule, not a token.
- Still a raw number in Figma, no variable: border 1.5 on TimeSlotChip Hover / Pressed.
- [x] Effect style `Shadow/Toast` (0 4 16, black 16%) → `shadow-toast`.
- [x] Toast Error has the IconButton X in Figma and in code, 44 × 44 inside the normal padding (Toast is 68 high then).
- [x] Input `State=Error focus` is in Figma and matches the code: red border inside, focus ring 2 with a 2 gap. In Figma the variant lies exactly on top of `Error` (both X 1480, Y 40): move it.
- IconButton on a dark surface (Toast) is not designed. Code: white icon, same hover / pressed circles with a dark icon on them.
- [x] C2 with all its states is in Figma and built (step 10b): `docs/figma-notes-c2-c3.md`.
- Not designed: loading skeleton, "Waking up…" line, "Salon not found", error with Retry, salon without services. Code: `border/default` blocks, Banner, Button.
- [x] C4 states (loading, failed, no stylist fits, all full) are in Figma now and built: `docs/figma-notes-c4.md`.
- [x] C5 and C7 states (loading, errors, "no free day", "Change" links) are in Figma and built (step 10b): `docs/figma-notes-c5.md`, `docs/figma-notes-c7.md`. The hold timer is on C8 only.
- [x] C8–C10 and the cancel sheet are in Figma and built; button labels are centered there too. A few states are not designed, listed in `docs/figma-notes-c8-c10.md`.
- [x] Scrim behind bottom sheets: `overlay/scrim` = `text/primary` at 50 % (decided 2026-12-23) → `backdrop:bg-overlay-scrim` in `Sheet.jsx`, used by every sheet. In Figma as a variable since 2026-12-23, same value.
- [x] O7 and O8 lists and sheets, O4 Move and Cancel are in Figma and built. Questions in `docs/figma-notes-o7-o8.md`.
- [x] Select is in Figma and built (Default and Focus; Hover, Error, Disabled and helper text are taken from Input).
- A Toast that stays (X, not an error) is not in Figma.
- [x] O6 is in Figma at 360 and 1440 and built; what is not drawn: `docs/figma-notes-o6.md`.
- [x] O2, O9 and O10 are built like the UI design (05 UI, step 10b). What is different on purpose: `docs/figma-notes-o2-o9-o10.md`.
- [x] O1 with Forgot password and the reset email, all six O4 drawer states and the phone menu are built like the UI design (step 10b): `docs/figma-notes-o1-o3.md`, `docs/figma-notes-o4.md`. Tablet is not drawn.
- The mark of `Logo` (Type=Horizontal) has a corner radius of 8 in Figma, which is no radius token (6, 10, 16, 24). Code: the app icon as it is.
- The other emails (booked, moved, cancelled, reminder, daily summary) have no design yet and stay plain.
- [x] `FilterChip` (`118:2998`) and the O5 screens are in Figma and built; the account menu sheet too (05 UI, Overlays).
- [x] FilterChip Hover, Pressed and Focus are in Figma and match the code (2026-12-23): `docs/figma-notes-o5.md`.
- `status/success` on `brand/primary-muted` has a contrast of 4.2: not used for text there.
- Desktop layout of C2–C5 is not designed. Decided 2026-12-22: customer pages (C2–C10) are one centered column, max 560 (`max-w-customer`); owner pages use the full width; the footer is part of the page from 1440.
- [x] Skeleton blocks are `border/default` (decided 2026-12-22; `bg/subtle` was too faint on `bg/canvas`).
- [x] `Logo` → `client/public/icons`: `icon.svg` (favicon), 192 / 512 with the rounded corners, maskable 512 and apple-touch 180 full-bleed because the phone cuts the shape itself. The horizontal lockup is `Logo.jsx`: O1 and the reset email.
- [x] Button Loading: only the spinner shows, over the invisible label, so the width stays. Screen readers hear `loadingLabel`.
- Breakpoint names in code: `tablet:` (768), `desktop:` (1440); 360 is the base.

## Working notes
- Figma MCP answered some read calls on 2026-12-22 (variables, text styles, components), then hit the plan limit again the same day. C2 and C3 were read in the browser instead.
- Button examples row: intentionally skipped (demo only; Button props are verified). Usage examples will appear in real screens on 05 UI instead.
- Each new component goes in its own section on `03.1 Components` (rule 7).
- Figma MCP: Starter = 20 calls/month, used up on 2026-12-14. Now: Scripter plugin in Figma desktop app (code paste + run). Note: `figma.createAutoLayout` does not exist in Scripter; use createFrame + layoutMode.
