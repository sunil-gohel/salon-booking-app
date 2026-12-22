// "Cancel this booking?" · one pattern for C10 (customer) and O4 (owner). It cannot be undone, so never with one tap.
import { useEffect, useId, useRef } from 'react'
import { formatClock, formatDate, formatPaise } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { Sheet } from './Sheet.jsx'
import { TellCustomer } from './TellCustomer.jsx'

const DOUBLE_TAP_MS = 500

/**
 * Figma: 05 UI · Overlays · C10 Cancel confirm. The question, the visit, what happens to the money, then the buttons.
 * @param {string} visit  "Mon 14 Dec · 10:30 am with Shreya"
 * @param {{title: string, message?: string}} money
 * @param {string} keep  label of the safe way out
 * @param {() => void} onConfirm  after this sheet has closed
 * @param {React.ReactNode} [children]  between the money and the buttons
 */
export function CancelSheet({ visit, money, keep, onConfirm, onClose, children }) {
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const openedAt = useRef(0)
  useEffect(() => {
    openedAt.current = Date.now()
    heading.current.focus() // not a field: that would open the keyboard over the question
  }, [])
  function confirm() {
    // This button can lie where "Cancel booking" was: the second half of a double tap is not a yes.
    if (Date.now() - openedAt.current < DOUBLE_TAP_MS) return
    dialog.current.close()
    onConfirm()
  }
  return (
    <Sheet ref={dialog} labelledBy={id} onClose={onClose}>
      <div className="flex flex-col gap-1">
        <h2 ref={heading} tabIndex={-1} id={id} aria-describedby={`${id}-money`} className="text-heading-h2 outline-none">Cancel this booking?</h2>
        <p className="break-words text-text-secondary">{visit}</p>
      </div>
      <Banner id={`${id}-money`} {...money} />
      {children}
      <Button onClick={confirm}>Yes, cancel booking</Button>
      <Button variant="ghost" onClick={() => dialog.current.close()}>{keep}</Button>
    </Sheet>
  )
}

/** O4 · Cancel booking (owner sheet): the same sheet on top of the drawer. `reason` is kept outside, so it is still there after a failed try. */
export function OwnerCancelSheet({ booking, reason, onReason, onConfirm, onClose }) {
  const { customer, payment: { paidPaise }, date, time, staffName } = booking
  const [firstName] = customer.name.split(' ')
  return (
    <CancelSheet
      visit={`${customer.name} · ${formatDate(date)} · ${formatClock(time)}${staffName ? ` with ${staffName}` : ''}`}
      money={paidPaise > 0
        ? { title: `Customer gets a full refund of ${formatPaise(paidPaise)}`, message: 'Refunds reach their bank or UPI in 5–7 working days.' }
        : { title: 'Nothing was paid, so there is nothing to refund' }}
      keep="Keep booking" onConfirm={onConfirm} onClose={onClose}
    >
      <Input label="Reason (optional)" placeholder="e.g. Stylist unwell" helperText={customer.email ? 'Shown to the customer in the cancellation email' : "Only for you, the customer doesn't see it"} maxLength={200} autoComplete="off" value={reason} onChange={(e) => onReason(e.target.value)} />
      <TellCustomer customer={customer} email={`We email ${firstName} that the salon cancelled.`} call={`Call ${firstName}`} />
    </CancelSheet>
  )
}
