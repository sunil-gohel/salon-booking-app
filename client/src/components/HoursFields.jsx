import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { formatClock } from '../lib/format.js'
import { copyMonday, DAY_NAMES, nextBreak, salonOpen, TIMES } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { Input } from './Input.jsx'
import { Toggle } from './Toggle.jsx'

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
 * O8: the week of a stylist, a switch per day with its hours and breaks.
 * @param {object[]} week  from weekOf()  @param {object} errors  from weekErrors()
 */
export function HoursFields({ week, errors, salon, onChange }) {
  const [said, setSaid] = useState('')
  const set = (day, patch) => { setSaid(''); onChange(week.map((d) => (d.day === day ? { ...d, ...patch } : d))) }
  const closed = week.filter((d) => !salonOpen(salon, d.day)).map((d) => DAY_NAMES[d.day])
  function copy() {
    onChange(copyMonday(week, salon))
    setSaid(closed.length ? `Copied, but not to ${closed.join(', ')}: the salon is closed` : 'Copied to all days')
  }
  return (
    <ul className="flex flex-col">
      {week.map((d) => {
        const name = DAY_NAMES[d.day]
        const setBreak = (i, patch) => set(d.day, { breaks: d.breaks.map((b, n) => (n === i ? { ...b, ...patch } : b)) })
        return (
          <li key={d.day} className="flex flex-col gap-2 border-b border-border-default py-2">
            <Toggle label={name} description={!salonOpen(salon, d.day) ? 'Salon closed' : d.on ? undefined : 'Day off'} checked={d.on} onToggle={() => set(d.day, { on: !d.on })} />
            {d.on && (
              <>
                <Range name={name} value={d} error={errors[d.day]} onChange={(patch) => set(d.day, patch)} />
                {d.breaks.map((b, i) => (
                  <div key={i} className="flex flex-col">
                    <div className="flex items-center justify-between">
                      <p className="text-caption text-text-secondary">Break</p>
                      <IconButton icon={X} label={`Remove ${name} break ${formatClock(b.start)}`} onClick={() => set(d.day, { breaks: d.breaks.filter((_, n) => n !== i) })} />
                    </div>
                    <Range name={`${name} break${d.breaks.length > 1 ? ` ${i + 1}` : ''}`} value={b} error={errors[`${d.day}.${i}`]} onChange={(patch) => setBreak(i, patch)} />
                  </div>
                ))}
                <div className="-ml-6 flex flex-wrap">
                  <Button variant="ghost" icon={Plus} aria-label={`Add break on ${name}`} onClick={() => set(d.day, { breaks: [...d.breaks, nextBreak(d)] })}>Add break</Button>
                  {d.day === 1 && <Button variant="ghost" onClick={copy}>Copy Monday to all days</Button>}
                </div>
              </>
            )}
            {d.day === 1 && <p role="status" className="text-caption text-text-secondary">{said}</p>}
          </li>
        )
      })}
    </ul>
  )
}
