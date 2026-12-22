import { Check } from 'lucide-react'

// Figma: FilterChip. One of several choices that can be on together. Hover, Focus and Pressed are not drawn yet:
// an unselected chip turns grey, not plum, so that it never looks selected under the mouse.
const LOOK = {
  no: 'border-border-default bg-bg-surface text-text-primary hovered:border-border-hover hovered:bg-bg-subtle pressed:bg-bg-subtle',
  yes: 'border-brand-primary bg-brand-primary-subtle text-text-brand hovered:bg-brand-primary-muted pressed:bg-brand-primary-muted',
}

/**
 * A button with the checkbox role: the browser gives it Tab and Space.
 * @param {string} [tag]  e.g. "Not shown online"; part of the name: "Hair spa, Not shown online"
 * @param {() => void} onToggle
 */
export function FilterChip({ label, tag, selected = false, onToggle, ...rest }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={selected} aria-label={tag && `${label}, ${tag}`} onClick={onToggle}
      className={`relative inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-3 text-left text-body-default outline-border-focus focused:outline-width-strong focused:outline-offset-2 ${LOOK[selected ? 'yes' : 'no']}`}
      {...rest}
    >
      {selected && <Check aria-hidden="true" className="size-icon-sm shrink-0 text-brand-primary" />}
      <span>{label}</span>
      {tag && <span className="text-caption text-text-secondary">{tag}</span>}
    </button>
  )
}
