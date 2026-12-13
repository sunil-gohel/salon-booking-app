# 04 — Design System Rules (apply to EVERY Figma / UI task)

These 12 rules are non-negotiable for any work on the design system or screens — by me, by Claude chat, or by Claude Code.

## 1. Naming Convention (most important)
- **Variables:** `group/sub/name`, lowercase, slash-separated → `brand/primary`, `text/secondary`, `space/4`, `radius/md`. Code syntax: `var(--color-brand-primary)`.
- **Primitives:** `family/shade` → `plum/600`, `neutral/200`. Hidden from pickers.
- **Text styles:** `Category/Name` → `Heading/H1`, `Body/Default`, `Label/Button`, `Caption`, `Price`.
- **Components:** PascalCase noun → `Button`, `Input`, `TimeSlotChip`, `ServiceCard`. Icons: `Icon/<lucide-name>`.
- **Variants:** `Property=Value, Property=Value` → `Style=Primary, State=Hover`. Same property names everywhere: `Style`, `State`, `Size`.
- **Layers inside components:** role names → `Label`, `Leading icon`, `Helper text`, `Slot`. Never "Frame 123" / "Rectangle 4".
- **Screens:** `<ID> · <Name>` → `C5 · Date & time`, `O3 · Today`. IDs match `docs/02-ux-phase1.md`.
- **Pages:** numbered → `01 Screen Inventory` … `06 Prototype`.

## 2. Foundation First (Tokens & Variables)
- No hex codes, no raw numbers in components or screens. Every fill, stroke, text color, padding, gap and radius is bound to a variable or text style.
- Need a value that doesn't exist? Add a token first (primitive → semantic alias), then use it.
- UI uses **semantic** tokens only; primitives are never applied directly.

## 3. Auto-Layout & Responsiveness
- Every component and every screen section uses auto-layout. No absolute positioning except overlays (focus ring, badges, toasts).
- Spacing only from `space/*` (4px grid). Use Hug / Fill, not fixed widths, except where a size is a rule (button height 48, chip 44).
- Text that can wrap: fixed width + auto height. Design at **360** first, then 768 and 1440.

## 4. Component Architecture & Variants
- Properties map 1:1 to future React props (`Style` → `variant`, `State` → visual state, `Label` → `children`).
- Max ~30 variants per set; beyond that split into sub-components.
- Icons and swappable content via **Instance swap**, never one variant per icon. Toggles via **Boolean** properties.
- Every component has a description (purpose + usage) and an **A11y notes** block next to it.

## 5. Accessibility & Contrast (WCAG 2.2 AA)
- Text 4.5:1, large text and UI boundaries 3:1. Every new token pair is tested before use.
- Touch targets 44–48px (AA minimum is 24px; we choose more for one-handed use).
- Every interactive component has Default, Hover, Focus, Disabled. **Pressed** only where a tap triggers an action (buttons, chips, cards); text inputs go straight to Focus, so no Pressed. Add Loading / Error / Filled where relevant. Hover is required because 1440 desktop users have a pointer. Focus ring: 2px `border/focus`, 2px gap.
- Never color alone (taken slot = strike-through + "Booked"; error = icon + text). Visible labels on inputs. Follow WAI-ARIA APG pattern per component.

## 6. Step-by-Step Execution & Context (Workflow)
- One component / one screen per step. Plan (3–5 lines) → build → screenshot → review → next.
- After each step: update `docs/design-system-state.md`.

## 7. Canvas & Page Isolation (most important)
- Each page has one purpose. Work only on the page the task is about; never edit other pages as a side effect.
- Target page layout:
  - `03 Design System` → Foundations (tokens, type, spacing, radius, a11y)
  - `03.1 Components` → components, each in its own section with A11y notes
  - `03.2 Icons` → icon components
  - `04 Wireframes`, `05 UI`, `06 Prototype` → screens only, built from instances
- New work is placed in empty canvas space, never on top of existing frames.

## 8. Read Before Write (reuse existing tokens)
- Before creating anything: read existing variables, text styles, components and the state file. Reuse if it exists; extend only when missing.
- Never create duplicates (`brand/primary` and `primary-brand` side by side is a bug).

## 9. Anti-Destructive / Lock Protection
- Never delete, rename or restyle nodes created by Sunil without asking first.
- Never delete variables/styles that are in use. Deprecate first (`[deprecated]` in description), migrate, then remove.
- Finished, approved components and sections are **locked** in Figma. Changes go through a new step, not a silent edit.
- Before big changes: save a named version in Figma version history.

## 10. Component Detach & Instance
- Screens use **instances only**. Never detach a component instance.
- Need a change? Use properties/variants. Missing? Add it to the main component, then update instances.
- Overrides only for content (text, icon swap, image), never for colors or spacing.

## 11. Slot & Placeholder Pattern
- Flexible areas (card body, drawer content, list item trailing area, empty states) use a `Slot` placeholder component that is swapped via Instance swap.
- Placeholder content must look like placeholder (dashed border, "Slot" label) so it is never shipped by mistake.
- Images: grey placeholder with aspect ratio + label ("Salon photo 16:9"), not random stock photos.

## 12. Token Limit & Context Reset (long chats)
- Source of truth is the repo, not the chat: `docs/design-system-state.md` holds Figma file key, page IDs, component IDs, decisions and next step.
- When a chat gets long: write a checkpoint in the state file, start a new chat, and say:
  > "Salon Booking App design system continue karo. `docs/design-system-state.md` aur `docs/04-design-system-rules.md` padho, phir next step se shuru karo."
- Figma MCP (free plan) has a call limit → use it for bulk work only; small edits are done manually.
