import { useState } from 'react'
import { formatClock } from '../lib/format.js'
import { copyFirst, DAY_NAMES, salonOpen } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { ToggleRow } from './Toggle.jsx'

/**
 * O8, O9: a switch per day, on = working (open). A tap on the day opens its hours in a sheet.
 * @param {object} [salon]  without: these are the salon's own days
 * @param {object[]} week  from weekOf()  @param {(day: number, button: HTMLElement) => void} onOpen
 */
export function DayFields({ week, salon, onChange, onOpen }) {
  const [said, setSaid] = useState('')
  const working = week.filter((d) => d.on)
  const days = salon ? 'working days' : 'open days'
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {week.map((d) => {
          const name = DAY_NAMES[d.day]
          const hours = d.on ? `${formatClock(d.start)} – ${formatClock(d.end)}` : salon ? 'Day off' : 'Closed'
          return (
            <li key={d.day}>
              <ToggleRow
                label={name.slice(0, 3)} description={!salon || salonOpen(salon, d.day) ? hours : `${hours} · Salon closed`}
                openLabel={`${name}, ${hours}, change hours`} switchLabel={`${name}, ${salon ? 'working' : 'open'}`} checked={d.on}
                onOpen={(e) => { setSaid(''); onOpen(d.day, e.currentTarget) }}
                onToggle={() => { setSaid(''); onChange(week.map((x) => (x === d ? { ...d, on: !d.on } : x))) }}
              />
            </li>
          )
        })}
      </ul>
      {working.length > 1 && <Button variant="ghost" onClick={() => { onChange(copyFirst(week)); setSaid(`Copied to all ${days}`) }}>{`Copy ${DAY_NAMES[working[0].day]} to all ${days}`}</Button>}
      <p role="status" className="text-center text-caption text-text-secondary empty:hidden">{said}</p>
    </div>
  )
}
