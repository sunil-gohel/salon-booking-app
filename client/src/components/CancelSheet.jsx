// O4 · the question before a cancel. On top of the drawer: it cannot be undone, so never with one tap.
import { useEffect, useId, useRef } from 'react'
import { formatPaise } from '../lib/format.js'
import { dayAndClock } from '../lib/today.js'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { Sheet } from './Sheet.jsx'

const DOUBLE_TAP_MS = 500

/**
 * @param {string} reason  kept outside, so it is still there after a failed try
 * @param {() => void} onConfirm  after this sheet has closed
 */
export function CancelSheet({ booking, today, reason, onReason, onConfirm, onClose }) {
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const openedAt = useRef(0)
  useEffect(() => {
    openedAt.current = Date.now()
    heading.current.focus() // not the field: that would open the keyboard over the question
  }, [])
  const { customer: { name, phone, email }, payment: { paidPaise } } = booking
  function confirm() {
    // This button can lie where "Cancel booking" was: the second half of a double tap is not a yes.
    if (Date.now() - openedAt.current < DOUBLE_TAP_MS) return
    dialog.current.close()
    onConfirm()
  }
  return (
    <Sheet ref={dialog} labelledBy={id} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <h2 ref={heading} tabIndex={-1} id={id} className="text-heading-h2 outline-none">Cancel this booking?</h2>
        <p>{`${name} · ${booking.date === today ? 'Today, ' : ''}${dayAndClock(booking.date, booking.time, today)}${booking.staffName ? ` with ${booking.staffName}` : ''}`}</p>
        <div className="flex flex-col gap-1">
          <p className="text-body-strong">{paidPaise > 0 ? `Customer gets a full refund of ${formatPaise(paidPaise)}.` : 'Nothing was paid, so there is nothing to refund.'}</p>
          {(email || phone) && <p className="text-caption text-text-secondary">{email ? `${name} gets an email about it.` : `We have no email address, so please call ${name}.`}</p>}
        </div>
        <Input label="Reason (optional)" helperText="Only for you, the customer doesn't see it" maxLength={200} autoComplete="off" value={reason} onChange={(e) => onReason(e.target.value)} />
        <div className="flex flex-col gap-2">
          <Button onClick={confirm}>Yes, cancel it</Button>
          <Button variant="ghost" onClick={() => dialog.current.close()}>Keep booking</Button>
        </div>
      </div>
    </Sheet>
  )
}
