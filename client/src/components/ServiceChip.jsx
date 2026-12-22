import { Check } from 'lucide-react'

// O5 wireframe: services as chips, to choose in a hurry. The chip is the label of a native checkbox.
// Not in the Figma library yet; the looks are those of TimeSlotChip.
const LOOK = {
  no: 'border-border-strong bg-bg-surface hovered:border-brand-primary hovered:bg-brand-primary-subtle pressed:bg-brand-primary-muted',
  yes: 'border-brand-primary bg-brand-primary text-text-on-brand',
}

/** @param {string} [tag]  e.g. "Not shown online" */
export function ServiceChip({ name, tag, selected = false, onToggle, ...rest }) {
  return (
    <label className={`relative inline-flex min-h-[2.75rem] cursor-pointer items-center gap-2 rounded-full border px-4 py-2 outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[selected ? 'yes' : 'no']}`} {...rest}>
      <input type="checkbox" className="sr-only" checked={selected} onChange={onToggle} />
      {selected && <Check aria-hidden="true" className="size-icon-sm shrink-0" />}
      <span className="text-body-strong">{name}</span>
      {tag && <span className={`text-caption ${selected ? '' : 'text-text-secondary'}`}>{tag}</span>}
    </label>
  )
}
