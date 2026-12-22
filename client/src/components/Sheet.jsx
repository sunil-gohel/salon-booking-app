import { useEffect } from 'react'

/**
 * Bottom sheet over the page. A native <dialog>: the browser keeps the focus inside, closes on Esc,
 * and hides the page behind from screen readers. Close it with ref.current.close(), then onClose runs.
 * @param {React.RefObject<HTMLDialogElement>} ref  @param {string} labelledBy  id of the heading inside
 */
export function Sheet({ ref, labelledBy, onClose, onCancel, children }) {
  useEffect(() => { ref.current.showModal() }, [ref])
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={onCancel}
      onClose={onClose}
      className="mx-auto mt-auto mb-0 w-full max-w-customer rounded-t-lg bg-bg-surface p-4 text-text-primary backdrop:bg-overlay-scrim"
    >
      {children}
    </dialog>
  )
}
