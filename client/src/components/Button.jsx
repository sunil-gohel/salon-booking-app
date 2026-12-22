import { Link } from 'react-router'

// Figma: Button (Style × State). Hover, Focus and Pressed are CSS states, not props.
const VARIANTS = {
  primary: 'bg-brand-primary text-text-on-brand',
  secondary: 'bg-bg-surface text-text-brand border-[1.5px] border-brand-primary',
  ghost: 'text-text-brand',
}
const INTERACTIVE = {
  primary: 'hovered:bg-brand-primary-hover pressed:bg-brand-primary-pressed',
  secondary: 'hovered:bg-brand-primary-subtle pressed:bg-brand-primary-muted',
  ghost: 'hovered:bg-brand-primary-subtle pressed:bg-brand-primary-muted',
}
const SHAPE = 'relative inline-flex h-control min-w-button-min-width items-center justify-center gap-2 rounded-md px-6 text-label-button outline-border-focus focused:outline-width-strong focused:outline-offset-2'
// Figma: 18px, three quarters of a ring, 2.5px thick (thicker than Lucide's loader).
const Spinner = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="animate-spin motion-reduce:animate-none">
    <circle cx="9" cy="9" r="7.75" fill="none" stroke="currentColor" strokeWidth="2.5" pathLength="100" strokeDasharray="75 25" />
  </svg>
)
const DISABLED = 'bg-bg-subtle text-text-disabled cursor-not-allowed'

/**
 * @param {'primary'|'secondary'|'ghost'} [variant]  one primary per screen
 * @param {import('lucide-react').LucideIcon} [icon]  leading icon
 * @param {boolean} [loading]  blocks a second tap; a spinner lies over the label, so the width does not change
 * @param {string} [loadingLabel]  for screen readers, e.g. "Booking…"
 * @param {boolean} [disabled]  stays focusable (aria-disabled); say why in a text linked with aria-describedby
 */
export function Button({ variant = 'primary', icon: Icon, loading = false, loadingLabel, disabled = false, type = 'button', className = '', onClick, children, ...rest }) {
  const blocked = disabled || loading
  const look = disabled ? DISABLED : `${VARIANTS[variant]} ${loading ? 'cursor-progress' : `cursor-pointer ${INTERACTIVE[variant]}`}`
  return (
    <button
      type={type}
      aria-disabled={blocked || undefined}
      aria-busy={loading || undefined}
      // aria-disabled does not stop clicks by itself; preventDefault also stops a form submit
      onClick={(e) => (blocked ? e.preventDefault() : onClick?.(e))}
      className={`${SHAPE} ${look} ${className}`}
      {...rest}
    >
      <span aria-hidden={loading || undefined} className={`inline-flex items-center gap-2 ${loading ? 'invisible' : ''}`}>
        {Icon && <Icon aria-hidden="true" className="size-icon-md" />}
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
          <span className="sr-only">{loadingLabel ?? children}</span>
        </span>
      )}
    </button>
  )
}

/** Same look for going somewhere: `to` = a page of this app, `href` = tel:, another site … */
export function ButtonLink({ variant = 'primary', icon: Icon, to, className = '', children, ...rest }) {
  const Tag = to ? Link : 'a'
  return (
    <Tag {...(to && { to })} className={`${SHAPE} ${VARIANTS[variant]} ${INTERACTIVE[variant]} ${className}`} {...rest}>
      {Icon && <Icon aria-hidden="true" className="size-icon-md" />}
      {children}
    </Tag>
  )
}
