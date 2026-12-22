import { CircleAlert, CircleCheck, CircleX, Info } from 'lucide-react'

// Figma: Banner. A message that stays on the page; for short-lived ones use a Toast.
const VARIANTS = {
  info: [Info, 'bg-status-info-subtle border-status-info', 'text-status-info'],
  success: [CircleCheck, 'bg-status-success-subtle border-status-success', 'text-status-success'],
  warning: [CircleAlert, 'bg-status-warning-subtle border-status-warning', 'text-status-warning'],
  error: [CircleX, 'bg-status-error-subtle border-status-error', 'text-status-error'],
}

/**
 * @param {'info'|'success'|'warning'|'error'} [variant]
 * @param {string} title  what happened
 * @param {React.ReactNode} [message]  what it means and what to do next
 * @param {React.Ref} [titleRef]  form errors: move the focus here with titleRef.current.focus()
 * @param {'status'|'alert'} [role]  alert interrupts the screen reader; pass "status" for news that can wait
 */
export function Banner({ variant = 'info', title, message, titleRef, role = variant === 'error' ? 'alert' : 'status', id }) {
  const [Icon, box, tone] = VARIANTS[variant]
  return (
    <div id={id} role={role} className={`flex items-start gap-3 rounded-md border px-4 py-3 ${box}`}>
      <Icon aria-hidden="true" className={`size-icon-md shrink-0 ${tone}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={`rounded-sm text-body-strong outline-border-focus focus:outline-width-strong focus:outline-offset-2 ${tone}`}>{title}</p>
        {message && <p className="text-caption text-text-primary">{message}</p>}
      </div>
    </div>
  )
}
