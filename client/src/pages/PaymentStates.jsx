// C8 · Payment: waiting, failed, cancelled, hold ended, paid after the hold ended. Notes: docs/figma-notes-c8-c10.md
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { Sheet } from '../components/Sheet.jsx'
import { TimeSlotChip } from '../components/TimeSlotChip.jsx'
import { useCheckout } from '../components/useCheckout.jsx'
import { api } from '../lib/api.js'
import { useAvailability } from '../lib/availability.js'
import { bookAndPay, visitKey } from '../lib/book.js'
import { checkoutReady } from '../lib/checkout.js'
import { clockIn, formatClock, formatDay, formatPaise, formatTime } from '../lib/format.js'
import { holdOver, useAction } from '../lib/manage.js'
import { Actions, bookAgain, CallSalon, Frame, refundWords, Visit } from './ManageFrame.jsx'

const SAID_AT = [300, 60] // seconds: the only two moments a screen reader hears the timer
const two = (n) => String(n).padStart(2, '0')

/** @param {number|null} moment  on this phone's clock; null = there is no hold any more */
function useHoldTimer(moment) {
  const left = moment === null ? 0 : Math.max(0, Math.ceil((moment - Date.now()) / 1000))
  const [, tick] = useState(0)
  const [spoken, setSpoken] = useState('')
  const before = useRef(left)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    // Passed since the last look, not "is below": opened with 3 minutes left it says nothing.
    if (left > 0 && SAID_AT.some((s) => before.current > s && left <= s)) {
      const minutes = Math.ceil(left / 60) // a phone that slept may wake up later than 5:00
      setSpoken(`${minutes} minute${minutes === 1 ? '' : 's'} left to pay`)
    }
    before.current = left
  }, [left])
  return { left, over: left === 0, clock: `${two(Math.floor(left / 60))}:${two(left % 60)}`, spoken }
}

/**
 * @param {object} state  from C7: { outcome, razorpay, customer }. Without it (the link opened later) nobody knows why it is unpaid.
 */
export function PaymentStates({ data, clockError, phase, check, act, token, state }) {
  const { booking } = data
  const [outcome, setOutcome] = useState(state?.outcome)
  const paid = outcome === 'paid'
  const ended = holdOver(data)
  const timer = useHoldTimer(booking.status === 'held' ? Date.parse(booking.holdExpiresAt) + clockError : null)

  // The time is up: the payment may have come in the last second, so ask before saying it.
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (!timer.over || ended || paid) return
    check()
    setAsked(true)
  }, [timer.over, ended, paid, check])

  const shared = { data, state, timer }
  if (data.refund) return <Refunded data={data} />
  if (data.latePayment) return <PaidLate {...shared} token={token} check={check} act={act} />
  if (paid) return <Waiting key="paid" {...shared} phase={phase} check={check} />
  if (ended || (asked && phase === 'done')) return <HoldEnded {...shared} />
  return <NotPaid key={outcome} {...shared} act={act} outcome={outcome} onOutcome={(next) => { setOutcome(next); check(next === 'paid') }} />
}

function Waiting({ data, state, timer, phase, check }) {
  const quick = phase === 'quick'
  const email = state.customer?.email
  // Only the server knows if it is paid. The page says "confirming", never "paid".
  const news = quick
    ? { title: 'Confirming your payment…', message: timer.over ? 'Keep this page open.' : <>Keep this page open. Your slot is held <HoldLeft data={data} timer={timer} />.</> }
    : { title: email ? 'Still confirming — we will email you' : 'Still confirming your payment', message: 'Some banks take longer. If the money has left your account, it is safe.' }
  return (
    <Frame salon={data.salon} title="Payment" step={4} news={news}>
      <Visit data={data} split={splitOf(data, state)} />
      {quick && <p className="text-caption text-text-secondary">{`We check ${state.razorpay?.demo ? '' : 'with Razorpay '}every few seconds. This usually takes under 30 seconds.`}</p>}
      {phase === 'done' && <Button variant="secondary" onClick={() => check(true)}>Check again</Button>}
      <Spoken timer={timer} />
    </Frame>
  )
}

/** The running time for the eyes; for the ears a time that stands still, or the banner would talk every second. */
const HoldLeft = ({ data: { booking, salon }, timer }) => (
  <>
    <span aria-hidden="true">{`· ${timer.clock} left`}</span>
    <span className="sr-only">{`until ${formatTime(booking.holdExpiresAt, salon.timezone)}`}</span>
  </>
)
const Spoken = ({ timer }) => <p aria-live="polite" className="sr-only">{timer.spoken}</p>

function splitOf({ booking }, state) {
  const now = state?.razorpay?.amountPaise
  if (!now) return undefined
  const rest = booking.totalPaise - now
  return [`Pay now ${formatPaise(now)}`, rest > 0 && `At salon ${formatPaise(rest)}`].filter(Boolean).join(' · ')
}

// Failed = red: a worry about money. Closed = amber: the customer's own choice, nothing is wrong.
const WHY = {
  failed: { variant: 'error', title: "Payment didn't go through", message: 'No money was taken. If your bank shows a debit, it is refunded automatically in 5–7 days.' },
  cancelled: { variant: 'warning', title: 'You closed the payment window', message: 'Nothing was charged.' },
  unknown: { variant: 'warning', title: 'Payment not finished', message: 'You are not booked yet.' },
}

function NotPaid({ data, state, timer, act, outcome, onOutcome }) {
  const { booking, salon, can } = data
  const { busy, failure, run } = useAction()
  const [openCheckout, checkoutSheet] = useCheckout()
  const [choosing, setChoosing] = useState(false)
  const failed = outcome === 'failed'
  // After a reload checkout.js is not here any more: it is loaded only by a tap that books.
  const canPay = Boolean(state?.razorpay) && (state.razorpay.demo || checkoutReady())
  const pay = (name) => run(name, async () => {
    onOutcome(await openCheckout({ razorpay: state.razorpay, salonName: salon.name, mode: booking.payment.mode, customer: state.customer, seconds: timer.left }))
  })
  const atSalon = run('salon', () => act('pay-at-salon'))
  return (
    <Frame salon={salon} title="Payment" step={4} news={WHY[outcome] ?? WHY.unknown}>
      {!timer.over && <Banner title={<>{failed ? 'Your slot is still held ' : 'Slot held for you '}<HoldLeft data={data} timer={timer} /></>} />}
      {failure && <Banner variant="error" title="That did not work" message={failure} />}
      <Visit data={data} split={splitOf(data, state)} />
      {!timer.over && (
        <Actions>
          {canPay && <Button loading={busy === 'pay'} loadingLabel="Opening payment…" onClick={pay('pay')}>{failed ? `Try again · ${formatPaise(state.razorpay.amountPaise)}` : 'Continue payment'}</Button>}
          {/* The same window: the methods are chosen inside it. */}
          {canPay && failed && <Button variant="secondary" loading={busy === 'other'} loadingLabel="Opening payment…" onClick={pay('other')}>Use another method</Button>}
          {can.payAtSalon && (canPay && outcome === 'cancelled'
            ? <Button variant="ghost" loading={busy === 'salon'} loadingLabel="Booking…" onClick={() => setChoosing(true)}>Change payment option</Button>
            : <Button variant={canPay ? 'ghost' : 'primary'} loading={busy === 'salon'} loadingLabel="Booking…" onClick={atSalon}>Pay at salon instead</Button>)}
          {!canPay && !can.payAtSalon && <CallSalon salon={salon} />}
        </Actions>
      )}
      {choosing && <OtherOption totalPaise={booking.totalPaise} onClose={() => setChoosing(false)} onSalon={atSalon} />}
      {checkoutSheet}
      <Spoken timer={timer} />
    </Frame>
  )
}

function OtherOption({ totalPaise, onClose, onSalon }) {
  const id = useId()
  const dialog = useRef(null)
  return (
    <Sheet ref={dialog} labelledBy={id} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <h2 id={id} className="text-heading-h2">Change payment option</h2>
        <p>{`Book now and pay ${formatPaise(totalPaise)} at the salon after your visit.`}</p>
        <Actions>
          <Button onClick={() => { dialog.current.close(); onSalon() }}>Pay at salon</Button>
          <Button variant="ghost" onClick={() => dialog.current.close()}>Keep paying online</Button>
        </Actions>
      </div>
    </Sheet>
  )
}

/** The same time if it is free again, and the nearest ones around it: three, with the same stylist on the same day. */
function useNearTimes({ booking, salon }) {
  const { date, minutes } = clockIn(booking.start, salon.timezone)
  const day = useAvailability(salon.slug, `?serviceIds=${booking.serviceIds.join(',')}&staffId=${booking.staffId}&date=${date}`)
  const [picked, setPicked] = useState(null)
  const distance = ({ time }) => Math.abs(Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - minutes)
  const nearest = (day.data?.groups.flatMap((g) => g.slots) ?? []).sort((a, b) => distance(a) - distance(b)).slice(0, 3)
  return {
    date,
    loading: !day.data && !day.error,
    times: [...nearest].sort((a, b) => a.time.localeCompare(b.time)),
    slot: nearest.find((s) => s.time === picked) ?? nearest[0],
    isSame: (slot) => distance(slot) === 0,
    pick: setPicked,
    reload: day.reload,
  }
}

const Times = ({ near, label, busy }) => (
  <section className="flex flex-col gap-3">
    <h2 className="text-body-strong">{label}</h2>
    <RadioGroup label={label} className="flex flex-wrap gap-2">
      {near.times.map((s) => <TimeSlotChip key={s.time} name="near-times" time={s.time} period selected={s === near.slot} onSelect={() => { if (!busy) near.pick(s.time) }} />)}
    </RadioGroup>
  </section>
)

/** A time that went away while the page was open: say it, and show what is left. */
const orReload = (near, action) => async () => {
  try { await action() } catch (err) {
    if (err.code !== 'SLOT_TAKEN') throw err
    near.reload()
    throw new Error('Somebody else has just booked that time. Please pick another one.')
  }
}

function HoldEnded({ data, state }) {
  const { booking, salon } = data
  const navigate = useNavigate()
  const near = useNearTimes(data)
  const { busy, failure, run } = useAction()
  const [openCheckout, checkoutSheet] = useCheckout()
  const { slot, date } = near
  const ids = booking.serviceIds
  const words = slot && `${formatClock(slot.time)}${near.isSame(slot) ? ' again' : ''}`
  const book = `${bookAgain(data)}&staff=${booking.staffId}`

  // One tap: a new booking with what this customer has typed on C7, and straight to the payment.
  const hold = run('hold', orReload(near, async () => {
    const { token, state: next } = await bookAndPay({
      salon, slot, date, serviceIds: ids, customer: state.customer, mode: booking.payment.mode, demo: Boolean(state.razorpay?.demo), openCheckout,
      visit: visitKey(salon.slug, ids, booking.staffId, date, slot.time),
    })
    navigate(`/m/${encodeURIComponent(token)}`, { replace: true, state: next })
  }))
  return (
    <Frame key="ended" salon={salon} title="Payment" step={4} news={{ variant: 'warning', title: 'Your 10-minute hold ended', message: 'You were not charged. The slot was released so others could book.' }}>
      {failure && <Banner variant="error" title="That did not work" message={failure} />}
      {near.loading && <p role="status" className="text-text-secondary">Looking for free times…</p>}
      {slot && <Times near={near} busy={busy} label={`Still free with ${booking.staffName} on ${formatDay(booking.start, salon.timezone)}`} />}
      <Actions>
        {slot && (state?.customer
          ? <Button loading={busy === 'hold'} loadingLabel="Holding…" onClick={hold}>{`Hold ${words}`}</Button>
          // Opened from the link: name and number are not known here, so C7 asks for them.
          : <ButtonLink to={`${book}&date=${date}&time=${slot.time}&step=confirm`}>{`Book ${words}`}</ButtonLink>)}
        <ButtonLink variant={slot || near.loading ? 'ghost' : 'primary'} to={`${book}&step=stylist`}>Pick another day or stylist</ButtonLink>
      </Actions>
      {checkoutSheet}
    </Frame>
  )
}

function PaidLate({ data, token, state, check, act }) {
  const { booking, salon, latePayment, now } = data
  const navigate = useNavigate()
  const near = useNearTimes(data)
  const { busy, failure, run } = useAction()
  const { slot } = near
  const money = formatPaise(latePayment.amountPaise)
  const time = formatTime(booking.start, salon.timezone)
  const why = Date.parse(booking.start) <= Date.parse(now) ? `${time} has passed.` : `Someone else booked ${time} with ${booking.staffName}.`

  const rebook = run('book', orReload(near, async () => {
    try {
      const { manageToken } = await api.post(`/manage/${encodeURIComponent(token)}/rebook`, { start: slot.start, staffId: slot.staffId })
      navigate(`/m/${encodeURIComponent(manageToken)}`, { replace: true, state: { customer: state?.customer } })
    } catch (err) {
      if (err.code !== 'SLOT_TAKEN') check() // used in another tab?
      throw err
    }
  }))
  return (
    <Frame key="late" salon={salon} title="Payment" step={4} news={{ variant: 'warning', title: 'Your payment came in after the hold ended', message: `Your ${money} is safe. ${why}` }}>
      {failure && <Banner variant="error" title="That did not work" message={failure} />}
      {near.loading && <p role="status" className="text-text-secondary">Looking for free times…</p>}
      {slot && <Times near={near} busy={busy} label={`Use your ${money} for another time`} />}
      {!slot && !near.loading && <p>{`${booking.staffName} has no other free time that day. Call the salon for another day, or get your money back.`}</p>}
      <Actions>
        {slot && <Button loading={busy === 'book'} loadingLabel="Booking…" onClick={rebook}>{`Book ${formatClock(slot.time)} with this ${money}`}</Button>}
        {!slot && !near.loading && <CallSalon salon={salon} />}
        <Button variant="secondary" loading={busy === 'refund'} loadingLabel="Starting your refund…" onClick={run('refund', () => act('refund'))}>{`Refund my ${money}`}</Button>
      </Actions>
      <p className="text-caption text-text-secondary">Refunds reach your bank or UPI in 5–7 working days.</p>
    </Frame>
  )
}

function Refunded({ data }) {
  const { salon, refund } = data
  const title = refund.delayed ? 'Your refund is delayed' : refund.pending ? 'Refund started' : 'Refund done'
  return (
    <Frame key="refunded" salon={salon} title="Payment" news={{ variant: refund.delayed ? 'warning' : 'success', title, message: `${refundWords(refund)} You are not booked.` }}>
      <Visit data={data} />
      <Actions>
        <ButtonLink to={bookAgain(data)}>Book again</ButtonLink>
        {refund.delayed && <CallSalon salon={salon} />}
      </Actions>
    </Frame>
  )
}
