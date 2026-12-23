// O8 · "Bookings to check": one list for new hours, breaks, leave, a removed skill, "Works here" off, and O9: opening hours and closed dates.
import { useEffect, useId } from 'react'
import { formatClockSpan, formatDate, joinWords } from '../lib/format.js'
import { DAY_NAMES } from '../lib/hours.js'
import { BookingCard } from './BookingCard.jsx'
import { Button } from './Button.jsx'
import { Sheet } from './Sheet.jsx'

const weekday = (date) => DAY_NAMES[new Date(date).getUTCDay()]
/** Why it does not fit any more, by the `reason` of the API. */
const REASON = {
  hours: (b) => `Outside the new ${weekday(b.date)} hours`,
  day_off: (b, name) => `${name} will not work on ${weekday(b.date)}s any more`,
  break: () => 'In the new break',
  leave: (b, name) => `${name} is on leave that day`,
  skill: (b, name) => `${name} will no longer do ${joinWords(b.cannotDo, 'and')}`,
  left: (b, name) => `${name} will not work here any more`,
  salon_hours: (b) => `Outside the new ${weekday(b.date)} opening hours`,
  salon_day: (b) => `The salon will be closed on ${weekday(b.date)}s`,
  closed_date: () => 'The salon will be closed that day',
}

/**
 * Nothing is saved yet. The main button leads back; "Save anyway" leaves customers with a booking the stylist cannot do.
 * @param {object[]} bookings  details.bookings of 409 BOOKINGS_NEED_ATTENTION
 * @param {string} [name]  the stylist; without: it is about the salon
 * @param {React.ReactNode} note  what happened to one of them
 * @param {(id: string, button: HTMLElement) => void} onOpen
 */
export function BookingsToCheck({ ref, titleRef, bookings, name, note, busy, onOpen, onSaveAnyway, onClose }) {
  const id = useId()
  useEffect(() => { titleRef.current.focus() }, [titleRef])
  const one = bookings.length === 1
  const what = bookings.every((b) => b.reason === 'closed_date') ? 'closed dates' : 'opening hours'
  const why = name ? `${name} can't do ${one ? 'this' : 'these'} after your change.` : `${one ? 'This does' : 'These do'} not fit your new ${what}.`
  return (
    <Sheet ref={ref} labelledBy={id} onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault() }}>
      <div className="flex flex-col gap-1">
        <h2 ref={titleRef} tabIndex={-1} id={id} className="text-heading-h2 break-words outline-none">{one ? '1 booking needs attention' : `${bookings.length} bookings need attention`}</h2>
        <p className="text-caption text-text-secondary">{`${why} ${one ? 'It stays booked until you move or cancel it.' : 'They stay booked until you move or cancel them.'}`}</p>
      </div>
      {note}
      <ul className="flex flex-col gap-4">
        {bookings.map((b) => (
          <li key={b.id} className="flex flex-col gap-1">
            <BookingCard
              booking={{ ...b, serviceLabel: b.services.join(' + ') }} staffName={b.staffName} when={`${formatDate(b.date)}, ${formatClockSpan(b.time, b.end)}`}
              aria-describedby={`${id}-${b.id}`} onOpen={(e) => onOpen(b.id, e.currentTarget)}
            />
            <p id={`${id}-${b.id}`} className="text-caption text-text-secondary">{REASON[b.reason](b, name)}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <Button disabled={busy} onClick={() => ref.current.close()}>Back to editing</Button>
        <Button variant="ghost" loading={busy} loadingLabel="Saving…" onClick={onSaveAnyway}>Save anyway</Button>
      </div>
    </Sheet>
  )
}
