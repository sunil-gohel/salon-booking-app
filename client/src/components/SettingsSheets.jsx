// O9 · the sheets of Settings; O2 uses HoursSheet and useSave as well. Notes: docs/figma-notes-o2-o9-o10.md.
import { useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { paiseToRupees, rupeesToPaise } from '../lib/format.js'
import { openingHoursOf, salonWeek } from '../lib/hours.js'
import { CANCEL_HOURS, cancelChoice, cancelExample, choicesWith, WINDOW_DAYS, windowChoice } from '../lib/settings.js'
import { shortLink } from '../lib/share.js'
import { FormSheet } from './FormSheet.jsx'
import { DayFields } from './HoursFields.jsx'
import { DaySheet, useDays, usePart } from './HoursSheets.jsx'
import { Input } from './Input.jsx'
import { useSalonForm } from './SalonFields.jsx'
import { Select } from './Select.jsx'
import { useBookingsToCheck } from './useBookingsToCheck.jsx'

/**
 * Sends a change of the salon, once at a time.
 * @param {string} what  "the opening hours", for the message if it fails
 * @param {() => void} close  closes the sheet: a toast under an open dialog is neither seen nor heard
 * @param {(err: Error) => boolean} [asked]  true: the server wants an answer first, that is no failure
 */
export function useSave({ what, close, asked, onSaved, onLoggedOut }) {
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
export function SalonSheet({ salon, link, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const { fields, dirty, check } = useSalonForm(salon)
  const { busy, failure, send } = useSave({ what: 'your salon', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  function save() {
    const body = check()
    if (body) send(body)
  }
  return (
    <FormSheet ref={dialog} title="Salon details" dirty={dirty} busy={busy} failure={failure} onSave={save} onClose={onClose}>
      {fields}
      <p className="text-caption break-words text-text-secondary">{`Booking link: ${shortLink(link)}. It never changes, so shared links and printed QR codes keep working.`}</p>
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
        ref={dialog} title="Opening hours" text="Tap a day to change its hours." saveLabel="Save hours"
        dirty={JSON.stringify(week) !== JSON.stringify(first)} busy={busy} failure={failure} onSave={() => save(false)} onClose={onClose}
      >
        <DayFields week={week} onChange={change} onOpen={openPart} />
        {check.inForm}
      </FormSheet>
      {part !== null && (
        <DaySheet day={week.find((d) => d.day === part)} saveLabel="Save hours" onClose={closePart} onDone={(day) => change(week.map((d) => (d.day === day.day ? day : d)))} />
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
  const { fields, typed, finish } = useDays({
    days: closed, today, onChange: (next) => { setClosed(next); check.clear() },
    label: 'Add a closed date', helperText: 'A holiday or a day off for everybody',
  })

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
    title: 'Free cancellation', text: 'After this time customers have to call you.', label: 'Customers can cancel until',
    list: CANCEL_HOURS, words: cancelChoice, note: cancelExample,
  },
  bookingWindowDays: {
    title: 'Book ahead', text: 'Customers see free times for this many days.', label: 'Customers can book up to',
    list: WINDOW_DAYS, words: windowChoice, note: () => 'Visits that are already booked stay, also later ones.',
  },
}
/** One booking rule. @param {'cancellationHours'|'bookingWindowDays'} rule */
export function RuleSheet({ rule, settings, onSaved, onClose, onLoggedOut }) {
  const { title, label, text, list, words, note } = RULES[rule]
  const dialog = useRef(null)
  const [value, setValue] = useState(settings[rule])
  const { busy, failure, send } = useSave({ what: 'this rule', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  return (
    <FormSheet ref={dialog} title={title} text={text} dirty={value !== settings[rule]} busy={busy} failure={failure} onSave={() => send({ settings: { [rule]: value } })} onClose={onClose}>
      <Select label={label} helperText={note(value)} value={value} onChange={(e) => setValue(Number(e.target.value))}>
        {choicesWith(list, settings[rule]).map((n) => <option key={n} value={n}>{words(n)}</option>)}
      </Select>
    </FormSheet>
  )
}

/** Saving it also turns the advance on: the switch opens this sheet first, so nobody asks for an advance of nothing. */
export function AdvanceSheet({ settings, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const field = useRef(null)
  const { amountPaise } = settings.advance
  const [first] = useState(amountPaise ? paiseToRupees(amountPaise) : '')
  const [amount, setAmount] = useState(first)
  const [checked, setChecked] = useState(false)
  const { busy, failure, send } = useSave({ what: 'the advance', close: () => dialog.current?.close(), onSaved, onLoggedOut })
  const paise = rupeesToPaise(amount)
  const good = paise > 0 && paise % 100 === 0 // whole rupees
  function save() {
    setChecked(true)
    if (good) send({ settings: { advance: { enabled: true, amountPaise: paise } } })
    else field.current.focus()
  }
  return (
    <FormSheet ref={dialog} title="Advance amount" text="Customers pay this when they book. The rest is paid at the salon." dirty={amount !== first} busy={busy} failure={failure} onSave={save} onClose={onClose}>
      <Input
        ref={field} label="Amount in ₹" inputMode="numeric" value={amount} error={checked && !good && 'Enter whole rupees, e.g. 200'}
        helperText="Goes back in full if the visit is cancelled in time." onChange={(e) => setAmount(e.target.value)}
      />
    </FormSheet>
  )
}
