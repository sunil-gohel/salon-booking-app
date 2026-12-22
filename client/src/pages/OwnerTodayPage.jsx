// O3 · Today. Notes: docs/figma-notes-o1-o3.md. Below 768 one list, from 768 a column per stylist.
import { Calendar, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutletContext } from 'react-router'
import { AccountMenu } from '../components/AccountMenu.jsx'
import { Banner } from '../components/Banner.jsx'
import { BookingCard, bookingCardId } from '../components/BookingCard.jsx'
import { BookingDrawer } from '../components/BookingDrawer.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { StatCard } from '../components/StatCard.jsx'
import { useToast } from '../components/Toast.jsx'
import { WalkInSheet } from '../components/WalkInSheet.jsx'
import { api } from '../lib/api.js'
import { formatClock, formatDate, formatLongDate, formatPaise, joinWords } from '../lib/format.js'
import { useSalonClock } from '../lib/owner.js'
import { allBookings, dayAndClock, groupBookings, useToday } from '../lib/today.js'
import { Bone } from './WithSalon.jsx'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const firstName = (name) => name.split(' ')[0]

function LiveStatus({ live, failed }) {
  if (live === null && !failed) return null // still connecting for the first time
  const ok = live && !failed
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 text-caption ${ok ? 'text-status-success' : 'text-status-warning'}`}>
      <span aria-hidden="true" className={`rounded-full p-1 ${ok ? 'bg-status-success' : 'bg-status-warning'}`} />
      {ok ? 'Live' : 'Reconnecting…'}
    </span>
  )
}

function Stats({ data, bookings, clock, wide }) {
  const of = (status) => bookings.filter((b) => b.status === status)
  const waiting = of('waiting'), inChair = of('in_chair')
  const toCheckOut = inChair.filter((b) => b.end <= clock) // counted here, so it is right between two answers too
  const due = bookings.filter((b) => !['completed', 'no_show'].includes(b.status)).reduce((sum, b) => sum + b.dueAtSalonPaise, 0)
  return (
    <dl className={wide ? 'grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4' : 'grid grid-cols-2 gap-3'}>
      <StatCard label="Booked" value={data.stats.booked} hint={`${of('booked').length} still to come`} />
      <StatCard label="In chair" value={inChair.length} hint={[...new Set(inChair.map((b) => b.staffName))].join(', ') || 'Nobody right now'} />
      <StatCard label="Waiting" value={waiting.length} hint={waiting.length === 1 ? `${firstName(waiting[0].customer)} · since ${formatClock(waiting[0].waitingSince).slice(0, -3)}` : waiting.map((b) => firstName(b.customer)).join(', ') || 'Nobody right now'} />
      {wide && <StatCard label="To check out" value={toCheckOut.length} hint={toCheckOut.map((b) => `${firstName(b.customer)} · ${formatPaise(b.dueAtSalonPaise)}`).join(', ') || 'Nobody right now'} />}
      <StatCard tone="brand" label="Taken today" value={formatPaise(data.stats.takenPaise)} hint={due ? `${formatPaise(due)} to collect` : 'Nothing to collect'} />
    </dl>
  )
}

/** One reason and one action per gap, in the order of the setup. */
function gapsToShow(gaps, staff) {
  const active = staff?.filter((s) => s.isActive)
  const noHours = active?.find((s) => !s.weeklyHours.length)
  const stylist = !active?.length ? ['you have no stylist yet', 'Add a stylist']
    : noHours ? [`${noHours.name} has no working hours`, `Add hours for ${noHours.name}`]
      : ["no stylist's hours and services fit your opening hours", 'Check your stylists']
  return [
    gaps.includes('openingHours') && ['your salon has no opening hours', 'Set opening hours', '/owner/settings'],
    gaps.includes('services') && ['no service is shown online', 'Show a service online', '/owner/services'],
    gaps.includes('staff') && staff && [...stylist, '/owner/staff'],
  ].filter(Boolean)
}

function SetupWarning({ onLoggedOut }) {
  const [setup, setSetup] = useState(null)
  useEffect(() => {
    let current = true
    async function look() {
      const { setupGaps: gaps } = await api.get('/owner/salon')
      const staff = gaps.includes('staff') ? (await api.get('/owner/staff')).staff : undefined // to name the stylist
      if (current) setSetup(gapsToShow(gaps, staff))
    }
    // Only a hint: if it cannot be read, the day itself is what counts.
    look().catch((err) => { if (current && err.code === 'UNAUTHENTICATED') onLoggedOut() })
    return () => { current = false }
  }, [onLoggedOut])
  if (!setup?.length) return null
  const why = joinWords(setup.map(([reason]) => reason), 'and')
  return (
    <div className="flex flex-col gap-1">
      <Banner variant="warning" title="Customers can't book right now" message={`${why[0].toUpperCase()}${why.slice(1)}, so your booking link shows no times.`} />
      {setup.map(([, action, to]) => <ButtonLink key={to} variant="ghost" to={to} className="self-start">{action}</ButtonLink>)}
    </div>
  )
}

const REFUNDS_SHOWN = 3
function RefundWarning({ refunds, onOpen }) {
  if (!refunds.length) return null
  const [first] = refunds
  const one = refunds.length === 1
  return (
    <div className="flex flex-col gap-1">
      <Banner
        variant="warning"
        title={one ? '1 refund needs attention' : `${refunds.length} refunds need attention`}
        message={one ? `Automatic refund of ${formatPaise(first.amountPaise)} to ${first.customer} failed ${first.tries} times.` : 'The automatic refunds failed. Open a booking to try again.'}
      />
      {refunds.slice(0, REFUNDS_SHOWN).map((r) => (
        <Button key={r.bookingId} variant="ghost" className="self-start" onClick={() => onOpen(r.bookingId)}>{one ? 'Open booking' : `Open booking · ${r.customer}`}</Button>
      ))}
    </div>
  )
}

function Group({ title, bookings, onOpen, empty }) {
  if (!bookings.length && !empty) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-body-strong text-text-secondary">{title}</h2>
      {bookings.length ? (
        <ul className="flex flex-col gap-3">{bookings.map((b) => <li key={b.id}><BookingCard booking={b} staffName={b.staffName} onOpen={() => onOpen(b.id)} /></li>)}</ul>
      ) : <p className="text-text-secondary">{empty}</p>}
    </section>
  )
}

function Column({ person, clock, onOpen }) {
  const { name, role, breaks, bookings } = person
  const busy = bookings.find((b) => b.status === 'in_chair') ?? bookings.find((b) => ['booked', 'waiting'].includes(b.status) && b.time <= clock && clock < b.end)
  const next = breaks.find((b) => b.end > clock)
  const doing = busy ? `busy till ${formatClock(busy.end)}` : next && `break ${formatClock(next.start)} – ${formatClock(next.end)}`
  const rows = [...bookings, ...breaks.map((b) => ({ ...b, time: b.start, isBreak: true }))].sort((a, b) => a.time.localeCompare(b.time))
  return (
    <section aria-labelledby={`staff-${person.id}`} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border-default bg-bg-surface p-4">
      <div>
        <h2 id={`staff-${person.id}`} className="text-heading-h3">{name}</h2>
        <p className="text-caption text-text-secondary">{[role, doing].filter(Boolean).join(' · ')}</p>
      </div>
      {!bookings.length && <p className="text-text-secondary">No bookings yet</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((b) => (
          <li key={b.id ?? `break ${b.start}`}>
            {b.isBreak
              ? <p className="rounded-md border border-dashed border-border-strong bg-bg-subtle px-4 py-2 text-caption text-text-secondary">{`Break · ${formatClock(b.start)} – ${formatClock(b.end)}`}</p>
              : <BookingCard booking={b} onOpen={() => onOpen(b.id)} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Component() {
  const { salon, email, wide, onLoggedOut } = useOutletContext()
  const toast = useToast()
  const { date, clock } = useSalonClock(salon.timezone)
  const [openId, setOpenId] = useState(null)
  const [said, setSaid] = useState('')
  const heading = useRef(null)
  const [walkIn, setWalkIn] = useState(false)
  const opener = useRef(null)
  const own = useRef({ ids: new Set(), toast: null }) // added or moved here: gets its own toast, not "New booking"
  const waiting = useRef([]) // bookings to tell about: a toast under an open sheet is neither seen nor heard
  const sheetOpen = useRef(false)

  const onSheetOpen = useCallback(() => { sheetOpen.current = true }, [])
  function onSheetClosed() {
    sheetOpen.current = false
    tell([])
  }
  const open = useCallback((id) => { onSheetOpen(); setOpenId(id) }, [onSheetOpen])
  /** New bookings → one toast, now or when the sheet is closed. */
  function tell(bookings) {
    waiting.current.push(...bookings)
    if (sheetOpen.current) return
    const others = waiting.current.filter((b) => !own.current.ids.has(b.id))
    const { toast: mine } = own.current
    const [b] = others
    waiting.current = []
    if (mine) {
      own.current.toast = null
      const more = others.length ? ` · ${plural(others.length, 'more new booking')}` : ''
      toast.show({ atEnd: true, variant: 'success', ...mine, message: `${mine.message}${more}` })
    } else if (others.length > 1) toast.show({ atEnd: true, message: `${others.length} new bookings` })
    else if (b) {
      const day = b.date ? `${formatDate(b.date)}, ` : '' // only when it is not on this page
      const who = b.staffName ? ` with ${b.staffName}` : ''
      toast.show({ atEnd: true, message: `New booking · ${b.customer} · ${day}${formatClock(b.time)}${who}`, actionLabel: 'View', onAction: () => open(b.id) })
    }
  }
  const { data, error, live, load } = useToday({
    onLoggedOut,
    onChanges({ created, changed }) {
      if (changed.length) setSaid(changed.join('. '))
      if (created.length) tell(created)
    },
    onOtherDay: (b) => tell([b]),
  })

  // Midnight: a page left open must not keep showing yesterday.
  const firstDate = useRef(date)
  useEffect(() => {
    if (firstDate.current !== date) { firstDate.current = date; load() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])

  function closeDrawer() {
    const id = openId
    setOpenId(null)
    // The card may have moved to another group meanwhile, so the browser's own way back is not enough.
    setTimeout(() => (document.getElementById(bookingCardId(id)) ?? heading.current)?.focus())
    onSheetClosed()
  }

  const openWalkIn = (e) => { opener.current = e.currentTarget; onSheetOpen(); setWalkIn(true) }
  function closeWalkIn() {
    setWalkIn(false)
    opener.current?.focus()
    onSheetClosed()
  }
  /** The owner did this: told once the sheet is closed, or now if it was closed while sending. */
  function tellOwn(booking, ownToast) {
    own.current.ids.add(booking.id)
    own.current.toast = ownToast
    load()
    tell([])
  }
  /** The customer got an email. Without an address only the owner can tell them: said until dismissed. */
  function tellMoved(b) {
    const message = `Moved to ${dayAndClock(b.date, b.time, day)} with ${b.staffName}`
    const { name, phone, email: hasEmail } = b.customer
    tellOwn(b, hasEmail || !phone ? { message } : { message: `${message}. No email sent, please call ${name}`, actionLabel: 'Call', actionHref: `tel:${phone}`, stays: true })
  }

  const day = data?.date ?? date
  const bookings = data ? allBookings(data) : []
  const groups = groupBookings(bookings, clock)
  const opened = bookings.find((b) => b.id === openId)
  // Who is free changes with every booking, and with every quarter of an hour (the next start).
  const [h, m] = clock.split(':')
  const dayVersion = [h * 4 + Math.ceil(m / 15), ...bookings.map((b) => `${b.id} ${b.status} ${b.time} ${b.end} ${b.staffName}`)].join()
  const addWalkIn = <Button icon={Plus} onClick={openWalkIn}>Add walk-in</Button>
  const subtitle = wide
    ? [formatClock(clock), ...(data ? [plural(bookings.length, 'booking'), plural(data.staff.length, 'stylist')] : [])]
    : [salon.name, formatClock(clock)]
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <header className={wide ? 'flex flex-wrap items-center justify-between gap-4' : 'flex flex-col gap-3 border-b border-border-default bg-bg-surface p-4'}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 ref={heading} tabIndex={-1} className="rounded-sm text-heading-h1 outline-border-focus focused:outline-width-strong focused:outline-offset-2">{`Today · ${wide ? formatLongDate(day) : formatDate(day)}`}</h1>
            <p className="flex flex-wrap items-center gap-x-3 text-caption text-text-secondary"><span>{subtitle.join(' · ')}</span><LiveStatus live={live} failed={Boolean(error)} /></p>
          </div>
          {!wide && <AccountMenu salonName={salon.name} email={email} onOpen={onSheetOpen} onClose={onSheetClosed} />}
        </div>
        {wide ? <div className="flex flex-wrap gap-3"><Button variant="secondary" icon={Calendar} onClick={openWalkIn}>New booking</Button>{addWalkIn}</div> : addWalkIn}
      </header>
      <p role="status" aria-live="polite" className="sr-only">{said || (!data && !error ? 'Loading…' : '')}</p>
      <div className={`flex flex-col ${wide ? 'gap-6' : 'gap-4 p-4'}`}>
        <SetupWarning onLoggedOut={onLoggedOut} />
        {!data && error && (
          <>
            <Banner variant="error" title="Could not load today's bookings" message={error.message} />
            <Button variant="secondary" className="self-start" onClick={load}>Retry</Button>
          </>
        )}
        {!data && !error && <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-16" /><Bone className="h-16" /><Bone className="h-16" /></div>}
        {data && (
          <>
            <Stats data={data} bookings={bookings} clock={clock} wide={wide} />
            <RefundWarning refunds={data.refunds} onOpen={open} />
            {wide ? (
              <div className="grid items-start gap-6 grid-cols-[repeat(auto-fit,minmax(min(17.5rem,100%),1fr))]">
                {data.staff.map((s) => <Column key={s.id} person={s} clock={clock} onOpen={open} />)}
              </div>
            ) : (
              <>
                <Group title="Now" bookings={groups.now} empty="Nobody is waiting or in the chair." onOpen={open} />
                <Group title="Later today" bookings={groups.later} empty="No more bookings today." onOpen={open} />
                <Group title="Done" bookings={groups.done} onOpen={open} />
              </>
            )}
          </>
        )}
      </div>
      {walkIn && <WalkInSheet version={dayVersion} onAdded={(b) => tellOwn(b, { message: `Walk-in added for ${b.staffName}` })} onClose={closeWalkIn} onLoggedOut={onLoggedOut} />}
      {openId && <BookingDrawer key={openId} id={openId} version={opened && `${opened.status} ${opened.time} ${opened.staffName}`} today={day} onChanged={load} onMoved={tellMoved} onClose={closeDrawer} onLoggedOut={onLoggedOut} />}
    </main>
  )
}
