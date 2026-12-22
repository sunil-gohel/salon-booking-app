// O5 · Add walk-in. Notes: docs/figma-notes-o5.md. Service first: who is free depends on how long it takes.
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { mobileDigits } from '../lib/customer.js'
import { formatClock, formatDuration, formatPaise, joinWords, speakDuration, speakPaise } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'
import { OptionCard } from './OptionCard.jsx'
import { RadioGroup } from './RadioGroup.jsx'
import { ServiceChip } from './ServiceChip.jsx'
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
        if (p && (p.own || sameServices) && staff.some((s) => s.staffId === p.id && canTake(s))) return p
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
        setProblem({ variant: 'warning', title: `${chosen.name} just got booked — pick another time or stylist` })
      } else setProblem({ variant: 'error', title: 'Could not add the walk-in', message: err.message })
      reload() // also without an answer: it may have been added
    }
  }

  const total = (field) => services.filter((s) => serviceIds.includes(s.id)).reduce((sum, s) => sum + s[field], 0)
  const missing = !serviceIds.length ? 'Choose a service' : !staff ? (error ? 'Load the stylists first' : 'Checking who is free…') : !chosen && 'Choose a stylist'
  const nobody = staff && !staff.some((s) => !s.cannotDo)
  return (
    <Sheet ref={dialog} labelledBy={`${id}-title`} onClose={onClose}>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="text-heading-h2">Add walk-in</h2>
          <IconButton icon={X} label="Close" onClick={() => dialog.current.close()} />
        </div>

        <section className="flex flex-col gap-3">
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
              {services.map((s) => <ServiceChip key={s.id} name={s.name} tag={s.isActive ? undefined : 'Not shown online'} selected={serviceIds.includes(s.id)} onToggle={() => toggle(s.id)} />)}
            </div>
          )}
          {serviceIds.length > 0 && (
            <p className="text-text-secondary">
              <span aria-hidden="true">{`${formatDuration(total('durationMin'))} · ${formatPaise(total('pricePaise'))}`}</span>
              <span className="sr-only">{`${speakDuration(total('durationMin'))}, ${speakPaise(total('pricePaise'))}`}</span>
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-body-strong">Who&apos;s free now?</h3>
          {problem && <Banner variant={problem.variant} title={problem.title} message={problem.message} titleRef={problemTitle} />}
          {!serviceIds.length && <p className="text-text-secondary">Choose a service first.</p>}
          {serviceIds.length > 0 && !staff && !error && <p role="status" className="text-text-secondary">Checking who is free…</p>}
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
        </section>

        <Input
          ref={phoneField} label="Customer phone (optional)" prefix="+91" placeholder="98xxx xxxxx" type="tel" inputMode="tel" autoComplete="off"
          helperText="Add it to send a receipt and remember them next time" error={phoneError}
          value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(null) }}
        />

        {/* Always in reach, however many services and stylists there are */}
        <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-col gap-2 border-t border-border-default bg-bg-surface p-4">
          {missing && <p id={`${id}-missing`} className="text-caption text-text-secondary">{missing}</p>}
          <Button disabled={Boolean(missing)} aria-describedby={missing ? `${id}-missing` : undefined} loading={busy} loadingLabel="Adding the walk-in…" onClick={add}>
            {chosen ? `Add walk-in · ${chosen.free ? 'start now' : formatClock(chosen.nextTime)}` : 'Add walk-in'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
