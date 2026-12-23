// O2 · Set up your salon, in 4 steps. Every step saves to the server, so nothing is lost when the owner stops half-way.
// Notes: docs/figma-notes-o2-o9-o10.md.
import { ChevronLeft, Scissors, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { OwnerDemoBanner } from '../components/DemoBanner.jsx'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { EmptyBox, LoadState, useSheet } from '../components/OwnerParts.jsx'
import { useSalonForm } from '../components/SalonFields.jsx'
import { ServiceSheet } from '../components/ServiceSheet.jsx'
import { RowCard, SettingRow } from '../components/SettingRow.jsx'
import { HoursSheet, useSave } from '../components/SettingsSheets.jsx'
import { ShareLink } from '../components/ShareLink.jsx'
import { StaffCard } from '../components/StaffCard.jsx'
import { StaffSheet } from '../components/StaffSheet.jsx'
import { Stepper } from '../components/Stepper.jsx'
import { useToast } from '../components/Toast.jsx'
import { stillToDo } from '../components/useBookingsToCheck.jsx'
import { api } from '../lib/api.js'
import { formatPaise } from '../lib/format.js'
import { openingHoursOf, openingLines, salonWeek, weekLines } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'
import { thingsToDo } from '../lib/setup.js'

const STEPS = ['Salon', 'Services', 'Staff & hours', 'Share link']

const isOpen = (salon) => salon.openingHours.some((h) => !h.closed)
const canBeBooked = (services) => (s) => s.isActive && s.weeklyHours.length > 0 && services.some((x) => x.isActive && s.serviceIds.includes(x.id))
/** Where to go on: the first step with something missing. The phone number is no gap for the API, but customers need it. */
function firstOpenStep({ salon, setupGaps: gaps }) {
  if (!gaps.length) return 4
  if (!salon.phone || gaps.includes('openingHours')) return 1
  return gaps.includes('services') ? 2 : 3
}

const Later = () => <ButtonLink variant="ghost" to="/owner">Do this later</ButtonLink>

/** The fields are on the page; Continue saves them. A new salon starts with the hours it shows here: 10 to 8 on every day. */
function SalonStep({ salon, onOpen, onSaved, onNext, onLater, onLoggedOut }) {
  const { fields, dirty, valid, check } = useSalonForm(salon)
  const then = useRef(null)
  const problem = useRef(null)
  const { busy, failure, send } = useSave({ what: 'your salon', close() {}, onSaved(saved) { onSaved(saved); then.current() }, onLoggedOut })
  useEffect(() => { if (failure) problem.current.focus() }, [failure])
  const noHours = !salon.openingHours.length
  const openingHours = noHours ? openingHoursOf(salonWeek(salon)) : salon.openingHours

  function next(e) {
    e.preventDefault()
    const body = check()
    if (!body) return
    if (!dirty && !noHours) return onNext()
    then.current = onNext
    send({ ...body, ...(noHours && { openingHours }) })
  }
  /** What is typed goes along if it can. After a failure the second tap leaves without it. */
  function later() {
    if (!dirty || !valid || failure) return onLater()
    then.current = onLater
    send(check())
  }
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={next}>
      {failure && <Banner variant="error" title={failure.title} message={failure.message} titleRef={problem} />}
      {fields}
      <RowCard><SettingRow label="Opening hours" text={openingLines({ openingHours }).join(' · ')} onOpen={(e) => onOpen(e, { name: 'hours' })} /></RowCard>
      <Button type="submit" loading={busy} loadingLabel="Saving…">Continue</Button>
      <Button variant="ghost" disabled={busy} onClick={later}>Do this later</Button>
    </form>
  )
}

function ServicesStep({ services, onOpen, onNext, addButton }) {
  const add = (e) => onOpen(e, { name: 'service' })
  if (!services.length) {
    return (
      <>
        <EmptyBox heading="h3" icon={Scissors} title="No services yet" text="Start with the 3 that people ask for most." />
        <Button onClick={add}>Add your first service</Button>
        <Button variant="secondary" onClick={onNext}>Skip for now</Button>
        <Later />
      </>
    )
  }
  return (
    <>
      <RowCard as="ul">
        {services.map((s) => (
          <li key={s.id}><SettingRow label={s.name} text={`${s.durationMin} min · ${formatPaise(s.pricePaise)}${s.isActive ? '' : ' · Hidden online'}`} onOpen={(e) => onOpen(e, { name: 'service', service: s })} /></li>
        ))}
      </RowCard>
      <Button ref={addButton} variant="secondary" onClick={add}>Add another service</Button>
      <Button onClick={onNext}>Continue</Button>
      <Later />
    </>
  )
}

function StaffStep({ data: { salon, services, staff }, onOpen, onHours, onNext, addButton }) {
  const working = staff.filter((s) => s.isActive)
  const bookable = canBeBooked(services)
  const add = (e) => onOpen(e, { name: 'staff' })
  const hoursFirst = !isOpen(salon) // a new stylist starts with them
  if (hoursFirst || !working.length) {
    return (
      <>
        {hoursFirst
          ? <EmptyBox heading="h3" icon={Users} title="Your opening hours come first" text="A new stylist starts with the same hours." />
          : <EmptyBox heading="h3" icon={Users} title="Nobody here yet" text="Work alone? Then add only yourself." />}
        {hoursFirst ? <Button onClick={onHours}>Go to opening hours</Button> : <Button onClick={add}>Add your first stylist</Button>}
        <Button variant="secondary" onClick={onNext}>Skip for now</Button>
        <Later />
      </>
    )
  }
  return (
    <>
      <ul className="flex flex-col gap-3">
        {working.map((s) => (
          <StaffCard key={s.id} person={s} heading="h3" onEdit={(e) => onOpen(e, { name: 'staff', person: s })}>
            {weekLines(s, salon).map((line) => <p key={line} className="text-caption text-text-secondary">{line}</p>)}
            {!bookable(s) && <p className="text-caption text-status-warning">Cannot be booked yet. Edit to choose hours and services.</p>}
          </StaffCard>
        ))}
      </ul>
      <Button ref={addButton} variant="secondary" onClick={add}>Add another stylist</Button>
      <Button onClick={onNext}>Continue</Button>
      <Later />
    </>
  )
}

/** What customers will see, each row leads to its step. */
function Summary({ data: { salon, services, staff }, onStep }) {
  const shown = services.filter((s) => s.isActive).length
  const names = staff.filter((s) => s.isActive).map((s) => s.name)
  return (
    <RowCard>
      <SettingRow label="Salon" text={[salon.name, ...(salon.openingHours.length ? openingLines(salon) : ['No opening hours yet'])].join(' · ')} onOpen={() => onStep(1)} />
      <SettingRow label="Services" text={shown ? `${shown} shown online` : 'None shown online yet'} onOpen={() => onStep(2)} />
      <SettingRow label="Staff" text={names.join(', ') || 'Nobody here yet'} onOpen={() => onStep(3)} />
    </RowCard>
  )
}

/**
 * The last step. The server decides if everything is there (409 SETUP_INCOMPLETE). If not, the main button does what is missing.
 * @param {number} saves  goes up after every save: what is left?
 * @param {object[]|null} missing  from thingsToDo(); the page has it, because its heading changes too
 */
function LiveStep({ data, saves, missing, onMissing, onOpen, onStep, onLive, onLoggedOut }) {
  const sending = useRef(false)
  const problem = useRef(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)
  useEffect(() => { if (failure) problem.current.focus() }, [failure])
  const latest = useRef(data)
  useEffect(() => { latest.current = data })
  const left = (gaps) => { const things = thingsToDo(gaps, latest.current.staff, latest.current.services); return things.length ? things : null }

  const seen = useRef(saves)
  useEffect(() => {
    if (seen.current === saves) return
    seen.current = saves
    let current = true
    const show = (things) => { if (current) { onMissing(things); setBusy(false) } }
    setBusy(true)
    // Cannot be read: "Go live" asks the server anyway.
    api.get('/owner/salon').then(({ setupGaps }) => show(left(setupGaps)), (err) => (err.code === 'UNAUTHENTICATED' ? onLoggedOut() : show(null)))
    return () => { current = false }
  }, [saves, onMissing, onLoggedOut])

  async function goLive() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setFailure(null)
    try {
      onLive(await api.post('/owner/salon/go-live'))
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      const things = err.code === 'SETUP_INCOMPLETE' && left(err.details.missing)
      if (things) onMissing(things)
      else setFailure(err.message)
    }
    sending.current = false
    setBusy(false)
  }
  const doIt = (thing) => (e) => (thing.sheet ? onOpen(e, thing.sheet) : onStep(thing.step))
  const first = missing?.[0]
  return (
    <>
      {missing
        ? (
          <>
            <Banner variant="warning" title={`${missing.length} thing${missing.length === 1 ? '' : 's'} left before you go live`} message="Customers would see no free times right now." />
            <RowCard>{missing.map((thing) => <SettingRow key={thing.gap} label={thing.action} text={thing.hint} onOpen={doIt(thing)} />)}</RowCard>
          </>
        )
        : (
          <>
            <Summary data={data} onStep={onStep} />
            <p className="text-caption text-text-secondary">Going live turns on your booking link. You can still change everything.</p>
          </>
        )}
      {failure && <Banner variant="error" titleRef={problem} title="Could not go live" message={failure} />}
      <Button loading={busy} loadingLabel={first ? 'Checking what is left…' : 'Going live…'} onClick={first ? doIt(first) : goLive}>{first?.action ?? 'Go live'}</Button>
      <Later />
    </>
  )
}

const WORDS = {
  1: ['Where can customers find you?'],
  2: ['What do you offer?', 'Customers see these with price and time. You can change them later.'],
  3: ['Who works here?', 'Add yourself too if you take customers.'],
  4: ['Ready to take bookings'],
  missing: ['Almost there'],
}

export function Component() {
  const { salon: { timezone }, onLoggedOut, onSalonSaved } = useOutletContext()
  const navigate = useNavigate()
  const toast = useToast()
  const { date } = useSalonClock(timezone)
  const { data, setData, error, retry } = useOwnerData('/owner/salon /owner/services /owner/staff', onLoggedOut)
  const [params, setParams] = useSearchParams()
  const heading = useRef(null)
  const addButton = useRef(null)
  const [saves, setSaves] = useState(0)
  // The button that opened the sheet can be gone: "Add your first …" becomes a list.
  const { sheet, open, close } = useSheet({ get current() { return addButton.current ?? heading.current } })

  const asked = Number(params.get('step'))
  const step = STEPS[asked - 1] ? asked : null
  // Opened without a step: to the first one with something missing. In the address, so that Back and Reload work.
  useEffect(() => { if (data && !step) setParams({ step: firstOpenStep(data) }, { replace: true }) }, [data, step, setParams])

  // A new step, something missing, or live now: from the top, with the focus on its heading.
  const live = step === 4 && Boolean(data?.salon.isLive)
  const [missing, setMissing] = useState(null)
  useEffect(() => { if (step !== 4) setMissing(null) }, [step]) // looked at again next time
  const view = data && step && (live ? 'live' : step === 4 && missing ? 'missing' : step)
  const shown = useRef(null)
  useEffect(() => {
    if (!view) return
    if (shown.current) {
      document.documentElement.scrollTop = 0
      heading.current.focus({ preventScroll: true })
    }
    shown.current = view
  }, [view])

  const goTo = (n) => { toast.close(); setParams({ step: n }) }
  const openSheet = (e, next) => { toast.close(); open(e, next) }
  /** After a save. */
  const say = (message, more) => { setSaves((n) => n + 1); toast.show({ atEnd: true, variant: 'success', message, ...more }) }
  const keepSalon = (salon) => { setData((d) => ({ ...d, salon: { ...d.salon, ...salon } })); onSalonSaved(salon) }
  function savedService(service) {
    setData((d) => ({ ...d, services: withSaved(d.services, service) }))
    if (sheet.service || !data.staff.length) return say(`${service.name} ${sheet.service ? 'saved' : 'added'}`)
    say(`${service.name} added. Now choose who does it`, { actionLabel: 'Staff', onAction: () => goTo(3) }) // the stylists were here first
  }
  const props = { onClose: close, onLoggedOut }
  return (
    <main className="mx-auto flex w-full max-w-customer flex-col">
      <header className="flex flex-col gap-3 border-b border-border-default bg-bg-surface px-4 py-3">
        <div className="flex items-center gap-1">
          <IconButton className="-ml-3" icon={ChevronLeft} label={step > 1 ? `Back to ${STEPS[step - 2]}` : 'Back to Today'} onClick={() => (step > 1 ? goTo(step - 1) : navigate('/owner'))} />
          <h1 {...(live && { ref: heading, tabIndex: -1 })} className="text-heading-h2 outline-none">{live ? "You're live!" : 'Set up your salon'}</h1>
        </div>
        {step && !live && <Stepper current={step} steps={STEPS} label="Setup progress" />}
      </header>
      <div className="flex flex-col gap-4 p-4">
        <OwnerDemoBanner />
        <LoadState data={data} error={error} what="your salon" onRetry={retry} />
        {live && (
          <>
            <Banner variant="success" title="Customers can book now" message="Send your link to your first customers." />
            <ShareLink salonName={data.salon.name} link={data.bookingLink} />
            <ButtonLink variant="ghost" to="/owner">Go to Today</ButtonLink>
          </>
        )}
        {view && !live && (
          <>
            <h2 ref={heading} tabIndex={-1} className="text-heading-h2 outline-none">{WORDS[view][0]}</h2>
            {WORDS[view][1] && <p className="text-text-secondary">{WORDS[view][1]}</p>}
            {step === 1 && <SalonStep salon={data.salon} onOpen={openSheet} onSaved={keepSalon} onNext={() => goTo(2)} onLater={() => navigate('/owner')} onLoggedOut={onLoggedOut} />}
            {step === 2 && <ServicesStep services={data.services} onOpen={openSheet} onNext={() => goTo(3)} addButton={addButton} />}
            {step === 3 && <StaffStep data={data} onOpen={openSheet} onHours={() => goTo(1)} onNext={() => goTo(4)} addButton={addButton} />}
            {step === 4 && <LiveStep data={data} saves={saves} missing={missing} onMissing={setMissing} onOpen={openSheet} onStep={goTo} onLive={(r) => keepSalon(r.salon)} onLoggedOut={onLoggedOut} />}
          </>
        )}
      </div>
      {sheet?.name === 'service' && <ServiceSheet service={sheet.service} categories={[...new Set(data.services.map((s) => s.category).filter(Boolean))]} onSaved={savedService} {...props} />}
      {sheet?.name === 'hours' && <HoursSheet salon={data.salon} today={date} onSaved={(salon, left) => { keepSalon(salon); say(`Opening hours saved${stillToDo(left)}`) }} {...props} />}
      {sheet?.name === 'staff' && (
        <StaffSheet
          person={sheet.person} services={data.services} salon={data.salon} today={date} doesAll
          onSaved={(person, left) => { setData((d) => ({ ...d, staff: withSaved(d.staff, person) })); say(`${person.name} ${sheet.person ? 'saved' : 'added'}${stillToDo(left)}`) }} {...props}
        />
      )}
    </main>
  )
}
