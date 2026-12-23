// O8 · Add or edit a stylist. Notes: docs/figma-notes-o7-o8.md.
import { useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatDate } from '../lib/format.js'
import { breakLines, breaksOf, hoursOf, weekOf } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { FilterChip } from './FilterChip.jsx'
import { FormSheet, Part } from './FormSheet.jsx'
import { DayFields } from './HoursFields.jsx'
import { BreakSheet, DaySheet, LeaveSheet, usePart } from './HoursSheets.jsx'
import { Input } from './Input.jsx'
import { Toggle } from './Toggle.jsx'
import { useBookingsToCheck } from './useBookingsToCheck.jsx'

/**
 * @param {object} [person]  the stylist; without: a new one
 * @param {object[]} services  all of the salon  @param {object} salon  openingHours
 * @param {boolean} [doesAll]  a new one starts with every service that is shown online (O2)
 * @param {string} today  the salon's date
 * @param {(person: object, left: number) => void} onSaved  left: bookings that do not fit and were kept
 */
export function StaffSheet({ person, services, salon, today, doesAll = false, onSaved, onClose, onLoggedOut }) {
  const id = useId()
  const dialog = useRef(null)
  const nameField = useRef(null)
  const sending = useRef(false)
  const [first] = useState(() => ({
    name: person?.name ?? '', role: person?.role ?? '', serviceIds: person?.serviceIds ?? (doesAll ? services.filter((s) => s.isActive).map((s) => s.id) : []), week: weekOf(salon, person), leaves: person?.leaves ?? [], isActive: person?.isActive ?? true,
  }))
  const [form, setForm] = useState(first)
  const [checked, setChecked] = useState(false) // mistakes show after the first try to save
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const check = useBookingsToCheck({
    name: person?.name, today, busy, onSaveAnyway: () => save(true), onLoggedOut,
    // Another time helps only if the time was the problem.
    still: (b, x) => b.staffId === person.id && (['left', 'skill'].includes(x.reason) || (b.date === x.date && b.time === x.time)),
  })
  const { part, openPart, closePart } = usePart(check.touched)

  // Other hours, skills …: another list. The next Save looks again.
  const change = (patch) => { setForm((f) => ({ ...f, ...patch })); if (!('name' in patch || 'role' in patch)) check.clear() }
  const nameError = checked && !form.name.trim() && 'Enter a name'
  const upcoming = form.leaves.filter((l) => l.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  const saveLabel = person ? 'Save changes' : 'Add stylist'

  /** @param {boolean} anyway  the owner has seen the list and keeps exactly these bookings */
  async function save(anyway) {
    if (sending.current || check.tooSoon()) return
    setChecked(true)
    setFailure(null)
    check.clearNote()
    if (!form.name.trim()) return nameField.current.focus()

    sending.current = true
    setBusy(true)
    const body = { name: form.name.trim(), role: form.role.trim(), serviceIds: form.serviceIds, ...hoursOf(form.week), leaves: form.leaves }
    try {
      const r = person
        ? await api.patch(`/owner/staff/${person.id}`, { ...body, isActive: form.isActive, ...(anyway && { acceptBookings: check.ids }) })
        : await api.post('/owner/staff', body)
      check.close()
      dialog.current?.close() // first: a toast under an open dialog is neither seen nor heard
      onSaved(r.staff, anyway ? check.ids.length : 0)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      if (check.asked(err)) return
      setFailure({ title: `Could not save ${form.name.trim()}`, message: err.message })
    }
  }

  const name = form.name.trim()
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
          <Button variant="ghost" onClick={(e) => openPart('leave', e.currentTarget)}>Edit leave days</Button>
        </Part>
        {person && (
          <Toggle
            label="Works here" description={`Off: customers cannot book ${person.name}. Old bookings keep the name.`}
            checked={form.isActive} onToggle={() => change({ isActive: !form.isActive })}
          />
        )}
        {check.inForm}
      </FormSheet>
      {typeof part === 'number' && (
        <DaySheet
          day={form.week.find((d) => d.day === part)} name={name} salon={salon} saveLabel={saveLabel} onClose={closePart}
          onDone={(day) => change({ week: form.week.map((d) => (d.day === part ? day : d)) })}
        />
      )}
      {part === 'break' && <BreakSheet week={form.week} name={name} onDone={(week) => change({ week })} onClose={closePart} />}
      {part === 'leave' && <LeaveSheet leaves={form.leaves} name={name} today={today} onChange={(leaves) => change({ leaves })} onClose={closePart} />}
      {check.onTop}
    </>
  )
}
