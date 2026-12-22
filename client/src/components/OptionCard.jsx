// Figma: OptionCard (Selected × State). One of several choices: the card is the label of a native radio.
const LOOK = {
  no: 'cursor-pointer border border-border-strong bg-bg-surface hovered:border-border-hover hovered:bg-bg-subtle pressed:bg-bg-subtle',
  yes: 'cursor-pointer border-width-strong border-brand-primary bg-brand-primary-muted hovered:bg-bg-subtle pressed:bg-bg-subtle',
  disabled: 'cursor-not-allowed border border-border-default bg-bg-subtle text-text-disabled',
}
const RING = { no: 'border-border-strong', yes: 'border-brand-primary', disabled: 'border-border-default' }

/**
 * @param {string} name  the same for all cards of the group
 * @param {string} [description]  second line; for a disabled card: the reason
 * @param {boolean} [disabled]  can still get the focus, so the reason is read, but not be selected
 * @param {() => void} onSelect
 */
export function OptionCard({ name, title, description, selected = false, disabled = false, onSelect, ...rest }) {
  const state = disabled ? 'disabled' : selected ? 'yes' : 'no'
  return (
    <label className={`relative flex items-center gap-3 rounded-md px-4 py-3 outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[state]}`} {...rest}>
      <input
        type="radio"
        name={name}
        className="sr-only"
        checked={state === 'yes'}
        aria-disabled={disabled || undefined}
        onChange={() => { if (!disabled) onSelect() }}
      />
      {/* " · " is read as "middle dot" or not at all */}
      <span className="sr-only">{[title, description?.replaceAll(' · ', ', ')].filter(Boolean).join(', ')}</span>
      <span aria-hidden="true" className={`flex size-icon-lg shrink-0 items-center justify-center rounded-full border-width-strong bg-bg-surface ${RING[state]}`}>
        {state === 'yes' && <span className="size-3 rounded-full bg-brand-primary" />}
      </span>
      <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body-strong">{title}</span>
        {description && <span data-description className={`text-caption ${disabled ? '' : 'text-text-secondary'}`}>{description}</span>}
      </span>
    </label>
  )
}

const STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/** The radio group around the cards; other content (a heading) may stand between them. */
export function OptionGroup({ label, children }) {
  // Browsers do this for native radios too, but not the same way for a card that refuses the choice.
  const onKeyDown = (e) => {
    const step = STEP[e.key]
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    const radios = [...e.currentTarget.querySelectorAll('input[type=radio]')]
    const next = radios[(radios.indexOf(e.target) + step + radios.length) % radios.length]
    next.focus()
    if (next.getAttribute('aria-disabled') !== 'true') next.click()
  }
  return <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className="flex flex-col gap-3">{children}</div>
}
