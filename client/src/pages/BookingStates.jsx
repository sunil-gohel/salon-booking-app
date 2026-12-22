// C9 · You're booked! and C10 · Your booking. Notes: docs/figma-notes-c8-c10.md
import { useId, useRef, useState } from 'react'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { Sheet } from '../components/Sheet.jsx'
import { downloadCalendar } from '../lib/calendar.js'
import { clockIn, formatDay, formatPaise, formatTime } from '../lib/format.js'
import { useAction } from '../lib/manage.js'
import { Actions, bookAgain, CallSalon, Directions, Frame, refundWords, shortVisit, Visit } from './ManageFrame.jsx'

/** "₹200 paid · ₹1,419 to pay at the salon" */
function paidWords({ paidPaise, dueAtSalonPaise }, toPay = 'to pay at the salon') {
  if (!paidPaise) return `${formatPaise(dueAtSalonPaise)} to pay at the salon`
  return [`${formatPaise(paidPaise)} paid`, dueAtSalonPaise > 0 && `${formatPaise(dueAtSalonPaise)} ${toPay}`].filter(Boolean).join(' · ')
}
const moneyName = ({ mode, paidPaise }) => `${formatPaise(paidPaise)} ${mode === 'advance' ? 'advance' : 'payment'}`

/** @param {string} [email]  only known right after booking: the server never sends it to this page */
export function Confirmed({ data, email, manage }) {
  return (
    <Frame key="confirmed" salon={data.salon} title="You're booked!" news={{ variant: 'success', title: 'Booking confirmed', message: `${shortVisit(data)} at ${data.salon.name}.` }}>
      <Visit data={data} />
      <p>{paidWords(data.booking.payment)}</p>
      <Actions>
        <Button onClick={() => downloadCalendar(data)}>Add to calendar</Button>
        <Directions salon={data.salon} />
        <ButtonLink variant="ghost" {...manage}>Manage booking</ButtonLink>
      </Actions>
      <p className="text-caption break-words text-text-secondary">{email && `We emailed your booking link to ${email}. `}Bookmark this page to change or cancel later.</p>
    </Frame>
  )
}

/** "8:30 am today" or "8:30 am on Sun 13 Dec", on the salon's calendar and the server's clock */
function cutoffWords({ cancelCutoff, now, salon: { timezone } }) {
  const today = clockIn(cancelCutoff, timezone).date === clockIn(now, timezone).date
  return { time: formatTime(cancelCutoff, timezone), day: today ? 'today' : `on ${formatDay(cancelCutoff, timezone)}`, today }
}

/** @param {() => void} [onBack]  to C9, if the customer came from there */
export function Manage({ data, act, onBack }) {
  const { booking, salon, can, confirmedByCustomer } = data
  const { busy, failure, run } = useAction()
  const [asking, setAsking] = useState(false)
  const { payment } = booking
  const cutoff = cutoffWords(data)
  const late = booking.status === 'booked' && !can.cancel
  const hours = salon.cancellationHours
  const refund = payment.paidPaise > 0 ? ` Your ${moneyName(payment)} is refunded.` : ''
  const coming = confirmedByCustomer && !late
  return (
    // A new key when the tap has worked: the button is gone, and the focus moves to the news.
    <Frame
      key={coming ? 'coming' : late ? 'late' : 'manage'}
      salon={salon}
      title="Your booking"
      onBack={onBack}
      backLabel={onBack && 'Back'}
      news={coming ? { variant: 'success', title: "Thanks — the salon knows you're coming" } : undefined}
    >
      {failure && <Banner variant="error" title="That did not work" message={failure} />}
      <Visit data={data} />
      {!late && <p>{paidWords(payment, 'at the salon')}</p>}
      {late && <Banner title={`Free cancellation ended at ${cutoff.time}${cutoff.today ? '' : ` ${cutoff.day}`}`} message="To change plans now, please call the salon." />}
      <Actions>
        {late && <CallSalon salon={salon} variant="primary" />}
        {!late && can.confirm && !confirmedByCustomer && <Button loading={busy === 'confirm'} loadingLabel="Telling the salon…" onClick={run('confirm', () => act('confirm'))}>Yes, I'm coming</Button>}
        <Directions salon={salon} />
        {can.cancel && <Button variant="ghost" loading={busy === 'cancel'} loadingLabel="Cancelling…" onClick={() => setAsking(true)}>Cancel booking</Button>}
      </Actions>
      {can.cancel && <p className="text-caption text-text-secondary">{`Free cancellation until ${cutoff.time} ${cutoff.day}${hours ? ` (${hours} hour${hours === 1 ? '' : 's'} before)` : ''}.${refund}`}</p>}
      {asking && <AskCancel data={data} refund={refund} onClose={() => setAsking(false)} onCancel={run('cancel', () => act('cancel'))} />}
    </Frame>
  )
}

// It cannot be undone, and the time is free for others at once: one question before it.
function AskCancel({ data, refund, onClose, onCancel }) {
  const id = useId()
  const dialog = useRef(null)
  return (
    <Sheet ref={dialog} labelledBy={id} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <h2 id={id} className="text-heading-h2">Cancel this booking?</h2>
        <p>{`${shortVisit(data)}.${refund}`}</p>
        <Actions>
          <Button onClick={() => { dialog.current.close(); onCancel() }}>Yes, cancel it</Button>
          <Button variant="ghost" onClick={() => dialog.current.close()}>Keep my booking</Button>
        </Actions>
      </div>
    </Sheet>
  )
}

const OVER = { completed: 'Thank you for your visit', no_show: 'This visit is over' }

/** Cancelled, or the visit is over: nothing left to do but to book again. */
export function Over({ data }) {
  const { booking, salon, refund, cancelledBy } = data
  const news = OVER[booking.status]
    ? { title: OVER[booking.status] }
    : {
      variant: cancelledBy === 'salon' || refund?.delayed ? 'warning' : 'success',
      title: cancelledBy === 'salon' ? 'The salon cancelled your booking' : 'Booking cancelled',
      message: refund ? refundWords(refund) : 'You have nothing to pay.',
    }
  return (
    <Frame key="over" salon={salon} title="Your booking" news={news}>
      <Visit data={data} />
      <Actions>
        <ButtonLink to={bookAgain(data)}>Book again</ButtonLink>
        {(refund?.delayed || cancelledBy === 'salon') && <CallSalon salon={salon} />}
      </Actions>
    </Frame>
  )
}
