// O2 · Set up your salon, in 4 steps. Every sheet saves right away, so nothing is lost when the owner stops half-way.
// Notes: docs/figma-notes-o2-o9-o10.md.
import { ChevronLeft, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { EmptyBox, LoadState, useSheet } from '../components/OwnerParts.jsx'
import { ServiceSheet } from '../components/ServiceSheet.jsx'
import { HoursSheet, SalonSheet } from '../components/SettingsSheets.jsx'
import { SettingRow } from '../components/SettingRow.jsx'
import { SetupToDo } from '../components/SetupToDo.jsx'
import { ShareLink } from '../components/ShareLink.jsx'
import { StaffCard } from '../components/StaffCard.jsx'
import { StaffSheet } from '../components/StaffSheet.jsx'
import { Stepper } from '../components/Stepper.jsx'
import { useToast } from '../components/Toast.jsx'
import { stillToDo } from '../components/useBookingsToCheck.jsx'
import { api } from '../lib/api.js'
import { formatPaise, formatPhone } from '../lib/format.js'
import { closedLine, openingLines, weekLines } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'
import { addressLine } from '../lib/settings.js'

const STEPS = ['Salon', 'Services', 'Staff & hours', 'Share link']

const isOpen = (salon) => salon.openingHours.some((h) => !h.closed)
const canBeBooked = (services) => (s) => s.isActive && s.weeklyHours.length > 0 && services.some((x) => x.isActive && s.serviceIds.includes(x.id))
/** Is there enough to go on? Only for the button; whether the salon can go live is for the server to say. */
const isDone = ({ salon, services, staff }) => [
  Boolean(salon.phone),
  services.some((s) => s.isActive),
  isOpen(salon) && staff.some(canBeBooked(services)),
  salon.isLive,
]
/** Where to go on: the first step with something missing. The phone number is no gap for the API, but customers need it. */
function firstOpenStep({ salon, setupGaps: gaps }) {
  if (!gaps.length) return 4
  if (!salon.phone) return 1
  return gaps.includes('services') ? 2 : 3
}

function SalonStep({ salon, onOpen }) {
  return salon.phone
    ? <SettingRow label={salon.name} lines={[formatPhone(salon.phone), addressLine(salon.address) || 'No address yet']} onOpen={(e) => onOpen(e, { name: 'salon' })} />
    : (
      <EmptyBox heading="h3" title={salon.name} text="Add your phone number and address, so customers can call and find you.">
        <Button icon={Plus} onClick={(e) => onOpen(e, { name: 'salon' })}>Add phone and address</Button>
      </EmptyBox>
    )
}

function ServicesStep({ services, onOpen, addButton }) {
  if (!services.length) {
    return (
      <EmptyBox heading="h3" title="No services yet" text="Start with the ones you do most. You can add more at any time.">
        <Button icon={Plus} onClick={(e) => onOpen(e, { name: 'service' })}>Add your first service</Button>
      </EmptyBox>
    )
  }
  return (
    <>
      <ul className="flex flex-col gap-3">
        {services.map((s) => (
          <li key={s.id}><SettingRow label={s.name} lines={[`${s.durationMin} min · ${formatPaise(s.pricePaise)}${s.isActive ? '' : ' · Hidden online'}`]} onOpen={(e) => onOpen(e, { name: 'service', service: s })} /></li>
        ))}
      </ul>
      <Button ref={addButton} variant="secondary" icon={Plus} onClick={(e) => onOpen(e, { name: 'service' })}>Add another service</Button>
    </>
  )
}

function StaffStep({ data: { salon, services, staff }, today, onOpen, addButton }) {
  const set = salon.openingHours.length > 0
  const working = staff.filter((s) => s.isActive)
  const bookable = canBeBooked(services)
  return (
    <>
      <section aria-labelledby="hours" className="flex flex-col gap-3">
        <h3 id="hours" className="text-body-strong">Opening hours</h3>
        {set
          ? <SettingRow label="Weekly hours" lines={[...openingLines(salon), closedLine(salon, today)]} onOpen={(e) => onOpen(e, { name: 'hours' })} />
          : (
            <EmptyBox heading="h4" title="When are you open?" text="Set this first: a new stylist starts with the same hours.">
              <Button icon={Plus} onClick={(e) => onOpen(e, { name: 'hours' })}>Set opening hours</Button>
            </EmptyBox>
          )}
      </section>
      {set && (
        <section aria-labelledby="stylists" className="flex flex-col gap-3">
          <h3 id="stylists" className="text-body-strong">Stylists</h3>
          {!working.length && (
            <EmptyBox heading="h4" title="No stylists yet" text="Customers book the time of a stylist. Add yourself if you work alone.">
              <Button icon={Plus} onClick={(e) => onOpen(e, { name: 'staff' })}>Add your first stylist</Button>
            </EmptyBox>
          )}
          {working.length > 0 && (
            <>
              <ul className="flex flex-col gap-3">
                {working.map((s) => (
                  <StaffCard key={s.id} person={s} heading="h4" onEdit={(e) => onOpen(e, { name: 'staff', person: s })}>
                    {weekLines(s, salon).map((line) => <p key={line} className="text-caption text-text-secondary">{line}</p>)}
                    {!bookable(s) && <p className="text-caption text-status-warning">Cannot be booked yet. Edit to choose hours and services.</p>}
                  </StaffCard>
                ))}
              </ul>
              <Button ref={addButton} variant="secondary" icon={Plus} onClick={(e) => onOpen(e, { name: 'staff' })}>Add another stylist</Button>
            </>
          )}
        </section>
      )}
    </>
  )
}

/** The last step. The server decides if everything is there (409 SETUP_INCOMPLETE). */
function LiveStep({ data, onLive, onLoggedOut }) {
  const sending = useRef(false)
  const problem = useRef(null)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(null)
  const [failure, setFailure] = useState(null)
  useEffect(() => { if (missing || failure) problem.current?.focus() }, [missing, failure])
  async function goLive() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setMissing(null)
    setFailure(null)
    try {
      onLive(await api.post('/owner/salon/go-live'))
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      if (err.code === 'SETUP_INCOMPLETE') setMissing(err.details.missing)
      else setFailure(err.message)
    }
    sending.current = false
    setBusy(false)
  }
  if (data.salon.isLive) return <ShareLink salonName={data.salon.name} link={data.bookingLink} />
  return (
    <>
      {missing && (
        <div className="flex flex-col gap-1">
          <Banner variant="warning" titleRef={problem} title="Almost there" message="Customers can book once this is done:" />
          <SetupToDo gaps={missing} />
        </div>
      )}
      {failure && <Banner variant="error" titleRef={problem} title="Could not go live" message={failure} />}
      <Button loading={busy} loadingLabel="Going live…" onClick={goLive}>Go live</Button>
    </>
  )
}

const WORDS = {
  1: ['Your salon', 'Customers see this on your booking page.'],
  2: ['Add your services', 'Customers see these prices before booking.'],
  3: ['Staff & hours', 'These decide which times customers can book.'],
  4: ['Go live', 'After this, customers can book from your link. You can still change everything.'],
  live: ['You are live', 'Customers can book now. Share your link with them.'],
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
  // The button that opened the sheet can be gone: "Add your first …" becomes a list.
  const { sheet, open, close } = useSheet({ get current() { return addButton.current ?? heading.current } })

  const asked = Number(params.get('step'))
  const step = STEPS[asked - 1] ? asked : null
  // Opened without a step: to the first one with something missing. In the address, so that Back and Reload work.
  useEffect(() => { if (data && !step) setParams({ step: firstOpenStep(data) }, { replace: true }) }, [data, step, setParams])

  // A new step, or live now: from the top, with the focus on its heading.
  const live = step === 4 && Boolean(data?.salon.isLive)
  const view = data && step && (live ? 'live' : step)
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
  const say = (message, more) => toast.show({ atEnd: true, variant: 'success', message, ...more })
  const keepSalon = (salon) => { setData((d) => ({ ...d, salon: { ...d.salon, ...salon } })); onSalonSaved(salon) }
  function savedService(service) {
    setData((d) => ({ ...d, services: withSaved(d.services, service) }))
    if (sheet.service || !data.staff.length) return say(`${service.name} ${sheet.service ? 'saved' : 'added'}`)
    say(`${service.name} added. Now choose who does it`, { actionLabel: 'Staff', onAction: () => goTo(3) }) // the stylists were here first
  }
  const props = { onClose: close, onLoggedOut }
  const done = view && isDone(data)[step - 1]
  return (
    <main className="mx-auto flex w-full max-w-customer flex-col">
      <header className="flex flex-col gap-3 border-b border-border-default bg-bg-surface px-4 py-3">
        <div className="flex items-center gap-1">
          <IconButton className="-ml-3" icon={ChevronLeft} label={step > 1 ? `Back to ${STEPS[step - 2]}` : 'Back to Today'} onClick={() => (step > 1 ? goTo(step - 1) : navigate('/owner'))} />
          <h1 className="text-heading-h3">Set up your salon</h1>
        </div>
        {step && <Stepper current={step} steps={STEPS} label="Setup progress" />}
      </header>
      <div className="flex flex-col gap-4 p-4">
        <LoadState data={data} error={error} what="your salon" onRetry={retry} />
        {view && (
          <>
            <div className="flex flex-col gap-1">
              <h2 ref={heading} tabIndex={-1} className="text-heading-h2 outline-none">{WORDS[view][0]}</h2>
              <p className="text-text-secondary">{WORDS[view][1]}</p>
            </div>
            {step === 1 && <SalonStep salon={data.salon} onOpen={openSheet} />}
            {step === 2 && <ServicesStep services={data.services} onOpen={openSheet} addButton={addButton} />}
            {step === 3 && <StaffStep data={data} today={date} onOpen={openSheet} addButton={addButton} />}
            {step === 4 && <LiveStep data={data} onLive={(r) => keepSalon(r.salon)} onLoggedOut={onLoggedOut} />}
            {step < 4 && <Button variant={done ? 'primary' : 'ghost'} onClick={() => goTo(step + 1)}>{done ? 'Continue' : 'Skip for now'}</Button>}
            {live ? <ButtonLink variant="secondary" to="/owner">Go to Today</ButtonLink> : <ButtonLink variant="ghost" to="/owner">Do this later</ButtonLink>}
          </>
        )}
      </div>
      {sheet?.name === 'salon' && <SalonSheet salon={data.salon} onSaved={(salon) => { keepSalon(salon); say('Salon details saved') }} {...props} />}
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
