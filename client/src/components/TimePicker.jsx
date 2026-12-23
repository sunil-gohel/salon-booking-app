// Days and free times to choose from. Used by C5 (customer) and the move sheet of O4 (owner).
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { formatMonths } from '../lib/format.js'
import { DateChip } from './DateChip.jsx'
import { IconButton } from './IconButton.jsx'
import { RadioGroup } from './RadioGroup.jsx'
import { TimeSlotChip } from './TimeSlotChip.jsx'

const GROUPS = ['Morning', 'Afternoon', 'Evening']
export const groupOf = (time) => (time < '12:00' ? 'Morning' : time < '17:00' ? 'Afternoon' : 'Evening') // as on the server

const MonthRow = ({ first, last, title, onScroll }) => (
  <div className="flex items-center gap-1">
    <h2 className="flex-1 text-body-strong">{[title, formatMonths(first, last)].filter(Boolean).join(' · ')}</h2>
    <IconButton icon={ChevronLeft} label="Earlier dates" disabled={!onScroll} onClick={() => onScroll(-1)} />
    <IconButton icon={ChevronRight} label="Later dates" disabled={!onScroll} onClick={() => onScroll(1)} />
  </div>
)

/** The strip while its days load: the same size, so nothing jumps. */
export const DateStripLoading = ({ first, last }) => (
  <>
    <MonthRow first={first} last={last} />
    <div aria-hidden="true" data-skeleton className="flex gap-2 overflow-hidden">{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <div key={n} className="h-[4.75rem] w-[4.125rem] shrink-0 rounded-md bg-border-default" />)}</div>
  </>
)

/** @param {{date: string, status: string, free: number}[]} days  @param {string} [selected]  @param {(date: string) => void} onSelect
    @param {string} [title]  "Day" → "Day · December 2026" */
export function DateStrip({ days, selected, onSelect, title }) {
  const strip = useRef(null)
  // The selected day is always in view, in the middle: from a link, after a tap at the edge, or when a full day was skipped.
  useEffect(() => {
    const chip = strip.current.querySelector('input:checked')?.parentElement
    if (chip) strip.current.scrollLeft = chip.offsetLeft - strip.current.offsetLeft - strip.current.clientWidth / 2 + chip.offsetWidth / 2
  }, [selected])
  // One day stays in view, so people see where they are.
  const scroll = (direction) => strip.current.scrollBy({ left: direction * Math.max(strip.current.clientWidth - 74, 296) })
  return (
    <>
      <MonthRow first={days[0].date} last={days.at(-1).date} title={title} onScroll={scroll} />
      {/* The padding leaves room for the focus ring, which scrolling would cut off. */}
      <RadioGroup label="Date" ref={strip} className="-my-1 -ml-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] motion-safe:scroll-smooth">
        {days.map((d) => <DateChip key={d.date} {...d} selected={d.date === selected} onSelect={() => onSelect(d.date)} />)}
      </RadioGroup>
    </>
  )
}

/**
 * @param {{time: string, staffName?: string, taken?: boolean}[]} slots  of one day, by time
 * @param {object} [selected]  one of them
 * @param {boolean} [withStylist]  show who, for "any stylist"
 */
export const TimeGroups = ({ slots, selected, withStylist = false, onSelect }) => GROUPS.map((name) => {
  const own = slots.filter((s) => groupOf(s.time) === name)
  return own.length > 0 && (
    <section key={name} className="flex flex-col gap-2">
      <h2 className="text-body-strong text-text-secondary">{name}</h2>
      <RadioGroup label={name} className="flex flex-wrap gap-2">
        {own.map((s) => (
          <TimeSlotChip key={s.time} name={`time-${name}`} time={s.time} stylist={withStylist ? s.staffName : undefined} selected={s === selected} taken={s.taken} onSelect={() => onSelect(s)} />
        ))}
      </RadioGroup>
    </section>
  )
})
