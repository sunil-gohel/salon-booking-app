// O8 · Add or edit a stylist. Notes: docs/figma-notes-o7-o8.md.
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatClock, formatDate } from '../lib/format.js'
import { hoursOf, weekErrors, weekOf } from '../lib/hours.js'
import { movedToast } from '../lib/today.js'
import { Banner } from './Banner.jsx'
import { BookingDrawer } from './BookingDrawer.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { FilterChip } from './FilterChip.jsx'
import { FormSheet } from './FormSheet.jsx'
import { BreakFields, DayFields } from './HoursFields.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'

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

/** Booked visits that the new hours would leave outside. Nothing is saved yet; the next Save keeps them as they are. */
function Outside({ bookings, titleRef, onOpen }) {
  const [listed, setListed] = useState(false)
  const one = bookings.length === 1
  return (
    <div className="flex flex-col gap-3">
      <Banner
        variant="warning" titleRef={titleRef}
        title={one ? '1 booking falls outside the new hours' : `${bookings.length} bookings fall outside the new hours`}
        message={one ? 'It stays booked. Open it to move or cancel before saving.' : 'They stay booked. Open them to move or cancel before saving.'}
      />
      {!listed && <Button variant="secondary" onClick={(e) => (one ? onOpen(bookings[0].id, e.currentTarget) : setListed(true))}>{one ? 'Open 1 booking' : `Open ${bookings.length} bookings`}</Button>}
      {listed && bookings.map((b, i) => (
        <Button key={b.id} variant="secondary" autoFocus={i === 0} onClick={(e) => onOpen(b.id, e.currentTarget)}>{`${b.customer} · ${formatDate(b.date)}, ${formatClock(b.time)}`}</Button>
      ))}
    </div>
  )
}

/**
 * @param {object} [person]  the stylist; without: a new one
 * @param {object[]} services  all of the salon  @param {object} salon  openingHours
 * @param {string} today  the salon's date
 * @param {(person: object, outside: number) => void} onSaved  outside: bookings left outside the new hours
 */
export function StaffSheet({ person, services, salon, today, onSaved, onClose, onLoggedOut }) {
  const id = useId()
  const dialog = useRef(null)
  const nameField = useRef(null)
  const leaveButton = useRef(null)
  const warnedAt = useRef(0)
  const dateField = useRef(null)
  const outsideTitle = useRef(null)
  const noteTitle = useRef(null)
  const sending = useRef(false)
  const drawerOpener = useRef(null)
  const drawerChanged = useRef(false)
  const [first] = useState(() => ({
    name: person?.name ?? '', role: person?.role ?? '', serviceIds: person?.serviceIds ?? [], week: weekOf(salon, person), leaves: person?.leaves ?? [],
  }))
  const [form, setForm] = useState(first)
  const [picking, setPicking] = useState(false) // the date field is open
  const [date, setDate] = useState('') // in the field, not added yet
  const [dateError, setDateError] = useState(null)
  const [checked, setChecked] = useState(false) // mistakes show after the first try to save
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const [outside, setOutside] = useState(null)
  const [note, setNote] = useState(null) // what happened to one of them
  const [openId, setOpenId] = useState(null)

  // The Banner exists only after the next render.
  useEffect(() => { if (outside) (outside.length ? outsideTitle : noteTitle).current?.focus() }, [outside])

  // Other hours, another list: the next Save looks again.
  const change = (patch) => { setForm((f) => ({ ...f, ...patch })); if (patch.week || patch.leaves) { setOutside(null); setNote(null) } }
  const nameError = checked && !form.name.trim() && 'Enter a name'
  const hoursErrors = checked ? weekErrors(form.week) : {}
  const upcoming = form.leaves.filter((l) => l.date >= today).sort((a, b) => a.date.localeCompare(b.date))

  /** The leaves with the date from the field, or null if that is not possible. */
  function leavesWithDate() {
    if (!date) return form.leaves
    if (date < today) return null
    return form.leaves.some((l) => l.date === date) ? form.leaves : [...form.leaves, { date }]
  }
  function failDate(message) { setDateError(message); dateField.current.focus() }
  function addLeave() {
    if (!date) return failDate('Choose a date')
    const leaves = leavesWithDate()
    if (!leaves) return failDate('Choose today or a later date')
    change({ leaves })
    setDate('')
    setPicking(false)
    setTimeout(() => leaveButton.current?.focus())
  }

  async function save() {
    // A double tap on Save is not a yes to a warning that has only just appeared.
    if (sending.current || Date.now() - warnedAt.current < DOUBLE_TAP_MS) return
    setChecked(true)
    setFailure(null)
    setNote(null)
    const leaves = leavesWithDate() // also a date that was chosen but not added
    if (!leaves) setDateError('Choose today or a later date')
    const wrongHours = Object.keys(weekErrors(form.week)).length > 0
    if (!form.name.trim()) return nameField.current.focus()
    if (wrongHours) return setTimeout(() => dialog.current.querySelector('[aria-invalid]')?.focus())
    if (!leaves) return dateField.current.focus()
    if (date) { setForm((f) => ({ ...f, leaves })); setDate(''); setPicking(false) }

    sending.current = true
    setBusy(true)
    const body = { name: form.name.trim(), role: form.role.trim(), serviceIds: form.serviceIds, ...hoursOf(form.week), leaves }
    try {
      const r = person
        ? await api.patch(`/owner/staff/${person.id}`, { ...body, ...(outside && { acceptOutside: outside.map((b) => b.id) }) })
        : await api.post('/owner/staff', body)
      dialog.current?.close() // first: a toast under an open dialog is neither seen nor heard
      onSaved(r.staff, outside?.length ?? 0)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      if (err.code === 'BOOKINGS_OUTSIDE_HOURS') {
        warnedAt.current = Date.now()
        setOutside(err.details.bookings)
      } else setFailure({ title: `Could not save ${form.name.trim()}`, message: err.message })
    }
  }

  const openBooking = (bookingId, button) => { drawerOpener.current = button; drawerChanged.current = false; setNote(null); setOpenId(bookingId) }
  async function closeDrawer() {
    const bookingId = openId
    setOpenId(null)
    setTimeout(() => (drawerOpener.current?.isConnected ? drawerOpener.current : outsideTitle.current ?? noteTitle.current)?.focus())
    if (!drawerChanged.current) return
    try {
      const { booking: b } = await api.get(`/owner/bookings/${bookingId}`)
      const still = (x) => ['booked', 'waiting'].includes(b.status) && b.staffId === person.id && b.date === x.date && b.time === x.time
      const rest = outside.filter((x) => x.id !== bookingId || still(x))
      setOutside(rest)
      if (!rest.length) setNote((n) => n ?? { message: 'No booking is outside the new hours now' })
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') onLoggedOut() // else it stays on the list; Save looks again anyway
    }
  }

  const left = outside?.length ?? 0
  return (
    <>
      <FormSheet
        ref={dialog} title={person ? `Edit ${person.name}` : 'Add stylist'} dirty={Boolean(date) || JSON.stringify(form) !== JSON.stringify(first)}
        busy={busy} failure={failure} saveLabel={person ? 'Save changes' : 'Add stylist'} onSave={save} onClose={onClose}
      >
        <div className="flex flex-col gap-4">
          <Input ref={nameField} label="Name" autoComplete="off" maxLength={60} value={form.name} error={nameError} onChange={(e) => change({ name: e.target.value })} />
          <Input label="Role" placeholder="e.g. Hair & colour" autoComplete="off" maxLength={60} value={form.role} onChange={(e) => change({ role: e.target.value })} />
        </div>
        <Part id={`${id}-skills`} title={`Services ${form.name.trim() || 'this stylist'} does`}>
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
          <DayFields week={form.week} errors={hoursErrors} salon={salon} onChange={(week) => change({ week })} />
        </Part>
        <Part id={`${id}-break`} title="Break">
          <BreakFields week={form.week} errors={hoursErrors} onChange={(week) => change({ week })} />
        </Part>
        <Part id={`${id}-leave`} title="Leave">
          {upcoming.length > 0 && (
            <ul className="flex flex-col">
              {upcoming.map((l) => (
                <li key={l.date} className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 rounded-full bg-status-warning-subtle px-2 py-1 text-caption break-words">{[formatDate(l.date), l.reason].filter(Boolean).join(' · ')}</span>
                  <IconButton icon={X} label={`Remove leave on ${formatDate(l.date)}`} onClick={() => { change({ leaves: form.leaves.filter((x) => x.date !== l.date) }); (leaveButton.current ?? dateField.current).focus() }} />
                </li>
              ))}
            </ul>
          )}
          {picking && <Input ref={dateField} autoFocus type="date" label="Day off" min={today} value={date} error={dateError} onChange={(e) => { setDate(e.target.value); setDateError(null); setOutside(null) }} />}
          {picking
            ? <Button variant="secondary" onClick={addLeave}>Add leave</Button>
            : <Button ref={leaveButton} variant="ghost" onClick={() => setPicking(true)}>Add a leave day</Button>}
        </Part>
        {note && (
          <div className="flex flex-col gap-1">
            <Banner variant="success" title={note.message} titleRef={noteTitle} />
            {note.actionHref && <ButtonLink variant="ghost" href={note.actionHref} className="self-start">{note.actionLabel}</ButtonLink>}
          </div>
        )}
        {left > 0 && <Outside bookings={outside} titleRef={outsideTitle} onOpen={openBooking} />}
      </FormSheet>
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
