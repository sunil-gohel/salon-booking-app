import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { formatClock } from '../lib/format.js'
import { breakLines, breaksOf, copyFirst, DAY_NAMES, nextBreak, salonOpen, TIMES, withBreaks } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'
import { ToggleRow } from './Toggle.jsx'

/** Two lists of times, "10:00 am to 7:00 pm". The mistake stands under the second one. */
function Range({ name, value, error, onChange }) {
  const list = (key, word) => (
    <Input as="select" hideLabel label={`${name} ${word}`} error={key === 'end' && error} value={value[key]} onChange={(e) => onChange({ [key]: e.target.value })}>
      {(TIMES.includes(value[key]) ? TIMES : [value[key], ...TIMES].sort()).map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}
    </Input>
  )
  return (
    <div className="flex items-start gap-2">
      {list('start', 'from')}
      <span aria-hidden="true" className="flex h-control items-center text-text-secondary">to</span>
      {list('end', 'to')}
    </div>
  )
}

/**
 * O8: a switch per day, on = working. A tap on the day opens its hours.
 * @param {object[]} week  from weekOf()  @param {object} errors  from weekErrors(): such a day is always open
 */
export function DayFields({ week, errors, salon, onChange }) {
  const [open, setOpen] = useState([])
  const [said, setSaid] = useState('')
  const set = (day, patch) => { setSaid(''); onChange(week.map((d) => (d.day === day ? { ...d, ...patch } : d))) }
  const working = week.filter((d) => d.on)
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {week.map((d) => {
          const name = DAY_NAMES[d.day]
          const hours = d.on ? `${formatClock(d.start)} – ${formatClock(d.end)}` : 'Day off'
          const expanded = d.on && (open.includes(d.day) || Boolean(errors[d.day]))
          return (
            <li key={d.day} className="flex flex-col gap-2">
              <ToggleRow
                label={name.slice(0, 3)} description={salonOpen(salon, d.day) ? hours : `${hours} · Salon closed`}
                openLabel={`${name}, ${hours}, change hours`} switchLabel={`${name}, working`} checked={d.on} expanded={expanded}
                onOpen={() => {
                  if (!d.on) set(d.day, { on: true }) // whoever wants hours on a day off wants to work on it
                  setOpen(expanded ? open.filter((x) => x !== d.day) : [...open, d.day])
                }}
                onToggle={() => { set(d.day, { on: !d.on }); setOpen(open.filter((x) => x !== d.day)) }}
              />
              {/* A change keeps it open, also when the mistake that opened it is gone. */}
              {expanded && <Range name={name} value={d} error={errors[d.day]} onChange={(patch) => { set(d.day, patch); setOpen([...open, d.day]) }} />}
            </li>
          )
        })}
      </ul>
      {working.length > 1 && <Button variant="ghost" onClick={() => { onChange(copyFirst(week)); setSaid('Copied to all working days') }}>{`Copy ${DAY_NAMES[working[0].day]} to all working days`}</Button>}
      <p role="status" className="text-center text-caption text-text-secondary empty:hidden">{said}</p>
    </div>
  )
}

/** O8: one break for all working days (or two: lunch and tea). */
export function BreakFields({ week, errors, onChange }) {
  const [open, setOpen] = useState(false)
  const breaks = breaksOf(week)
  const set = (next) => onChange(withBreaks(week, next))
  if (!open && !breaks.some((_, i) => errors[`break.${i}`])) {
    return (
      <>
        {breakLines(week).map((line) => <p key={line} className="text-caption text-text-secondary">{line}</p>)}
        <Button variant="ghost" onClick={() => setOpen(true)}>Edit break</Button>
      </>
    )
  }
  return (
    <>
      <p className="text-caption text-text-secondary">A change here counts for all working days.</p>
      {breaks.map((b, i) => (
        <div key={i} className="flex flex-col">
          <div className="flex items-center justify-between">
            <p aria-hidden="true" className="text-caption text-text-secondary">{`Break${breaks.length > 1 ? ` ${i + 1}` : ''}`}</p>
            <IconButton icon={X} label={`Remove break ${formatClock(b.start)}`} onClick={() => set(breaks.filter((_, n) => n !== i))} />
          </div>
          <Range name={`Break${breaks.length > 1 ? ` ${i + 1}` : ''}`} value={b} error={errors[`break.${i}`]} onChange={(patch) => set(breaks.map((x, n) => (n === i ? { ...x, ...patch } : x)))} />
        </div>
      ))}
      <Button variant="ghost" icon={Plus} onClick={() => set([...breaks, nextBreak({ ...(week.find((d) => d.on) ?? week[0]), breaks })])}>Add break</Button>
    </>
  )
}
