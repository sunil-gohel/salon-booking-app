// C7 · Confirm & pay: review, details and payment on one screen. Notes: docs/figma-notes-c7.md
import { Lock } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { OptionCard } from '../components/OptionCard.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { SummaryCard } from '../components/SummaryCard.jsx'
import { useCheckout } from '../components/useCheckout.jsx'
import { api } from '../lib/api.js'
import { endAttempt, openAttempt, startAttempt } from '../lib/attempt.js'
import { useAvailability } from '../lib/availability.js'
import { loadCheckout } from '../lib/checkout.js'
import { mobileDigits, rememberCustomer, rememberedCustomer, rememberOwnTime } from '../lib/customer.js'
import { formatDate, formatDay, formatPaise, formatTime, formatTimeRange, speakPaise } from '../lib/format.js'
import { StepPage, totalsOf } from './StepPage.jsx'
import { Bone, CallButton } from './WithSalon.jsx'

const HOUR_MS = 3600_000
const FIELDS = ['name', 'phone', 'email'] // in the order of the page: the first wrong one gets the focus
const ERRORS = { name: 'Enter your name', phone: 'Enter a 10-digit mobile number', email: 'Enter an email like name@example.com' }

const wrongFields = ({ name, phone, email }) => [
  !name.trim() && 'name',
  !mobileDigits(phone) && 'phone',
  email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim()) && 'email', // the same rule as on the server
].filter(Boolean)

/** The ways to pay this salon allows. The server checks it again and decides every amount itself. */
function paymentOptions({ advance, payAtSalonAllowed }, total, demo) {
  const now = advance?.enabled ? advance.amountPaise : 0
  const rest = total - now
  return [
    // An advance of the whole price is the full payment.
    now > 0 && rest > 0 && {
      mode: 'advance', title: `Pay ${formatPaise(now)} advance now`, description: `${formatPaise(now)} now · ${formatPaise(rest)} at the salon`,
      split: `Pay now ${formatPaise(now)} · At salon ${formatPaise(rest)}`,
      footer: `Advance now · ${formatPaise(rest)} at salon`, amount: now, button: `Pay ${formatPaise(now)}`, refund: 'your advance is refunded',
    },
    {
      mode: 'full', title: `Pay full ${formatPaise(total)} now`, description: demo ? 'Demo checkout, no real money' : 'UPI, cards or netbanking via Razorpay',
      split: `Pay now ${formatPaise(total)}`,
      footer: 'Full payment now', amount: total, button: `Pay ${formatPaise(total)}`, refund: 'your payment is refunded',
    },
    payAtSalonAllowed && {
      mode: 'at_salon', title: 'Pay at salon', description: 'Booking is confirmed; pay after your visit',
      split: `Pay ${formatPaise(total)} at the salon`,
      footer: 'Pay at the salon', amount: total, button: 'Confirm booking',
    },
  ].filter(Boolean)
}

function CancelRule({ start, salon, refund }) {
  const hours = salon.settings.cancellationHours
  const cutoff = Date.parse(start) - hours * HOUR_MS
  const words = `${hours} hour${hours === 1 ? '' : 's'}`
  const rule = cutoff > Date.now()
    ? `Free cancellation until ${formatTime(cutoff, salon.timezone)} on ${formatDay(cutoff, salon.timezone)}${hours ? ` (${words} before)` : ''}.`
    : `This visit is less than ${words} away, so it can't be cancelled online. Please call the salon.`
  return <p className="text-caption text-text-secondary">{rule}{refund && ` If the salon cancels, ${refund} in full.`}</p>
}

/**
 * @param {object|null} person  the chosen stylist; null = any
 * @param {string} date  @param {string} time  "2026-12-14", "10:30": the salon's clock
 * @param {{ services: object, stylist: object, time: object }} edit  links back to the steps
 * @param {() => void} onTaken  409: somebody else was faster
 * @param {(token: string, state?: object) => void} onBooked  goes to /m/:token
 */
export function ConfirmStep({ salon, person, picked, date, time, edit, onBack, onTaken, onBooked }) {
  const formId = useId()
  const ids = picked.map((s) => s.id)
  // The start and the stylist of this time, and a last look whether it is still free.
  const day = useAvailability(salon.slug, `?serviceIds=${ids.join(',')}&staffId=${person?.id ?? 'any'}&date=${date}`)
  // An attempt without an answer keeps its own slot: the time may look taken because it did go through.
  const visit = [salon.slug, ids, person?.id ?? 'any', date, time].join('|')
  const slot = day.data && (openAttempt(visit)?.slot ?? day.data.groups.flatMap((g) => g.slots).find((s) => s.time === time))

  const [values, setValues] = useState(() => ({ ...rememberedCustomer(), email: '' }))
  const [tried, setTried] = useState(false) // errors show after the first tap on the button, not while typing
  const [refused, setRefused] = useState([]) // fields the server did not accept
  const [wantedMode, setMode] = useState(null)
  const [failure, setFailure] = useState(null) // { title, message, offerSalon }
  const [busy, setBusy] = useState(false)
  const sending = useRef(false) // two taps can come before React has drawn the Loading button
  const inputs = useRef({})
  const salonOption = useRef(null)
  const [openCheckout, checkoutSheet] = useCheckout()
  const problem = useRef(null)

  const totals = totalsOf(picked)
  const total = day.data?.totalPaise ?? totals.paise
  const demo = salon.paymentProvider === 'demo'
  const options = paymentOptions(salon.settings, total, demo)
  const option = options.find((o) => o.mode === wantedMode) ?? options[0]
  const online = option.mode !== 'at_salon'

  // Ready before the tap on "Pay". If it fails here, the tap tries again and tells.
  useEffect(() => { if (!demo) loadCheckout().catch(() => {}) }, [demo])

  // The button is always on the screen, the message above the options maybe not.
  useEffect(() => { if (failure) problem.current.scrollIntoView?.({ block: 'center' }) }, [failure])

  if (day.data && !slot) return <Navigate replace to={edit.time} />

  const wrong = tried ? [...wrongFields(values), ...refused] : []
  const field = (name) => ({
    value: values[name],
    onChange: (e) => { setValues({ ...values, [name]: e.target.value }); setRefused(refused.filter((f) => f !== name)) },
    error: wrong.includes(name) ? ERRORS[name] : undefined,
    ref: (el) => { inputs.current[name] = el },
  })
  const focusFirst = (names) => inputs.current[FIELDS.find((f) => names.includes(f))]?.focus()

  async function book() {
    const customer = { name: values.name.trim(), phone: `+91${mobileDigits(values.phone)}`, ...(values.email.trim() && { email: values.email.trim() }) }
    rememberCustomer({ name: customer.name, phone: values.phone.trim() })
    // First the popup's script: without it a booking would only block the time for 10 minutes.
    if (online && !demo) await loadCheckout().catch(() => { throw Object.assign(new Error(), { code: 'PAYMENT_UNAVAILABLE' }) })
    const { key } = startAttempt(visit, slot)
    const { manageToken, razorpay, holdMinutes } = await api.post('/bookings', {
      salonSlug: salon.slug,
      serviceIds: ids,
      staffId: slot.staffId, // the stylist this page names, also for "Any"
      start: slot.start,
      customer,
      paymentMode: option.mode,
    }, { headers: { 'Idempotency-Key': key } })
    rememberOwnTime(salon.slug, date, time)
    const done = (state) => { endAttempt(); onBooked(manageToken, state) }
    if (!razorpay) return done()
    // A lost online attempt, and now "Pay at salon": the time is held, C8 finishes it.
    if (!online) return done({ razorpay })
    // The hold exists now, so whatever happens to the popup, C8 is the right place.
    // The attempt stays open meanwhile: after a reload the next tap opens the same order again.
    const outcome = await openCheckout({ razorpay, salonName: salon.name, customer, seconds: Math.floor(holdMinutes * 60) }).catch(() => 'cancelled')
    done({ outcome, razorpay })
  }

  async function submit(e) {
    e.preventDefault()
    if (sending.current || !slot) return
    const now = wrongFields(values)
    setTried(true)
    setFailure(null)
    if (now.length) return focusFirst(now)
    sending.current = true
    setBusy(true)
    try {
      await book()
    } catch (err) {
      sending.current = false
      setBusy(false)
      if (err.code === 'SLOT_TAKEN') {
        endAttempt()
        return onTaken()
      }
      const fields = FIELDS.filter((f) => err.details?.fields?.includes(`customer.${f}`))
      if (fields.length) {
        setRefused(fields)
        return focusFirst(fields)
      }
      if (err.code !== 'PAYMENT_UNAVAILABLE') return setFailure({ title: 'Your booking did not go through', message: err.message })
      const offerSalon = salon.settings.payAtSalonAllowed
      setFailure({ title: "Online payment isn't available right now.", message: offerSalon ? 'You can pay at the salon.' : 'Please try again in a few minutes, or call the salon.', offerSalon, call: !offerSalon })
    }
  }

  function switchToSalon() {
    flushSync(() => { setMode('at_salon'); setFailure(null) })
    salonOption.current.querySelector('input:checked').focus() // the button that had the focus is gone
  }

  const footer = (
    <StickyFooter
      summary={option.footer}
      total={formatPaise(option.amount)}
      spoken={slot ? `${option.footer.replaceAll(' · ', ', ')}, ${speakPaise(option.amount)}` : 'Checking your time…'}
      disabled={!slot}
      loading={busy}
      loadingLabel="Booking…"
      actionLabel={option.button}
      form={formId}
    />
  )

  return (
    <StepPage salon={salon} title="Confirm & pay" step={4} gap="gap-4" backLabel="Back to date and time" onBack={onBack} footer={footer}>
      {day.error && (
        <>
          <Banner variant="error" title="Couldn't check your time" message="Check your internet and try again. Your choices are saved." />
          <Button variant="secondary" className="self-start" onClick={day.reload}>Try again</Button>
        </>
      )}
      {!day.data && !day.error && <div aria-hidden="true" data-skeleton><Bone className="h-16" /></div>}
      {slot && (
        <SummaryCard
          salonName={salon.name}
          when={`${formatDate(date)} · ${formatTimeRange(slot.start, Date.parse(slot.start) + day.data.totalMin * 60_000, salon.timezone)}`}
          staffName={slot.staffName}
          items={picked}
          totalPaise={total}
          split={option.split}
          edit={edit}
        />
      )}

      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-body-strong">Your details</h2>
        {wrong.length > 0 && <Banner variant="error" title={`Check ${wrong.length} field${wrong.length === 1 ? '' : 's'}`} message="They are marked in red below." />}
        <Input label="Name" helperText="So the salon knows who is coming" autoComplete="name" {...field('name')} />
        <Input label="Mobile number" prefix="+91" helperText="The salon may call if something changes. No OTP." type="tel" inputMode="tel" autoComplete="tel-national" {...field('phone')} />
        <Input label="Email (optional)" helperText="For your confirmation and reminder" placeholder="you@example.com" type="email" autoComplete="email" {...field('email')} />

        <h2 className="text-body-strong">How do you want to pay?</h2>
        {failure && (
          <div ref={problem} className="flex flex-col gap-4">
            <Banner variant="error" title={failure.title} message={failure.message} />
            {failure.offerSalon && <Button variant="secondary" className="self-start" onClick={switchToSalon}>Pay at salon</Button>}
            {failure.call && <CallButton salon={salon} className="self-start" />}
          </div>
        )}
        <div ref={salonOption}>
          <RadioGroup label="How do you want to pay?">
            {options.map((o) => (
              <OptionCard key={o.mode} name="payment" title={o.title} description={o.description} selected={o.mode === option.mode} onSelect={() => { if (!busy) setMode(o.mode) }} />
            ))}
          </RadioGroup>
        </div>
      </form>

      {slot && <CancelRule start={slot.start} salon={salon} refund={option.refund} />}
      {online && (
        <p className="flex items-start gap-1 text-caption text-text-secondary">
          <Lock aria-hidden="true" className="size-icon-sm shrink-0" />
          {demo ? 'Demo payment: no real money is taken.' : 'Payment opens Razorpay. We never see your card or UPI PIN.'}
        </p>
      )}
      {checkoutSheet}
    </StepPage>
  )
}
