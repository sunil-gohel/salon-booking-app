// O8 · Add or edit a stylist. Notes: docs/figma-notes-o7-o8.md.
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatDate } from '../lib/format.js'
import { breakLines, breaksOf, hoursOf, weekOf } from '../lib/hours.js'
import { movedToast } from '../lib/today.js'
import { Banner } from './Banner.jsx'
import { BookingDrawer } from './BookingDrawer.jsx'
import { BookingsToCheck } from './BookingsToCheck.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { FilterChip } from './FilterChip.jsx'
import { FormSheet } from './FormSheet.jsx'
import { DayFields } from './HoursFields.jsx'
import { BreakSheet, DaySheet, LeaveSheet } from './HoursSheets.jsx'
import { Input } from './Input.jsx'
import { Toggle } from './Toggle.jsx'

const DOUBLE_TAP_MS = 500

const Part = ({ id, title, text, children }) => (
  <section aria-labelledby={id} className="flex flex-col gap-3">
    <div className="flex flex-col gap-1">
      <h3 id={id} className="text-body-strong break-words">{title}</h3>
      {text && <p className="text-caption text-text-secondary">{text}</p>}
    </div>
    {children}
  </section>
)

// Why visits do not fit any more, by the `reason` of the API: [one booking, more of them]. Else it is about the hours.
const WHY = {
  left: (name) => [`is still with ${name}`, `are still with ${name}`],
  skill: (name) => [`needs a service ${name} no longer does`, `need a service ${name} no longer does`],
  hours: () => ['falls outside the new hours', 'fall outside the new hours'],
  mixed: (name) => ['', `do not fit ${name} any more`],
}

/** After "Back to editing": what is still to do, and the way back to the list. */
function StillToCheck({ bookings, name, titleRef, onOpen }) {
  const one = bookings.length === 1
  const kinds = [...new Set(bookings.map((b) => (WHY[b.reason] ? b.reason : 'hours')))]
  const why = WHY[kinds.length > 1 ? 'mixed' : kinds[0]](name)
  return (
    // The title gets the focus: scroll so far that the button below it can be seen too.
    <div className="flex flex-col gap-3 [&_p]:[scroll-margin-bottom:8rem]">
      <Banner
        variant="warning" titleRef={titleRef}
        title={one ? `1 booking ${why[0]}` : `${bookings.length} bookings ${why[1]}`}
        message={one ? 'It stays booked. Open it to move or cancel before saving.' : 'They stay booked. Open them to move or cancel before saving.'}
      />
      <Button variant="secondary" onClick={onOpen}>{one ? 'Open 1 booking' : `Open ${bookings.length} bookings`}</Button>
    </div>
  )
}

/**
 * @param {object} [person]  the stylist; without: a new one
 * @param {object[]} services  all of the salon  @param {object} salon  openingHours
 * @param {string} today  the salon's date
 * @param {(person: object, left: number) => void} onSaved  left: bookings that do not fit and were kept
 */
export function StaffSheet({ person, services, salon, today, onSaved, onClose, onLoggedOut }) {
  const id = useId()
  const dialog = useRef(null)
  const list = useRef(null)
  const listTitle = useRef(null)
  const nameField = useRef(null)
  const partOpener = useRef(null)
  const changedAt = useRef(0) // the last time a sheet came or went under the finger
  const needTitle = useRef(null)
  const noteTitle = useRef(null)
  const sending = useRef(false)
  const drawerOpener = useRef(null)
  const drawerChanged = useRef(false)
  const [first] = useState(() => ({
    name: person?.name ?? '', role: person?.role ?? '', serviceIds: person?.serviceIds ?? [], week: weekOf(salon, person), leaves: person?.leaves ?? [], isActive: person?.isActive ?? true,
  }))
  const [form, setForm] = useState(first)
  const [part, setPart] = useState(null) // the sheet on top: a weekday, 'break' or 'leave'
  const [checked, setChecked] = useState(false) // mistakes show after the first try to save
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const [need, setNeed] = useState(null)
  const [listed, setListed] = useState(false) // "Bookings to check" is open
  const [note, setNote] = useState(null) // what happened to one of them
  const [openId, setOpenId] = useState(null)

  // The new list, or what is left of it. All of these exist only after the next render.
  useEffect(() => { if (need) (listTitle.current ?? needTitle.current ?? noteTitle.current)?.focus() }, [need])

  // Other hours, skills …: another list. The next Save looks again.
  const change = (patch) => { setForm((f) => ({ ...f, ...patch })); if (!('name' in patch || 'role' in patch)) { setNeed(null); setNote(null) } }
  const nameError = checked && !form.name.trim() && 'Enter a name'
  const upcoming = form.leaves.filter((l) => l.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  const saveLabel = person ? 'Save changes' : 'Add stylist'

  const openPart = (next, button) => { partOpener.current = button; setPart(next) }
  function closePart() {
    changedAt.current = Date.now()
    setPart(null)
    setTimeout(() => partOpener.current.focus())
  }
  const openList = () => { changedAt.current = Date.now(); setNote(null); setListed(true) }
  function closeList() {
    changedAt.current = Date.now()
    setListed(false)
    setTimeout(() => needTitle.current?.focus())
  }

  /** @param {boolean} anyway  the owner has seen the list and keeps exactly these bookings */
  async function save(anyway) {
    // "Done" and "Cancel" of the sheets lie where Save is, "Save anyway" comes where it was: a double tap is no answer.
    if (sending.current || Date.now() - changedAt.current < DOUBLE_TAP_MS) return
    setChecked(true)
    setFailure(null)
    setNote(null)
    if (!form.name.trim()) return nameField.current.focus()

    sending.current = true
    setBusy(true)
    const body = { name: form.name.trim(), role: form.role.trim(), serviceIds: form.serviceIds, ...hoursOf(form.week), leaves: form.leaves }
    try {
      const r = person
        ? await api.patch(`/owner/staff/${person.id}`, { ...body, isActive: form.isActive, ...(anyway && { acceptBookings: need.map((b) => b.id) }) })
        : await api.post('/owner/staff', body)
      list.current?.close()
      dialog.current?.close() // first: a toast under an open dialog is neither seen nor heard
      onSaved(r.staff, anyway ? need.length : 0)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      if (err.code === 'BOOKINGS_NEED_ATTENTION') {
        changedAt.current = Date.now()
        setNeed(err.details.bookings)
        setListed(true)
        return
      }
      setListed(false)
      setFailure({ title: `Could not save ${form.name.trim()}`, message: err.message })
    }
  }

  const openBooking = (bookingId, button) => { drawerOpener.current = button; drawerChanged.current = false; setNote(null); setOpenId(bookingId) }
  async function closeDrawer() {
    const bookingId = openId
    setOpenId(null)
    setTimeout(() => (drawerOpener.current?.isConnected ? drawerOpener.current : listTitle.current ?? noteTitle.current)?.focus())
    if (!drawerChanged.current) return
    try {
      const { booking: b } = await api.get(`/owner/bookings/${bookingId}`)
      // Another time helps only if the time was the problem.
      const still = (x) => ['booked', 'waiting'].includes(b.status) && b.staffId === person.id && (['left', 'skill'].includes(x.reason) || (b.date === x.date && b.time === x.time))
      const rest = need.filter((x) => x.id !== bookingId || still(x)).map((x) => (x.id === bookingId ? { ...x, date: b.date, time: b.time, end: b.end, status: b.status } : x))
      setNeed(rest)
      if (rest.length) return
      changedAt.current = Date.now()
      setListed(false)
      setNote((n) => n ?? { message: 'No booking needs your attention now' })
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') onLoggedOut() // else it stays on the list; Save looks again anyway
    }
  }

  const left = need?.length ?? 0
  const name = form.name.trim()
  const whatHappened = note && (
    <div className="flex flex-col gap-1">
      <Banner variant="success" title={note.message} titleRef={noteTitle} />
      {note.actionHref && <ButtonLink variant="ghost" href={note.actionHref} className="self-start">{note.actionLabel}</ButtonLink>}
    </div>
  )
  return (
    <>
      <FormSheet
        ref={dialog} title={person ? `Edit ${person.name}` : 'Add stylist'} dirty={JSON.stringify(form) !== JSON.stringify(first)}
        busy={busy} failure={failure} saveLabel={saveLabel} onSave={() => save(false)} onClose={onClose}
      >
        <div className="flex flex-col gap-4">
          <Input ref={nameField} label="Name" autoComplete="off" maxLength={60} value={form.name} error={nameError} onChange={(e) => change({ name: e.target.value })} />
          <Input label="Role" placeholder="e.g. Hair & colour" autoComplete="off" maxLength={60} value={form.role} onChange={(e) => change({ role: e.target.value })} />
        </div>
        <Part id={`${id}-skills`} title={`Services ${name || 'this stylist'} does`}>
          {services.length ? (
            <div role="group" aria-labelledby={`${id}-skills`} className="flex flex-wrap gap-2">
              {services.map((s) => {
                const on = form.serviceIds.includes(s.id)
                return <FilterChip key={s.id} label={s.name} tag={s.isActive ? undefined : 'Not shown online'} selected={on} onToggle={() => change({ serviceIds: on ? form.serviceIds.filter((x) => x !== s.id) : [...form.serviceIds, s.id] })} />
              })}
            </div>
          ) : <p className="text-text-secondary">Your salon has no services yet. Add them first, then choose them here.</p>}
        </Part>
        <Part id={`${id}-hours`} title="Weekly hours" text="Tap a day to change its hours.">
          <DayFields week={form.week} salon={salon} onChange={(week) => change({ week })} onOpen={openPart} />
        </Part>
        <Part id={`${id}-break`} title="Break">
          {breakLines(form.week).map((line) => <p key={line} className="text-caption text-text-secondary">{line}</p>)}
          <Button variant="ghost" onClick={(e) => openPart('break', e.currentTarget)}>{breaksOf(form.week).length ? 'Edit break' : 'Add a break'}</Button>
        </Part>
        <Part id={`${id}-leave`} title="Leave">
          {upcoming.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {upcoming.map((l) => <li key={l.date} className="max-w-full rounded-full bg-status-warning-subtle px-2 py-1 text-caption break-words">{[formatDate(l.date), l.reason].filter(Boolean).join(' · ')}</li>)}
            </ul>
          )}
          <Button variant="ghost" onClick={(e) => openPart('leave', e.currentTarget)}>Add a leave day</Button>
        </Part>
        {person && (
          <Toggle
            label="Works here" description={`Off: customers cannot book ${person.name}. Old bookings keep the name.`}
            checked={form.isActive} onToggle={() => change({ isActive: !form.isActive })}
          />
        )}
        {!listed && whatHappened}
        {left > 0 && <StillToCheck bookings={need} name={person.name} titleRef={needTitle} onOpen={openList} />}
      </FormSheet>
      {typeof part === 'number' && (
        <DaySheet
          day={form.week.find((d) => d.day === part)} name={name} salon={salon} saveLabel={saveLabel} onClose={closePart}
          onDone={(day) => change({ week: form.week.map((d) => (d.day === part ? day : d)) })}
        />
      )}
      {part === 'break' && <BreakSheet week={form.week} name={name} onDone={(week) => change({ week })} onClose={closePart} />}
      {part === 'leave' && <LeaveSheet leaves={form.leaves} name={name} today={today} onChange={(leaves) => change({ leaves })} onClose={closePart} />}
      {listed && (
        <BookingsToCheck
          ref={list} titleRef={listTitle} bookings={need} name={person.name} note={whatHappened} busy={busy}
          onOpen={openBooking} onSaveAnyway={() => save(true)} onClose={closeList}
        />
      )}
      {openId && (
        <BookingDrawer
          id={openId} today={today} onLoggedOut={onLoggedOut} onClose={closeDrawer}
          onChanged={() => { drawerChanged.current = true }}
          onMoved={(b) => { drawerChanged.current = true; setNote(movedToast(b, today)) }}
        />
      )}
    </>
  )
}
