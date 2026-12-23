// O4 · Booking drawer: read the booking, move its status on, move or cancel it, try a refund again.
// Notes: docs/figma-notes-o4.md
import { Phone, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatClock, formatDate, formatPaise, formatPhone, ordinal, speakPaise } from '../lib/format.js'
import { paymentLine } from '../lib/today.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { OwnerCancelSheet } from './CancelSheet.jsx'
import { IconButton } from './IconButton.jsx'
import { MoveSheet } from './MoveSheet.jsx'
import { Sheet } from './Sheet.jsx'
import { StatusPill, statusWord } from './StatusPill.jsx'

// What comes next first, what ends the visit last. The first one is the primary button.
const ACTIONS = { waiting: 'Check in', in_chair: 'Start', completed: 'Complete', move: 'Move to…', no_show: 'No-show', cancel: 'Cancel booking' }
const CANCELLED_BY = { salon: 'Cancelled by you', customer: 'Cancelled by the customer' }
const REFUND_WORDS = { pending: (amount) => `Refund of ${amount} is on its way`, processed: (amount) => `${amount} refunded` }
const DOUBLE_TAP_MS = 500

function visits({ visitCount, status }) {
  if (visitCount === null) return null // walk-in without a phone
  const n = visitCount + (status === 'completed' ? 0 : 1) // the API counts finished visits
  return n === 1 ? 'First visit' : `${ordinal(n)} visit`
}

function Refund({ refund, busy, onRetry, titleRef }) {
  const amount = formatPaise(refund.amountPaise)
  if (refund.status === 'processed') return <Banner variant="success" title={REFUND_WORDS.processed(amount)} titleRef={titleRef} />
  if (refund.status === 'pending') return <Banner title={REFUND_WORDS.pending(amount)} message="The bank usually needs a few days." titleRef={titleRef} />
  return (
    <>
      <Banner variant="warning" title={`Refund of ${amount} did not go through`} message={`${refund.tries ? `Tried ${refund.tries === 1 ? 'once' : `${refund.tries} times`}. ` : ''}The customer is still waiting for this money.`} titleRef={titleRef} />
      <Button loading={busy} loadingLabel="Trying the refund…" onClick={onRetry}>Try refund again</Button>
    </>
  )
}

/**
 * @param {string} id
 * @param {string} [version]  changes when Today shows a change of this booking: read it again
 * @param {string} today  the salon's date
 * @param {() => void} onChanged  @param {(booking: object) => void} onMoved  runs before onClose
 * @param {() => void} onClose  @param {() => void} onLoggedOut
 */
export function BookingDrawer({ id, version, today, onChanged, onMoved, onClose, onLoggedOut }) {
  const headingId = useId()
  const dialog = useRef(null)
  const sending = useRef(false)
  const statusLine = useRef(null)
  const refundTitle = useRef(null)
  const [booking, setBooking] = useState(null)
  const [failure, setFailure] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(null)
  const [said, setSaid] = useState('')
  const [sheet, setSheet] = useState(null) // 'move' or 'cancel', on top of this one
  const [reason, setReason] = useState('')
  const openers = useRef({})

  useEffect(() => {
    const stop = new AbortController()
    api.get(`/owner/bookings/${id}`, { signal: stop.signal }).then(
      (r) => setBooking(r.booking),
      (err) => {
        if (stop.signal.aborted) return
        if (err.code === 'UNAUTHENTICATED') onLoggedOut()
        else setFailure({ title: 'Could not load this booking', message: err.message, retry: true })
      },
    )
    return () => stop.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, version, attempt])

  // One request at a time. The next button lies where the last one was, so a double tap must not press it too.
  async function run(name, request) {
    if (sending.current) return
    sending.current = true
    setBusy(name)
    setFailure(null)
    try {
      await request()
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      setFailure({ title: 'That did not work', message: err.message })
      if (err.code === 'INVALID_STATUS') setAttempt((n) => n + 1) // changed on another phone: show how it is now
    } finally {
      setBusy(null)
      setTimeout(() => { sending.current = false }, DOUBLE_TAP_MS)
    }
    onChanged()
  }

  // Safari does not focus a tapped button, so its own way back from a dialog is not enough.
  function closeSheet() {
    setSheet(null)
    openers.current[sheet]?.focus()
  }
  const cancel = () => run('cancel', async () => {
    const r = await api.post(`/owner/bookings/${id}/cancel`, reason.trim() ? { reason: reason.trim() } : {})
    setBooking(r.booking)
    setSaid(`${r.booking.customer.name}: ${statusWord(r.booking.status)}`)
    statusLine.current.focus()
  })
  const changeStatus = (status) => run(status, async () => {
    const r = await api.patch(`/owner/bookings/${id}/status`, { status })
    setBooking(r.booking)
    setSaid(`${r.booking.customer.name}: ${statusWord(r.booking.status)}`)
    statusLine.current.focus() // the pressed button is gone now
  })
  const retryRefund = () => run('refund', async () => {
    const { refund } = await api.post(`/owner/bookings/${id}/retry-refund`)
    setBooking((b) => ({ ...b, refund: { ...b.refund, ...refund } }))
    if (REFUND_WORDS[refund.status]) setSaid(REFUND_WORDS[refund.status](formatPaise(refund.amountPaise)))
    else setFailure({ title: 'The refund was refused again', message: 'Please try again later.' })
    refundTitle.current.focus()
  })

  const b = booking
  const actions = Object.keys(ACTIONS).filter((a) => b?.allowedActions.includes(a))
  return (
    <>
      <Sheet ref={dialog} labelledBy={headingId} onClose={onClose}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id={headingId} className="min-w-0 text-heading-h2 break-words">{b ? b.customer.name : 'Booking'}</h2>
            <IconButton icon={X} label="Close" onClick={() => dialog.current.close()} />
          </div>
          {/* In here, not on the page: the page behind an open dialog is silent. */}
          <p role="status" className="sr-only">{said || (!b && !failure ? 'Loading…' : '')}</p>
          {failure && <Banner variant="error" title={failure.title} message={failure.message} />}
          {failure?.retry && <Button variant="secondary" className="self-start" onClick={() => { setFailure(null); setAttempt((n) => n + 1) }}>Retry</Button>}
          {b && (
            <>
              {(b.customer.phone || visits(b)) && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-text-secondary">{[b.customer.phone && formatPhone(b.customer.phone), visits(b)].filter(Boolean).join(' · ')}</p>
                  {b.customer.phone && <ButtonLink variant="secondary" icon={Phone} href={`tel:${b.customer.phone}`} aria-label={`Call ${b.customer.name}`}>Call</ButtonLink>}
                </div>
              )}
              <div className="flex flex-col gap-2 rounded-md border border-border-strong p-4">
                <p className="text-body-strong">{[b.date === today ? 'Today' : formatDate(b.date), `${formatClock(b.time)} – ${formatClock(b.end)}`, b.staffName].filter(Boolean).join(' · ')}</p>
                <ul className="flex flex-col gap-2 text-caption text-text-secondary">
                  {b.items.map((i, n) => <li key={n} className="flex justify-between gap-2"><span className="min-w-0 break-words">{i.name}</span><span aria-hidden="true">{formatPaise(i.pricePaise)}</span><span className="sr-only">{speakPaise(i.pricePaise)}</span></li>)}
                </ul>
                {b.status !== 'expired' && b.status !== 'cancelled' && <p className="text-caption">{paymentLine(b)}</p>}
              </div>
              <div ref={statusLine} tabIndex={-1} className="self-start rounded-full outline-border-focus focus:outline-width-strong focus:outline-offset-2">
                {b.status === 'expired' ? <p className="text-caption text-text-secondary">Paid after the hold ended, so there is no visit</p> : <StatusPill status={b.status} />}
              </div>
              {b.status === 'cancelled' && b.cancelledBy && <p className="text-caption break-words text-text-secondary">{[CANCELLED_BY[b.cancelledBy], b.cancelReason].filter(Boolean).join(' · ')}</p>}
              {b.refund && <Refund refund={b.refund} busy={busy === 'refund'} onRetry={retryRefund} titleRef={refundTitle} />}
              {actions.length > 0 && (
                <div className="flex flex-col gap-2">
                  {actions.map((a, n) => (
                    <Button
                      key={a} ref={(el) => { openers.current[a] = el }} variant={a === 'cancel' ? 'ghost' : n ? 'secondary' : 'primary'}
                      loading={busy === a} loadingLabel={a === 'cancel' ? 'Cancelling…' : 'Saving…'}
                      onClick={() => (a === 'move' || a === 'cancel' ? !busy && setSheet(a) : changeStatus(a))}
                    >
                      {ACTIONS[a]}
                    </Button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </Sheet>
      {sheet === 'move' && (
        <MoveSheet
          booking={b} today={today} onClose={closeSheet} onLoggedOut={onLoggedOut} onFailed={onChanged}
          onMoved={(moved) => { onMoved(moved); dialog.current?.close() }}
          onRefused={(err) => { setFailure({ title: 'That did not work', message: err.message }); setAttempt((n) => n + 1); onChanged() }}
        />
      )}
      {sheet === 'cancel' && <OwnerCancelSheet booking={b} reason={reason} onReason={setReason} onConfirm={cancel} onClose={closeSheet} />}
    </>
  )
}
