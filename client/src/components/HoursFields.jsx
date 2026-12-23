import { useState } from 'react'
import { formatClock } from '../lib/format.js'
import { copyFirst, DAY_NAMES, salonOpen } from '../lib/hours.js'
import { Button } from './Button.jsx'
import { ToggleRow } from './Toggle.jsx'

/**
 * O8: a switch per day, on = working. A tap on the day opens its hours in a sheet.
 * @param {object[]} week  from weekOf()  @param {(day: number, button: HTMLElement) => void} onOpen
 */
export function DayFields({ week, salon, onChange, onOpen }) {
  const [said, setSaid] = useState('')
  const working = week.filter((d) => d.on)
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {week.map((d) => {
          const name = DAY_NAMES[d.day]
          const hours = d.on ? `${formatClock(d.start)} – ${formatClock(d.end)}` : 'Day off'
          return (
            <li key={d.day}>
              <ToggleRow
                label={name.slice(0, 3)} description={salonOpen(salon, d.day) ? hours : `${hours} · Salon closed`}
                openLabel={`${name}, ${hours}, change hours`} switchLabel={`${name}, working`} checked={d.on}
                onOpen={(e) => { setSaid(''); onOpen(d.day, e.currentTarget) }}
                onToggle={() => { setSaid(''); onChange(week.map((x) => (x === d ? { ...d, on: !d.on } : x))) }}
              />
            </li>
          )
        })}
      </ul>
      {working.length > 1 && <Button variant="ghost" onClick={() => { onChange(copyFirst(week)); setSaid('Copied to all working days') }}>{`Copy ${DAY_NAMES[working[0].day]} to all working days`}</Button>}
      <p role="status" className="text-center text-caption text-text-secondary empty:hidden">{said}</p>
    </div>
  )
}
