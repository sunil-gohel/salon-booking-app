import { HiddenRadio } from './RadioGroup.jsx'

// Figma: OptionCard (Selected × State). One of several choices: the card is the label of a native radio.
const LOOK = {
  no: 'cursor-pointer border border-border-strong bg-bg-surface hovered:border-border-hover hovered:bg-bg-subtle pressed:bg-bg-subtle',
  yes: 'cursor-pointer border-width-strong border-brand-primary bg-brand-primary-muted hovered:bg-bg-subtle pressed:bg-bg-subtle',
  disabled: 'cursor-not-allowed border border-border-default bg-bg-subtle text-text-disabled',
}
const RING = { no: 'border-border-strong', yes: 'border-brand-primary', disabled: 'border-border-default' }
const tone = (positive, selected) => (!positive ? 'text-text-secondary' : selected ? 'text-text-primary' : 'text-status-success')

/**
 * @param {string} name  the same for all cards of the group
 * @param {string} [description]  second line; for a disabled card: the reason
 * @param {boolean} [positive]  good news in the second line: green, on the selected card text/primary (green has too little contrast there)
 * @param {boolean} [disabled]  can still get the focus, so the reason is read, but not be selected
 * @param {() => void} onSelect
 */
export function OptionCard({ name, title, description, positive = false, selected = false, disabled = false, onSelect, ...rest }) {
  const state = disabled ? 'disabled' : selected ? 'yes' : 'no'
  return (
    <label className={`relative flex items-center gap-3 rounded-md px-4 py-3 outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[state]}`} {...rest}>
      {/* " · " is read as "middle dot" or not at all */}
      <HiddenRadio name={name} spoken={[title, description?.replaceAll(' · ', ', ')].filter(Boolean).join(', ')} selected={selected} disabled={disabled} onSelect={onSelect} />
      <span aria-hidden="true" className={`flex size-icon-lg shrink-0 items-center justify-center rounded-full border-width-strong bg-bg-surface ${RING[state]}`}>
        {state === 'yes' && <span className="size-3 rounded-full bg-brand-primary" />}
      </span>
      <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body-strong">{title}</span>
        {description && <span data-description className={`text-caption ${disabled ? '' : tone(positive, selected)}`}>{description}</span>}
      </span>
    </label>
  )
}
