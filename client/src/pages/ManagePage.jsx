// /m/:token · C8 payment states and C9 confirmed. The signed link is the key; no login.
// C9 is a simple page for now: its UI design comes later, and C10 (confirm, cancel) with it.
import { createContext, use, useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { SummaryCard } from '../components/SummaryCard.jsx'
import { useCheckout } from '../components/useCheckout.jsx'
import { api } from '../lib/api.js'
import { checkoutReady } from '../lib/checkout.js'
import { formatDay, formatPaise, formatTime, formatTimeRange } from '../lib/format.js'
import { NotFound } from './NotFoundPage.jsx'
import { Bone, COLUMN } from './WithSalon.jsx'

const EVERY_MS = 2000
const AT_MOST_MS = 30_000

/**
 * The booking behind the link. While it is `held`, asks again every 2 seconds for 30 seconds:
 * only the signed webhook confirms a payment, and it reaches the server, not this page.
 */
function useBooking(token) {
  const path = `/manage/${encodeURIComponent(token)}`
  const [result, setResult] = useState({})
  const [checking, setChecking] = useState(true)
  const stop = useRef(() => {})

  const check = useCallback(() => {
    stop.current()
    let current = true, timer
    stop.current = () => { current = false; clearTimeout(timer) }
    const end = Date.now() + AT_MOST_MS
    setChecking(true)
    const ask = async () => {
      let next
      try { next = { data: await api.get(path) } } catch (error) { next = { error } }
      if (!current) return
      const lost = next.error && next.error.code !== 'NOT_FOUND'
      // The phone's clock may be wrong: remember how far it is from the server's.
      if (next.data) next.clockError = Date.now() - Date.parse(next.data.now)
      setResult((old) => (lost && old.data ? old : next)) // offline for a moment: keep what we know
      const wait = next.data ? next.data.booking.status === 'held' : lost
      if (wait && Date.now() + EVERY_MS <= end) timer = setTimeout(ask, EVERY_MS)
      else setChecking(false)
    }
    ask()
  }, [path])

  useEffect(() => { check(); return () => stop.current() }, [check])

  /** "Pay at salon instead". An answer that was still on its way must not undo it. */
  const payAtSalon = async () => {
    stop.current()
    try {
      setResult({ data: await api.post(`${path}/pay-at-salon`), clockError: result.clockError })
      setChecking(false)
    } catch (error) {
      check() // paid meanwhile, or the hold is over: the server knows
      throw error
    }
  }
  return { ...result, checking, check, payAtSalon }
}

// Each state has its own heading; the focus goes there, so a screen reader says "Booking confirmed" when it comes.
// Not for the first one of a page opened by its link: there the browser starts at the top.
const Quiet = createContext(null)
function Page({ title, children }) {
  const heading = useRef(null)
  const quiet = use(Quiet)
  useEffect(() => {
    if (!quiet.current) heading.current.focus({ preventScroll: true })
    quiet.current = false
  }, [quiet])
  return (
    <main className={COLUMN}>
      <h1 ref={heading} tabIndex={-1} className="text-heading-h1 outline-none">{title}</h1>
      {children}
    </main>
  )
}

const CallSalon = ({ salon }) => salon.phone && <ButtonLink variant="secondary" className="self-start" href={`tel:${salon.phone}`}>Call salon</ButtonLink>

function Visit({ data: { booking, salon }, split }) {
  return (
    <SummaryCard
      salonName={salon.name}
      when={`${formatDay(booking.start, salon.timezone)} · ${formatTimeRange(booking.start, booking.end, salon.timezone)}`}
      staffName={booking.staffName}
      items={booking.items}
      totalPaise={booking.totalPaise}
      split={split}
    />
  )
}

function ManageLink({ token }) {
  const [copied, setCopied] = useState(false)
  const path = `/m/${encodeURIComponent(token)}`
  const url = window.location.origin + path
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch { /* not allowed: the link is there to be copied by hand */ }
  }
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-body-strong">Your booking link</h2>
      <p className="text-text-secondary">Keep it to see your booking again. Anyone with this link can open it.</p>
      <a href={path} className="break-all rounded-sm text-text-brand underline outline-border-focus focused:outline-width-strong focused:outline-offset-2">{url}</a>
      <Button variant="secondary" className="self-start" onClick={copy}>Copy link</Button>
      <p role="status" className="text-caption text-status-success">{copied && 'Link copied'}</p>
    </section>
  )
}

function Confirmed({ data, token }) {
  const { booking: { payment }, salon, can, cancelCutoff } = data
  const split = payment.paidPaise
    ? [`Paid ${formatPaise(payment.paidPaise)}`, payment.dueAtSalonPaise > 0 && `At salon ${formatPaise(payment.dueAtSalonPaise)}`].filter(Boolean).join(' · ')
    : `Pay ${formatPaise(payment.dueAtSalonPaise)} at the salon`
  return (
    <Page title="Booking confirmed">
      <Visit data={data} split={split} />
      <p className="text-caption text-text-secondary">
        {can.cancel ? `Free cancellation until ${formatTime(cancelCutoff, salon.timezone)} on ${formatDay(cancelCutoff, salon.timezone)}.` : 'If something changes, please call the salon.'}
      </p>
      <ManageLink token={token} />
      <CallSalon salon={salon} />
    </Page>
  )
}

/** Seconds until `moment`, once a second. */
function useSecondsLeft(moment) {
  const left = () => Math.max(0, Math.ceil((moment - Date.now()) / 1000))
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return left()
}
const two = (n) => String(n).padStart(2, '0')

// How the checkout ended. Without a state (the link opened later) nobody knows.
const NOT_PAID = {
  failed: ['Payment failed', 'No money was taken'],
  cancelled: ['Payment cancelled', 'You closed the payment'],
  unknown: ['Payment not finished', 'You are not booked yet'],
}

function Held({ data, clockError, checking, check, payAtSalon, state }) {
  const { booking, salon, can } = data
  const [outcome, setOutcome] = useState(state?.outcome)
  const paid = outcome === 'paid'
  const [heading, reason] = NOT_PAID[outcome] ?? NOT_PAID.unknown
  const [openCheckout, checkoutSheet] = useCheckout()
  const [busy, setBusy] = useState(null)
  const [failure, setFailure] = useState(null)
  const sending = useRef(false)
  const left = useSecondsLeft(Date.parse(booking.holdExpiresAt) + clockError)
  const over = left === 0
  const minutes = Math.ceil(left / 60)

  // The time is up: the payment may have come in the last second, so ask before saying it.
  const wasOver = useRef(over)
  useEffect(() => {
    if (over && !wasOver.current) check()
    wasOver.current = over
  }, [over, check])

  const once = (name, action) => async () => {
    if (sending.current) return
    sending.current = true
    setBusy(name)
    setFailure(null)
    try { await action() } catch (err) { setFailure(err.message) }
    sending.current = false
    setBusy(null)
  }
  const retry = once('retry', async () => {
    setOutcome(await openCheckout({ razorpay: state.razorpay, salonName: salon.name, seconds: left }))
    check()
  })

  if (over && !checking) return <Over data={data} />
  return (
    <Page key={outcome} title={paid ? 'Checking your payment' : heading}>
      {paid && checking && <Banner title="This takes a few seconds" message="Please keep this page open." />}
      {paid && !checking && (
        <>
          <Banner variant="warning" title="Your payment is not confirmed yet" message="If the money has left your account, the booking confirms by itself. You can check again." />
          <Button variant="secondary" className="self-start" onClick={check}>Check again</Button>
        </>
      )}
      {!paid && <Banner variant="warning" title={reason} message="Your time is still held. Finish the payment before it runs out." />}
      {failure && <Banner variant="error" title="That did not work" message={failure} />}

      <p aria-live="polite" className="sr-only">{over ? 'Time is up' : `${minutes} minute${minutes === 1 ? '' : 's'} left`}</p>
      {!over && (
        // Said once a minute by the line above; every second would never stop talking.
        <div aria-hidden="true">
          <Banner title={`Slot held for you · ${two(Math.floor(left / 60))}:${two(left % 60)} left`} message={`${booking.staffName} won't be offered to anyone else until then.`} />
        </div>
      )}
      <Visit data={data} />
      {!paid && !over && (
        <div className="flex flex-wrap gap-2">
          {/* After a reload checkout.js is not here any more: it is loaded only on C7. */}
          {state?.razorpay && (state.razorpay.demo || checkoutReady()) && <Button loading={busy === 'retry'} loadingLabel="Opening payment…" onClick={retry}>Try payment again</Button>}
          {can.payAtSalon && <Button variant="secondary" loading={busy === 'salon'} loadingLabel="Booking…" onClick={once('salon', payAtSalon)}>Pay at salon instead</Button>}
        </div>
      )}
      <CallSalon salon={salon} />
      {checkoutSheet}
    </Page>
  )
}

function Over({ data }) {
  const { salon, can } = data
  const late = can.rebook || can.refund // docs/05 §4.5: paid, but the time was given away
  return (
    <Page title="Your 10 minutes are over">
      {late
        ? <Banner variant="warning" title="Your payment came after the time was released" message="Your money is safe. Call the salon to pick a new time or to get it back." />
        : <Banner variant="warning" title="The time was released" message="You are not booked. Pick a new time to try again." />}
      <Visit data={data} />
      {late ? <CallSalon salon={salon} /> : <ButtonLink className="self-start" to={`/s/${salon.slug}/book`}>Pick a new time</ButtonLink>}
    </Page>
  )
}

const OTHER = { cancelled: 'This booking is cancelled', completed: 'Thank you for your visit', no_show: 'This visit is over' }

export function Component() {
  const { token } = useParams()
  const { state, key } = useLocation()
  const quiet = useRef(key === 'default')
  return <Quiet value={quiet}><ManageBooking token={token} state={state} /></Quiet>
}

function ManageBooking({ token, state }) {
  const booking = useBooking(token)
  const { data, error, check } = booking

  if (error?.code === 'NOT_FOUND') return <NotFound title="Booking not found" text="This booking link is not valid any more. Please ask the salon." />
  if (!data && error) {
    return (
      <main className={COLUMN}>
        <Banner variant="error" title="Couldn't load your booking" message={error.message} />
        <Button variant="secondary" className="self-start" onClick={check}>Try again</Button>
      </main>
    )
  }
  if (!data) {
    return (
      <main className={COLUMN}>
        <p role="status" className="sr-only">Loading…</p>
        <div aria-hidden="true" data-skeleton className="flex flex-col gap-4"><Bone className="h-8 w-1/2" /><Bone className="h-16" /><Bone className="h-16" /></div>
      </main>
    )
  }
  const { status } = data.booking
  if (status === 'held') return <Held {...booking} state={state} />
  if (status === 'expired') return <Over data={data} />
  if (OTHER[status]) return <Page title={OTHER[status]}><Visit data={data} /><CallSalon salon={data.salon} /></Page>
  return <Confirmed data={data} token={token} />
}
