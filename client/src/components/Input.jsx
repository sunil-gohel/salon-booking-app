import { ChevronDown, CircleAlert } from 'lucide-react'
import { useId } from 'react'

// Figma: Input. Default, Filled, Hover and Focus come from the browser; `error` and `disabled` are props.
// The border is an outline drawn inside, so 1px → 2px (focus, error) moves nothing.
const FIELD = 'flex h-control items-center gap-2 rounded-md outline'
const LOOK = {
  normal: 'bg-bg-surface outline-width-default -outline-offset-1 outline-border-strong hovered:outline-border-hover',
  error: 'bg-bg-surface outline-width-strong -outline-offset-2 outline-status-error',
  disabled: 'bg-bg-subtle outline-width-default -outline-offset-1 outline-border-default',
}
// Focus: the border itself turns plum. With an error it stays red, and a ring appears outside it (2px, 2px gap).
// Rule for rings: radius of the control + 4. An outline does that by itself; this one is a box, so it is written out.
const FOCUS = 'field-focused:outline-width-strong field-focused:-outline-offset-2 field-focused:outline-border-focus'
const FOCUS_RING = 'relative field-focused:after:pointer-events-none field-focused:after:absolute field-focused:after:-inset-1 field-focused:after:rounded-[calc(0.625rem+4px)] field-focused:after:border-width-strong field-focused:after:border-border-focus'

/**
 * All other props (type, value, onChange, autoComplete, inputMode, ref …) go to the <input>.
 * @param {string} label  always visible; a placeholder is only an example
 * @param {boolean} [hideLabel]  only where a heading right above says the same, e.g. "Monday from"
 * The value is 16 px on a phone: below that, Safari on an iPhone zooms in when the field gets the focus.
 * @param {'input'|'select'} [as]  use Select.jsx for a select
 * @param {string} [prefix]  fixed text before the value, e.g. "+91"
 * @param {React.ReactNode} [trailing]  a control at the end of the field, e.g. "Show" for a password
 * @param {string} [error]  replaces the helper text; say how to fix it
 */
export function Input({ as: Field = 'input', label, hideLabel = false, helperText, error, icon: Icon, prefix, trailing, disabled = false, id, className = '', 'data-preview': preview, ...rest }) {
  const isSelect = Field === 'select'
  const autoId = useId()
  const fieldId = id ?? autoId
  const noteId = `${fieldId}-note`
  const note = error || helperText
  const muted = disabled ? 'text-text-disabled' : 'text-text-secondary'
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      <label htmlFor={fieldId} className={`${hideLabel ? 'sr-only' : 'text-body-strong'} ${disabled ? 'text-text-disabled' : 'text-text-primary'}`}>{label}</label>
      <div data-preview={preview} className={`${FIELD} ${isSelect ? 'px-3' : 'px-4'} ${LOOK[disabled ? 'disabled' : error ? 'error' : 'normal']} ${error && !disabled ? FOCUS_RING : FOCUS}`}>
        {Icon && <Icon aria-hidden="true" className={`size-icon-md shrink-0 ${muted}`} />}
        {prefix && <span aria-hidden="true" className={`text-body-large ${muted}`}>{prefix}</span>}
        <Field
          id={fieldId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={`h-full w-full min-w-0 scroll-mt-10 bg-transparent text-text-primary outline-none placeholder:text-text-secondary placeholder:opacity-100 disabled:text-text-disabled ${isSelect ? '-mr-8 cursor-pointer appearance-none pr-8 text-body-large desktop:text-body-default' : 'text-body-large'}`}
          {...rest}
        />
        {isSelect && <ChevronDown aria-hidden="true" className={`pointer-events-none size-icon-md shrink-0 ${disabled ? muted : 'text-text-primary'}`} />}
        {trailing}
      </div>
      {note && (
        <p id={noteId} className={`flex items-center gap-1 text-caption ${error ? 'text-status-error' : muted}`}>
          {error && <CircleAlert aria-hidden="true" className="size-icon-sm shrink-0" />}
          {note}
        </p>
      )}
    </div>
  )
}
