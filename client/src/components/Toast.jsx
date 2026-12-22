import { Bell, Check, CircleAlert, X } from 'lucide-react'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from './IconButton.jsx'

// Figma: Toast. The look (Toast) and the behaviour (ToastProvider + useToast) in one place.
const ICONS = { default: Bell, success: Check, error: CircleAlert }

/** @param {string} [actionHref]  the action is a link, e.g. tel: */
export function Toast({ variant = 'default', message, actionLabel, actionHref, onAction, onDismiss, ...rest }) {
  const Icon = ICONS[variant]
  const Action = actionHref ? 'a' : 'button'
  return (
    <div className="flex w-full items-center gap-3 rounded-md bg-text-primary px-4 py-3 text-text-on-brand shadow-toast" {...rest}>
      <Icon aria-hidden="true" className="size-icon-md shrink-0" />
      <p className="min-w-0 flex-1 text-body-strong">{message}</p>
      {actionLabel && (
        // 20px text, 44px touch target: the padding is taken back by the negative margin
        <Action {...(actionHref ? { href: actionHref } : { type: 'button' })} onClick={onAction} className="-my-3 -mr-2 shrink-0 cursor-pointer rounded-sm px-2 py-3 text-label-button outline-current focus-visible:outline-width-strong focus-visible:-outline-offset-2">{actionLabel}</Action>
      )}
      {onDismiss && <IconButton icon={X} label="Dismiss" tone="onDark" onClick={onDismiss} />}
    </div>
  )
}

const HIDE_AFTER_MS = 6000
const ToastContext = createContext(null)

/** const toast = useToast(); toast.show({ variant, message, actionLabel, actionHref, onAction, atEnd, stays }) — atEnd: bottom right on wide
 *  owner pages; stays: until dismissed, for something the person still has to do */
export const useToast = () => use(ToastContext)

// One toast at a time, a new one replaces the old. Never takes the focus.
export function ToastProvider({ children }) {
  const [current, setCurrent] = useState(null)
  const nextId = useRef(0)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)

  const close = useCallback(() => { setCurrent(null); setHovered(false); setFocused(false) }, [])
  const show = useCallback((toast) => { setHovered(false); setFocused(false); setCurrent({ ...toast, id: ++nextId.current }) }, [])
  const value = useMemo(() => ({ show, close }), [show, close])

  // Errors, and what still has to be done, stay until dismissed; the others wait while someone reads or uses them.
  const untilDismissed = current?.stays || current?.variant === 'error'
  const stays = !current || untilDismissed || hovered || focused
  useEffect(() => {
    if (stays) return
    const timer = setTimeout(close, HIDE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [stays, current?.id, close])

  return (
    <ToastContext value={value}>
      {children}
      {/* Always in the page: screen readers only announce changes inside a region they already know. */}
      <div role="status" aria-live="polite" className={`pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center ${current?.atEnd ? 'tablet:justify-end' : ''}`}>
        {current && (
          <div className="pointer-events-auto w-full max-w-[328px]">
            <Toast
              key={current.id} // a repeated message is a new one: announced again
              variant={current.variant}
              message={current.message}
              actionLabel={current.actionLabel}
              actionHref={current.actionHref}
              onAction={() => { current.onAction?.(); close() }}
              onDismiss={untilDismissed ? close : undefined}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            />
          </div>
        )}
      </div>
    </ToastContext>
  )
}
