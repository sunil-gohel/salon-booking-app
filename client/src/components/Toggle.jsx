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
 * @param {() => void} onToggle
 */
export function Toggle({ label, description, checked = false, disabled = false, onToggle, ...rest }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={onToggle}
      className={`group flex min-h-control w-full items-center justify-between gap-3 text-left outline-none ${disabled ? 'cursor-not-allowed text-text-disabled' : 'cursor-pointer'}`}
      {...rest}
    >
      <Words label={label} description={description} muted={disabled} />
      <Track checked={checked} disabled={disabled} />
    </button>
  )
}

/**
 * The same row with two targets (O7, the days of O8): the words open something, only the switch switches.
 * @param {string} switchLabel  the name of the switch, e.g. "Haircut, shown online"
 * @param {string} openLabel  the name of the words, e.g. "Edit Haircut, 45 minutes"; must contain the label
 * @param {boolean} [expanded]  if it opens fields right below
 */
export function ToggleRow({ label, description, checked, switchLabel, openLabel, expanded, onOpen, onToggle }) {
  return (
    <div className="flex min-h-control items-center gap-3">
      <button
        type="button" aria-label={openLabel} aria-expanded={expanded} onClick={onOpen}
        className="flex min-h-touch min-w-0 flex-1 cursor-pointer items-center rounded-sm text-left outline-border-focus hovered:text-text-brand focused:outline-width-strong focused:outline-offset-2"
      >
        <Words label={label} description={description} />
      </button>
      <button type="button" role="switch" aria-checked={checked} aria-label={switchLabel} onClick={onToggle} className="group flex min-h-touch min-w-touch cursor-pointer items-center justify-center outline-none">
        <Track checked={checked} />
      </button>
    </div>
  )
}

const Words = ({ label, description, muted = false }) => (
  <span className="flex min-w-0 flex-col gap-1">
    <span className="text-body-strong break-words">{label}</span>
    {description && <span className={`text-caption ${muted ? '' : 'text-text-secondary'}`}>{description}</span>}
  </span>
)
const Track = ({ checked, disabled = false }) => (
  <span aria-hidden="true" className={`flex h-6 w-touch shrink-0 items-center rounded-full p-[0.125rem] outline-border-focus group-focused:outline-width-strong group-focused:outline-offset-2 ${disabled ? `${TRACK.disabled} ${checked ? 'justify-end' : ''}` : TRACK[checked ? 'on' : 'off']}`}>
    <span className={`size-5 rounded-full ${disabled ? 'bg-border-strong' : 'bg-bg-surface'}`} />
  </span>
)
