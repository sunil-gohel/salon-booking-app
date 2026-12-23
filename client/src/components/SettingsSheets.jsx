// O9 · the sheets of Salon settings; O2 uses SalonSheet and HoursSheet as well. Notes: docs/figma-notes-o2-o9-o10.md.
import { useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { mobileDigits } from '../lib/customer.js'
import { paiseToRupees, rupeesToPaise } from '../lib/format.js'
import { openingHoursOf, salonWeek } from '../lib/hours.js'
import { CANCEL_HOURS, cancelText, choicesWith, WINDOW_DAYS, windowText } from '../lib/settings.js'
import { FormSheet } from './FormSheet.jsx'
import { DayFields } from './HoursFields.jsx'
import { DaySheet, useDays, usePart } from './HoursSheets.jsx'
import { Input } from './Input.jsx'
import { Select } from './Select.jsx'
import { Toggle } from './Toggle.jsx'
import { useBookingsToCheck } from './useBookingsToCheck.jsx'

/**
 * Sends a change of the salon, once at a time.
 * @param {string} what  "the opening hours", for the message if it fails
 * @param {() => void} close  closes the sheet: a toast under an open dialog is neither seen nor heard
 * @param {(err: Error) => boolean} [asked]  true: the server wants an answer first, that is no failure
 */
function useSave({ what, close, asked, onSaved, onLoggedOut }) {
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)
  async function send(body) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setFailure(null)
    try {
      const { salon } = await api.patch('/owner/salon', body)
      close()
      onSaved(salon, body.acceptBookings?.length ?? 0)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      if (!asked?.(err)) setFailure({ title: `Could not save ${what}`, message: err.message })
    }
  }
  return { busy, failure, send }
}

/** Name, phone and address. The booking link stays: it is in shared messages and on printed posters. */
export function SalonSheet({ salon, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const fields = useRef({})
  const [first] = useState(() => ({
    name: salon.name, phone: mobileDigits(salon.phone ?? '') ?? salon.phone ?? '',
    line: salon.address?.line ?? '', area: salon.address?.area ?? '', city: salon.address?.city ?? '',
  }))
  const [form, setForm] = useState(first)
  const [checked, setChecked] = useState(false)
  const { busy, failure, send } = useSave({ what: 'your salon', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  const wrong = { name: !form.name.trim() && 'Enter the name of your salon', phone: !mobileDigits(form.phone) && 'Enter a 10-digit phone number' }
  const field = (key) => ({
    value: form[key], error: checked && wrong[key], ref: (el) => { fields.current[key] = el },
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  })
  function save() {
    setChecked(true)
    const bad = Object.keys(wrong).find((key) => wrong[key])
    if (bad) return fields.current[bad].focus()
    const { name, phone, line, area, city } = form
    send({ name: name.trim(), phone: `+91${mobileDigits(phone)}`, address: { line: line.trim(), area: area.trim(), city: city.trim() } })
  }
  return (
    <FormSheet ref={dialog} title="Salon details" dirty={JSON.stringify(form) !== JSON.stringify(first)} busy={busy} failure={failure} onSave={save} onClose={onClose}>
      <Input label="Salon name" maxLength={80} autoComplete="organization" helperText="Your booking link stays the same, so shared links and QR codes keep working" {...field('name')} />
      <Input label="Phone" prefix="+91" type="tel" inputMode="tel" autoComplete="tel-national" helperText="Customers call this number" {...field('phone')} />
      <Input label="Shop and street" maxLength={120} autoComplete="address-line1" {...field('line')} />
      <Input label="Area" maxLength={120} autoComplete="address-level3" {...field('area')} />
      <Input label="City" maxLength={120} autoComplete="address-level2" {...field('city')} />
    </FormSheet>
  )
}

const sameTime = (b, x) => b.date === x.date && b.time === x.time // whoever does it: it is the salon that is closed

/** The salon's week. Booked visits that fall outside come up first (409). */
export function HoursSheet({ salon, today, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const [first] = useState(() => salonWeek(salon))
  const [week, setWeek] = useState(first)
  const { busy, failure, send } = useSave({
    what: 'the opening hours', onSaved, onLoggedOut,
    close: () => { check.close(); dialog.current?.close() }, asked: (err) => check.asked(err),
  })
  const check = useBookingsToCheck({ today, busy, onSaveAnyway: () => save(true), onLoggedOut, still: sameTime })
  const { part, openPart, closePart } = usePart(check.touched)
  const change = (next) => { setWeek(next); check.clear() }

  /** @param {boolean} anyway  the owner has seen the list and keeps exactly these bookings */
  function save(anyway) {
    if (check.tooSoon()) return
    check.clearNote()
    send({ openingHours: openingHoursOf(week), ...(anyway && { acceptBookings: check.ids }) })
  }
  return (
    <>
      <FormSheet
        ref={dialog} title="Opening hours" text="Customers can book within these hours. Each stylist can work shorter ones."
        dirty={JSON.stringify(week) !== JSON.stringify(first)} busy={busy} failure={failure} onSave={() => save(false)} onClose={onClose}
      >
        <DayFields week={week} onChange={change} onOpen={openPart} />
        {check.inForm}
      </FormSheet>
      {part !== null && (
        <DaySheet day={week.find((d) => d.day === part)} saveLabel="Save" onClose={closePart} onDone={(day) => change(week.map((d) => (d.day === day.day ? day : d)))} />
      )}
      {check.onTop}
    </>
  )
}

/** Days when the whole salon is closed. Past ones stay as they are. The same question about booked visits. */
export function ClosedDatesSheet({ salon, today, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const [first] = useState(() => salon.closedDates.map((date) => ({ date })))
  const [closed, setClosed] = useState(first)
  const { busy, failure, send } = useSave({
    what: 'the closed dates', onSaved, onLoggedOut,
    close: () => { check.close(); dialog.current?.close() }, asked: (err) => check.asked(err),
  })
  const check = useBookingsToCheck({ today, busy, onSaveAnyway: () => save(true), onLoggedOut, still: sameTime })
  const { fields, typed, finish } = useDays({ days: closed, today, onChange: (next) => { setClosed(next); check.clear() } })

  /** @param {boolean} anyway  as in HoursSheet */
  function save(anyway) {
    if (check.tooSoon()) return
    check.clearNote()
    const all = anyway ? closed : finish() // the list was about the days without the one in the field
    if (all) send({ closedDates: all.map((d) => d.date), ...(anyway && { acceptBookings: check.ids }) })
  }
  return (
    <>
      <FormSheet
        ref={dialog} title="Closed dates" text="The salon takes no bookings on these days."
        dirty={typed || JSON.stringify(closed) !== JSON.stringify(first)} busy={busy} failure={failure} onSave={() => save(false)} onClose={onClose}
      >
        <div className="flex flex-col gap-4">{fields}</div>
        {check.inForm}
      </FormSheet>
      {check.onTop}
    </>
  )
}

const RULES = {
  cancellationHours: {
    title: 'Free cancellation', label: 'Customers can cancel for free', list: CANCEL_HOURS, words: cancelText,
    text: 'Only for new bookings. Visits that are already booked keep the rule they were booked with.',
  },
  bookingWindowDays: {
    title: 'How far ahead', label: 'Customers can book up to', list: WINDOW_DAYS, words: windowText,
    text: 'Visits that are already booked stay, also later ones.',
  },
}
/** One booking rule. @param {'cancellationHours'|'bookingWindowDays'} rule */
export function RuleSheet({ rule, settings, onSaved, onClose, onLoggedOut }) {
  const { title, label, text, list, words } = RULES[rule]
  const dialog = useRef(null)
  const [value, setValue] = useState(settings[rule])
  const { busy, failure, send } = useSave({ what: 'this rule', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  return (
    <FormSheet ref={dialog} title={title} dirty={value !== settings[rule]} busy={busy} failure={failure} onSave={() => send({ settings: { [rule]: value } })} onClose={onClose}>
      <Select label={label} helperText={text} value={value} onChange={(e) => setValue(Number(e.target.value))}>
        {choicesWith(list, settings[rule]).map((n) => <option key={n} value={n}>{words(n)}</option>)}
      </Select>
    </FormSheet>
  )
}

/** @param {boolean} on  the switch starts like this: on, when the owner has just switched it on without an amount */
export function AdvanceSheet({ settings, on, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const field = useRef(null)
  const { enabled, amountPaise } = settings.advance
  const [first] = useState({ enabled, amount: amountPaise ? paiseToRupees(amountPaise) : '' })
  const [form, setForm] = useState({ ...first, enabled: on ?? enabled })
  const [checked, setChecked] = useState(false)
  const { busy, failure, send } = useSave({ what: 'the advance', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  const paise = rupeesToPaise(form.amount)
  function save() {
    setChecked(true)
    if (form.enabled && !paise) return field.current.focus()
    send({ settings: { advance: { enabled: form.enabled, ...(paise && { amountPaise: paise }) } } })
  }
  return (
    <FormSheet ref={dialog} title="Advance" dirty={JSON.stringify(form) !== JSON.stringify(first)} busy={busy} failure={failure} onSave={save} onClose={onClose}>
      <Toggle label="Ask for advance" description="Customers can pay a part when they book, so fewer forget to come" checked={form.enabled} onToggle={() => setForm({ ...form, enabled: !form.enabled })} />
      {form.enabled && (
        <Input
          ref={field} label="Amount per booking" prefix="₹" inputMode="decimal" value={form.amount} error={checked && !paise && 'Enter an amount in ₹, e.g. 200'}
          helperText="Only for new bookings. If a visit costs less, only its price is asked." onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      )}
    </FormSheet>
  )
}
