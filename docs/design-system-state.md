# Design System State (checkpoint)

_Last updated: 2026-12-14_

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
- [x] 01 Screen Inventory — 25 frames in 4 sections (Customer booking flow, Customer account, Owner dashboard, Common)
- [x] Variables: Primitives (37), Color semantic (28, Light mode), Spacing & Radius (11 + 5)
- [x] Text styles: 10 (Display, Heading/H1–H3, Body/Large, Body/Default, Body/Strong, Label/Button, Caption, Price)
- [x] Foundations specimen sheet + Accessibility (WCAG 2.2 AA) section — node `4:93` (locked)
- [x] Button — component set `6:43`, 18 variants (Style × State), props: Label, Leading icon, Icon (instance swap). Section `6:44` (named "Button", page 03.1 Components, locked)
- [x] Input — section "Input" on 03.1 Components (locked), 6 variants (State=Default/Hover/Focus/Filled/Error/Disabled; Hover uses new token `border/hover` → neutral/600; Focus caret sits right after value), props: Label, Value, Helper text, Error message, Leading icon, Icon (instance swap). Version saved before it: "Before Input component"
- [x] TimeSlotChip — section "TimeSlotChip" on 03.1 Components (locked), 6 variants (State=Available/Hover/Focus/Pressed/Selected/Taken), 96×52, props: Time, Stylist, Show stylist. Includes a 360px "Morning" example and A11y notes (radio group). Version saved before it.
- [x] Icons — 38 Lucide components, section `7:2` (page 03.2 Icons, locked)

## Pending fixes (from rules audit)
- [x] Rule 7: Components → `03.1 Components` (section renamed "Button"), Icons → `03.2 Icons`
- [x] Rule 9: Foundations, Button and Icons sections locked

## Next
- [ ] ServiceCard (multi-select, checkbox pattern), Stepper, Badge, Toast, Tabs, Slot placeholder

## Working notes
- Button examples row: intentionally skipped (demo only; Button props are verified). Usage examples will appear in real screens on 05 UI instead.
- Each new component goes in its own section on `03.1 Components` (rule 7).
- Figma MCP: Starter = 20 calls/month, used up on 2026-12-14. Now: Scripter plugin in Figma desktop app (code paste + run). Note: `figma.createAutoLayout` does not exist in Scripter; use createFrame + layoutMode.
