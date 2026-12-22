// O5 · Add walk-in. Notes: docs/figma-notes-o5.md. Service first: who is free depends on how long it takes.
import { Phone, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { mobileDigits } from '../lib/customer.js'
import { formatClock, formatDuration, formatPaise, joinWords, speakDuration, speakPaise } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { FilterChip } from './FilterChip.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'
import { OptionCard } from './OptionCard.jsx'
import { RadioGroup } from './RadioGroup.jsx'
import { Sheet } from './Sheet.jsx'

const canTake = (s) => s.free || Boolean(s.nextTime)
function when({ free, nextTime, cannotDo }) {
  if (cannotDo) return `Doesn't do ${joinWords(cannotDo, 'and')}`
  if (free) return 'Free now'
  return nextTime ? `Free at ${formatClock(nextTime)}` : 'No time left today'
}

/**
 * Who can do these services, and when.
 * @param {string} ids  service ids, "a,b"
 * @param {string} version  read again when this changes
 */
function useFreeNow({ ids, version, onLoggedOut }) {
  const [answer, setAnswer] = useState(null) // { ids, staff } or { ids, error }
  const [picked, setPicked] = useState(null) // { id, own }: own = the owner tapped it
  const [attempt, setAttempt] = useState(0)
  const answered = useRef(null)

  useEffect(() => {
    if (!ids) return
    const stop = new AbortController() // an old answer must never replace a newer one
    api.get(`/owner/free-now?serviceIds=${ids}`, { signal: stop.signal }).then(({ staff }) => {
      if (stop.signal.aborted) return
      const sameServices = answered.current === ids
      answered.current = ids
      setAnswer({ ids, staff })
      setPicked((p) => {
        // Our own suggestion stays only while it is true; the owner's choice may also be for later.
        const stays = (s) => s.staffId === p.id && (p.own ? canTake(s) : sameServices && s.free)
        if (p && staff.some(stays)) return p
        if (sameServices) return null // never slip in somebody else under the owner's finger
        const first = staff.find((s) => s.free)
        return first ? { id: first.staffId, own: false } : null
      })
    }, (error) => {
      if (stop.signal.aborted) return
      if (error.code === 'UNAUTHENTICATED') return onLoggedOut()
      setAnswer((a) => (a?.ids === ids && a.staff ? a : { ids, error })) // the server checks again when adding
    })
    return () => stop.abort()
  }, [ids, version, attempt, onLoggedOut])

  const current = answer?.ids === ids ? answer : null
  return {
    staff: current?.staff, error: current?.error,
    chosen: current?.staff?.find((s) => s.staffId === picked?.id),
    pick: (id) => setPicked({ id, own: true }),
    clear: () => setPicked(null),
    reload: () => setAttempt((n) => n + 1),
    retry: () => { setAnswer(null); setAttempt((n) => n + 1) },
  }
}

/**
 * @param {string} version  changes when the day on Today changes, or a new quarter of an hour begins
 * @param {(booking: object) => void} onAdded  runs before onClose
 * @param {() => void} onClose  @param {() => void} onLoggedOut
 */
export function WalkInSheet({ version, onAdded, onClose, onLoggedOut }) {
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const phoneField = useRef(null)
  const problemTitle = useRef(null)
  const sending = useRef(false)
  const [services, setServices] = useState(null)
  const [servicesError, setServicesError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [serviceIds, setServiceIds] = useState([])
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState(null)
  const [problem, setProblem] = useState(null)
  const [busy, setBusy] = useState(false)
  const { staff, error, chosen, pick, clear, reload, retry } = useFreeNow({ ids: serviceIds.join(','), version, onLoggedOut })

  useEffect(() => {
    const stop = new AbortController()
    api.get('/owner/services', { signal: stop.signal }).then((r) => setServices(r.services), (err) => {
      if (stop.signal.aborted) return
      if (err.code === 'UNAUTHENTICATED') onLoggedOut()
      else setServicesError(err)
    })
    return () => stop.abort()
  }, [attempt, onLoggedOut])

  // Without this the browser takes the first field: the keyboard of the phone would cover half of the sheet.
  useEffect(() => { heading.current.focus() }, [])

  // The Banner exists only after the next render.
  useEffect(() => { if (problem) problemTitle.current?.focus() }, [problem])

  const toggle = (serviceId) => {
    setProblem(null)
    setServiceIds((list) => (list.includes(serviceId) ? list.filter((x) => x !== serviceId) : [...list, serviceId]))
  }
  const failPhone = () => { setPhoneError('Enter a 10-digit mobile number, or leave it empty'); phoneField.current.focus() }

  async function add() {
    if (sending.current) return
    const digits = mobileDigits(phone)
    if (phone.trim() && !digits) return failPhone()
    sending.current = true
    setBusy(true)
    setProblem(null)
    try {
      const { booking } = await api.post('/owner/walk-ins', {
        serviceIds, staffId: chosen.staffId, start: chosen.free ? 'now' : chosen.nextTime, customer: digits ? { phone: `+91${digits}` } : {},
      })
      onAdded(booking)
      dialog.current?.close() // null: already closed while sending
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      if (err.details?.fields?.includes('customer.phone')) return failPhone()
      if (err.code === 'SLOT_TAKEN') {
        clear() // the owner decides who takes it now
        setProblem({ variant: 'warning', title: `${chosen.name} just got booked`, message: 'Pick another time or stylist.' })
      } else setProblem({ variant: 'error', title: 'Could not add the walk-in', message: err.message })
      reload() // also without an answer: it may have been added
    }
  }

  const total = (field) => services.filter((s) => serviceIds.includes(s.id)).reduce((sum, s) => sum + s[field], 0)
  const nobody = staff && !staff.some((s) => !s.cannotDo)
  const later = staff?.some(canTake) && !staff.some((s) => s.free)
  // The button says what will happen, or what is missing.
  const action = !serviceIds.length ? 'Pick a service'
    : chosen ? `Add walk-in · ${chosen.free ? 'start now' : formatClock(chosen.nextTime)}`
      : staff?.some(canTake) ? 'Pick a stylist' : 'Add walk-in'
  return (
    <Sheet ref={dialog} labelledBy={`${id}-title`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="text-heading-h2 outline-none">Add walk-in</h2>
          {/* Esc and a tap outside close it. This one is for screen readers on a phone; it shows when it has the focus. */}
          <div className="sr-only child-focused:not-sr-only"><IconButton className="-my-2" icon={X} label="Close" onClick={() => dialog.current.close()} /></div>
        </div>
        {problem && <Banner variant={problem.variant} title={problem.title} message={problem.message} titleRef={problemTitle} />}

        <section className="flex flex-col gap-4">
          <h3 id={`${id}-services`} className="text-body-strong">Service</h3>
          {servicesError && (
            <>
              <Banner variant="error" title="Could not load your services" message={servicesError.message} />
              <Button variant="secondary" className="self-start" onClick={() => { setServicesError(null); setAttempt((n) => n + 1) }}>Retry</Button>
            </>
          )}
          {!services && !servicesError && <p role="status" className="text-text-secondary">Loading your services…</p>}
          {services?.length === 0 && (
            <>
              <p className="text-text-secondary">Your salon has no services yet.</p>
              <ButtonLink variant="secondary" to="/owner/services" className="self-start">Add a service</ButtonLink>
            </>
          )}
          {services?.length > 0 && (
            <div role="group" aria-labelledby={`${id}-services`} className="flex flex-wrap gap-2">
              {services.map((s) => <FilterChip key={s.id} label={s.name} tag={s.isActive ? undefined : 'Not shown online'} selected={serviceIds.includes(s.id)} onToggle={() => toggle(s.id)} />)}
            </div>
          )}
          {serviceIds.length > 0 && (
            <p className="text-caption text-text-secondary">
              <span aria-hidden="true">{`${formatDuration(total('durationMin'))} · ${formatPaise(total('pricePaise'))}`}</span>
              <span className="sr-only">{`${speakDuration(total('durationMin'))}, ${speakPaise(total('pricePaise'))}`}</span>
            </p>
          )}
        </section>

        <section className="flex flex-col gap-4">
          <h3 className="text-body-strong">Who&apos;s free now?</h3>
          {!serviceIds.length && <p className="text-text-secondary">Choose a service first.</p>}
          {serviceIds.length > 0 && !staff && !error && (
            <>
              {[1, 2, 3].map((n) => <div key={n} data-skeleton aria-hidden="true" className="h-[4.125rem] rounded-md bg-border-default" />)}
              <p role="status" className="text-caption text-text-secondary">Checking who is free…</p>
            </>
          )}
          {serviceIds.length > 0 && error && (
            <>
              <Banner variant="error" title="Could not check who is free" message={error.message} />
              <Button variant="secondary" className="self-start" onClick={retry}>Retry</Button>
            </>
          )}
          {nobody && <p role="status" className="text-text-secondary">{staff.length ? 'No stylist does all of this. Choose fewer services.' : 'Your salon has no stylist yet.'}</p>}
          {staff?.length > 0 && (
            <RadioGroup label="Who's free now?">
              {staff.map((s) => (
                <OptionCard
                  key={s.staffId} name={`${id}-staff`} title={s.name} description={when(s)} positive={s.free}
                  selected={s === chosen} disabled={!canTake(s)} onSelect={() => { setProblem(null); pick(s.staffId) }}
                />
              ))}
            </RadioGroup>
          )}
          {later && !chosen && !problem && <p role="status" className="text-caption text-text-secondary">Nobody is free right now. Pick a later time, or tell the customer the wait.</p>}
        </section>

        <Input
          ref={phoneField} label="Customer phone (optional)" icon={Phone} placeholder="98765 43210" type="tel" inputMode="tel" autoComplete="off"
          helperText="Add it to remember them next time" error={phoneError}
          value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(null) }}
        />

        {/* Always in reach, however many services and stylists there are */}
        <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-col border-t border-border-default bg-bg-surface p-4">
          <Button disabled={!chosen} loading={busy} loadingLabel="Adding the walk-in…" onClick={add}>
            {action}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
