// Figma: Toggle (Checked × State). A switch that works right away. On and off differ by the place
// of the knob, not only by colour. APG Switch: a button with role="switch", Space and Enter toggle.
const TRACK = {
  on: 'justify-end bg-brand-primary group-hovered:bg-brand-primary-hover',
  off: 'justify-start bg-border-strong group-hovered:bg-border-hover',
  disabled: 'bg-bg-subtle',
}

/**
 * @param {string} label  the name; does not change with the state
 * @param {string} [description]
 * @param {boolean} [trackOnly]  the row around it already shows the label (O7): 44 × 44, the label is only spoken
 * @param {() => void} onToggle
 */
export function Toggle({ label, description, checked = false, disabled = false, trackOnly = false, onToggle, ...rest }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={trackOnly ? label : undefined} disabled={disabled} onClick={onToggle}
      className={`group flex min-h-touch items-center gap-3 text-left outline-none ${trackOnly ? 'min-w-touch justify-center' : 'min-h-control w-full justify-between'} ${disabled ? 'cursor-not-allowed text-text-disabled' : 'cursor-pointer'}`}
      {...rest}
    >
      {!trackOnly && (
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-body-strong">{label}</span>
          {description && <span className={`text-caption ${disabled ? '' : 'text-text-secondary'}`}>{description}</span>}
        </span>
      )}
      <span aria-hidden="true" className={`flex h-6 w-touch shrink-0 items-center rounded-full p-[0.125rem] outline-border-focus group-focused:outline-width-strong group-focused:outline-offset-2 ${disabled ? `${TRACK.disabled} ${checked ? 'justify-end' : ''}` : TRACK[checked ? 'on' : 'off']}`}>
        <span className={`size-5 rounded-full ${disabled ? 'bg-border-strong' : 'bg-bg-surface'}`} />
      </span>
    </button>
  )
}
