// Figma: IconButton. Round, icon only, always 44 × 44.
const TONES = {
  default: 'text-text-primary outline-border-focus focused:outline-offset-2 hovered:bg-bg-subtle pressed:bg-border-default disabled:text-text-disabled',
  // On the dark Toast: same hover and pressed circles, the icon turns dark on them. Ring inside, to stay on the dark part.
  onDark: 'text-text-on-brand outline-current focused:-outline-offset-2 hovered:bg-bg-subtle hovered:text-text-primary pressed:bg-border-default pressed:text-text-primary',
}

/**
 * @param {import('lucide-react').LucideIcon} icon
 * @param {string} label  required: the icon says nothing to a screen reader
 * @param {'default'|'onDark'} [tone]
 */
export function IconButton({ icon: Icon, label, tone = 'default', className = '', ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`inline-flex size-touch shrink-0 cursor-pointer items-center justify-center rounded-full focused:outline-width-strong disabled:pointer-events-none ${TONES[tone]} ${className}`}
      {...rest}
    >
      <Icon aria-hidden="true" className="size-icon-lg" />
    </button>
  )
}
