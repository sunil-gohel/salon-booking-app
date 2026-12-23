import { useEffect, useRef } from 'react'

/**
 * Figma: the one Sheet pattern for all overlays. A bottom sheet over the page. A native <dialog>: the browser keeps
 * the focus inside, closes on Esc, gives the focus back, and hides the page behind from screen readers.
 * A tap on the dark part closes it too. Close it with ref.current.close(), then onClose runs.
 * @param {React.RefObject<HTMLDialogElement>} ref  @param {string} labelledBy  id of the heading inside
 * @param {(e: Event) => void} [onCancel]  before Esc or a tap outside closes it; preventDefault() keeps it open
 */
export function Sheet({ ref, labelledBy, onClose, onCancel, children }) {
  useEffect(() => { ref.current.showModal() }, [ref])
  // scroll-padding: what gets the focus must not end up behind a sticky Save (FormSheet).
  // The content fills the dialog, so only the dark part has the dialog itself as target.
  // The finger must also go down there: selecting text and letting go outside must not close it.
  const downOutside = useRef(false)
  const outside = (e) => e.target === e.currentTarget
  const onClick = (e) => {
    if (!outside(e) || !downOutside.current) return
    if (e.currentTarget.dispatchEvent(new Event('cancel', { cancelable: true }))) e.currentTarget.close()
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={onCancel}
      onClose={onClose}
      onPointerDown={(e) => { downOutside.current = outside(e) }}
      onClick={onClick}
      className="mx-auto mt-auto mb-0 w-full max-w-customer [scroll-padding-bottom:6rem] rounded-t-lg bg-bg-surface text-text-primary backdrop:bg-overlay-scrim"
    >
      <div className="flex flex-col gap-4 p-4">
        <div aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-border-default" />
        {children}
      </div>
    </dialog>
  )
}
