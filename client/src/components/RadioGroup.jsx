// The behaviour behind OptionCard, DateChip and TimeSlotChip: native radios that look like cards or chips.
const STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/** Arrow keys move the focus (also onto a disabled option, so its reason is read), Space selects. */
export function RadioGroup({ label, className = 'flex flex-col gap-3', children, ...rest }) {
  // Browsers select while moving with the arrows; here every choice changes the page, so only Space does.
  const onKeyDown = (e) => {
    const step = STEP[e.key]
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    const radios = [...e.currentTarget.querySelectorAll('input[type=radio]')]
    radios[(radios.indexOf(e.target) + step + radios.length) % radios.length].focus()
  }
  return <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={className} {...rest}>{children}</div>
}

/**
 * Put it first inside the <label> that is the card.
 * @param {string} name  the same for all options of the group
 * @param {string} spoken  what a screen reader says; hide the visible text with aria-hidden
 * @param {boolean} [disabled]  aria-disabled: can still get the focus, but not be selected
 */
export function HiddenRadio({ name, spoken, selected, disabled = false, onSelect }) {
  return (
    <>
      <input
        type="radio"
        name={name}
        className="sr-only"
        checked={selected && !disabled}
        aria-disabled={disabled || undefined}
        onChange={() => { if (!disabled) onSelect() }}
      />
      <span className="sr-only">{spoken}</span>
    </>
  )
}
