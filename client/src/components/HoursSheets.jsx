// O8 · Day hours, Daily break and Leave days: sheets on top of "Edit stylist"; O9 uses "Day hours" and the list of days for the salon. Notes: docs/figma-notes-o7-o8.md.
// "Done" only hands the change back to that sheet. Its "Save changes" is the one thing that writes to the server.
import { Calendar, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { formatClock, formatDate } from '../lib/format.js'
import { breaksOf, DAY_NAMES, nextBreak, openOn, rangeError, TIMES, withBreaks } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'
import { Select } from './Select.jsx'
import { Sheet } from './Sheet.jsx'
import { Toggle } from './Toggle.jsx'

/**
 * @param {() => boolean} onDone  hands the change over; false: there is a mistake, the sheet stays
 * @param {React.ReactNode | ((close: () => void) => React.ReactNode)} [extra]  below "Done"
 */
function PartSheet({ title, text, onDone, onClose, cancel = true, extra, children }) {
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const [tries, setTries] = useState(0)
  useEffect(() => { heading.current.focus() }, [])
  useEffect(() => { if (tries) dialog.current.querySelector('[aria-invalid]')?.focus() }, [tries])
  const close = () => dialog.current.close()
  return (
    <Sheet ref={dialog} labelledBy={id} onClose={onClose}>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (onDone()) close(); else setTries((n) => n + 1) }}>
        <div className="flex flex-col gap-1">
          <h2 ref={heading} tabIndex={-1} id={id} className="text-heading-h2 break-words outline-none">{title}</h2>
          <p className="text-caption text-text-secondary">{text}</p>
        </div>
        {children}
        <div className="flex flex-col gap-2">
          <Button type="submit">Done</Button>
          {extra?.(close)}
          {cancel && <Button variant="ghost" onClick={close}>Cancel</Button>}
        </div>
      </form>
    </Sheet>
  )
}

/** Starts and Ends in 15-minute steps, never typed. An odd time from before stays in the list. */
function Range({ value, error, labels = ['Starts', 'Ends'], onChange }) {
  const list = (key, label) => (
    <Select label={label} error={key === 'end' && error} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })}>
      {(TIMES.includes(value[key]) ? TIMES : [value[key], ...TIMES].sort()).map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}
    </Select>
  )
  return <div className="grid grid-cols-2 items-start gap-3">{list('start', labels[0])}{list('end', labels[1])}</div>
}

const says = (name, text) => (name ? `${name} · ${text}` : text)

/** Which of these sheets is open: a weekday (0–6), 'break' or 'leave'. The focus goes back to the button. */
export function usePart(onClosed) {
  const opener = useRef(null)
  const [part, setPart] = useState(null)
  return {
    part,
    openPart: (next, button) => { opener.current = button; setPart(next) },
    closePart() { onClosed(); setPart(null); setTimeout(() => opener.current.focus()) },
  }
}

/** @param {object} [salon]  without: the day is one of the salon itself  @param {object} day  one entry of weekOf()  @param {string} saveLabel  the button that really saves */
export function DaySheet({ day, name, salon, saveLabel, onDone, onClose }) {
  const [draft, setDraft] = useState(day)
  const [checked, setChecked] = useState(false)
  const weekday = DAY_NAMES[day.day]
  const own = !salon
  const open = salon && openOn(salon, day.day)
  const error = draft.on && rangeError(draft)
  return (
    <PartSheet
      title={`${weekday} hours`} onClose={onClose}
      text={own ? 'Customers can book within these hours.' : says(name, open ? `The salon is open ${formatClock(open.open)} – ${formatClock(open.close)} on ${weekday}s.` : `The salon is closed on ${weekday}s.`)}
      onDone={() => { setChecked(true); if (!error) onDone(draft); return !error }}
    >
      <Toggle label={`${own ? 'Open' : 'Working'} on ${weekday}`} checked={draft.on} onToggle={() => setDraft({ ...draft, on: !draft.on })} />
      {draft.on && <Range value={draft} error={checked && error} labels={own ? ['Opens', 'Closes'] : undefined} onChange={setDraft} />}
      <p className="text-caption text-text-secondary">{`15-minute steps. Nothing is saved until you tap "${saveLabel}"${own ? '' : ' on the stylist'}.`}</p>
    </PartSheet>
  )
}

/** One break for all working days. A stylist can have two from before: both can be changed or removed here. */
export function BreakSheet({ week, name, onDone, onClose }) {
  const [had] = useState(() => breaksOf(week))
  const [draft, setDraft] = useState(() => (had.length ? had : [nextBreak({ ...(week.find((d) => d.on) ?? week[0]), breaks: [] })]))
  const [checked, setChecked] = useState(false)
  const put = (breaks) => onDone(withBreaks(week, breaks))
  const several = draft.length > 1
  return (
    <PartSheet
      title="Daily break" text={says(name, 'Same break on every working day.')} onClose={onClose}
      onDone={() => { setChecked(true); const good = !draft.some(rangeError); if (good) put(draft); return good }}
      extra={(close) => had.length > 0 && !several && <Button variant="secondary" onClick={() => { put([]); close() }}>Remove break</Button>}
    >
      {draft.map((b, i) => (
        <div key={i} {...(several && { role: 'group', 'aria-label': `Break ${i + 1}` })} className="flex flex-col gap-2">
          <Range value={b} error={checked && rangeError(b)} onChange={(next) => setDraft(draft.map((x, n) => (n === i ? next : x)))} />
          {several && <Button variant="secondary" onClick={() => setDraft(draft.filter((_, n) => n !== i))}>{`Remove break ${i + 1}`}</Button>}
        </div>
      ))}
    </PartSheet>
  )
}

/**
 * Whole days, for Leave days (O8) and Closed dates (O9): the list from today on, and a field to add one.
 * @param {{ date: string, reason?: string }[]} days  also past ones: they stay
 * @returns {{ fields: React.ReactNode, typed: boolean, finish: () => object[]|null }}
 *   typed: a day is still in the field; finish: it counts too. Gives all days, or null if that day is wrong.
 */
export function useDays({ days, today, onChange, label = 'Add a day', helperText = 'Whole day' }) {
  const field = useRef(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState(null)
  const upcoming = days.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  function add() {
    if (!date || date < today) {
      setError(date ? 'Choose today or a later date' : 'Choose a date')
      field.current.focus()
      return null
    }
    const all = days.some((d) => d.date === date) ? days : [...days, { date }]
    if (all !== days) onChange(all)
    setDate('')
    return all
  }
  return {
    typed: Boolean(date),
    finish: () => (date ? add() : days),
    fields: (
      <>
        {upcoming.length > 0 && (
          <ul className="flex flex-col">
            {upcoming.map((d) => (
              <li key={d.date} className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{[formatDate(d.date), d.reason].filter(Boolean).join(' · ')}</span>
                <IconButton icon={X} label={`Remove ${formatDate(d.date)}`} onClick={() => { onChange(days.filter((x) => x.date !== d.date)); field.current.focus() }} />
              </li>
            ))}
          </ul>
        )}
        <Input ref={field} type="date" icon={Calendar} label={label} helperText={helperText} min={today} value={date} error={error} onChange={(e) => { setDate(e.target.value); setError(null) }} />
        <Button variant="secondary" onClick={add}>Add this day</Button>
      </>
    ),
  }
}

/** There is no Cancel, so every change counts at once, in the sheet below. A date still in the field counts with "Done". */
export function LeaveSheet({ leaves, name, today, onChange, onClose }) {
  const { fields, finish } = useDays({ days: leaves, today, onChange })
  return (
    <PartSheet title="Leave days" text={says(name, `Customers cannot book ${name || 'this stylist'} on these days.`)} cancel={false} onClose={onClose} onDone={() => Boolean(finish())}>
      {fields}
    </PartSheet>
  )
}
