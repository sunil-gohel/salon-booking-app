// C5 · Pick date & time. All dates and times are the salon's, wherever the customer is.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { DateChip } from '../components/DateChip.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { TimeSlotChip } from '../components/TimeSlotChip.jsx'
import { useAvailability } from '../lib/availability.js'
import { isOwnTime } from '../lib/customer.js'
import { formatClock, formatDate, formatDuration, formatMonths, formatPaise, formatTime, formatTimeRange, nowIn, speakPaise } from '../lib/format.js'
import { StepPage, totalsOf } from './StepPage.jsx'
import { Bone, CallButton } from './WithSalon.jsx'

const LEAD_MIN = 30 // the server offers nothing sooner than this (docs/07 rule 8)
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const groupOf = (time) => (time < '12:00' ? 'Morning' : time < '17:00' ? 'Afternoon' : 'Evening') // as on the server

/** A time is only "just booked" if it could still have been booked: not if it has passed. */
function isStillAhead(date, time, timeZone) {
  const now = nowIn(timeZone)
  return date > now.date || (date === now.date && toMinutes(time) >= now.minutes + LEAD_MIN)
}

const LoadError = ({ what, onRetry }) => (
  <>
    <Banner variant="error" title={`Could not load the ${what}`} message="Check your internet and try again." />
    <Button variant="secondary" className="self-start" onClick={onRetry}>Retry</Button>
  </>
)

function DateStrip({ days, selected, onSelect }) {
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
      <div className="flex items-center gap-1">
        <h2 className="flex-1 text-body-strong">{formatMonths(days[0].date, days.at(-1).date)}</h2>
        <IconButton icon={ChevronLeft} label="Earlier dates" onClick={() => scroll(-1)} />
        <IconButton icon={ChevronRight} label="Later dates" onClick={() => scroll(1)} />
      </div>
      {/* The padding leaves room for the focus ring, which scrolling would cut off. */}
      <RadioGroup label="Date" ref={strip} className="-my-1 -ml-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] motion-safe:scroll-smooth">
        {days.map((d) => <DateChip key={d.date} {...d} selected={d.date === selected} onSelect={() => onSelect(d.date)} />)}
      </RadioGroup>
    </>
  )
}

/**
 * @param {object|null} person  the chosen stylist; null = any
 * @param {string|null} date  @param {string|null} time  from the URL: "2026-12-14", "10:30"
 * @param {boolean} [taken]  C7 was refused: somebody took this time from the chosen stylist
 * @param {(when: {date: string, time?: string}) => void} onChange
 */
export function TimeStep({ salon, person, picked, date, time, taken: refused = false, onChange, onBack, onContinue }) {
  const totals = totalsOf(picked)
  const query = `serviceIds=${picked.map((s) => s.id).join(',')}&staffId=${person?.id ?? 'any'}`
  const days = useAvailability(salon.slug, `/days?${query}`)

  const wanted = days.data?.days.find((d) => d.date === date)
  const firstOpen = days.data?.days.find((d) => d.status === 'open')
  // With a date in the link its times are asked for at once, without waiting for the strip.
  const selected = days.data ? (wanted?.status === 'open' ? date : firstOpen?.date) : /^\d{4}-\d\d-\d\d$/.test(date) ? date : undefined
  const day = useAvailability(salon.slug, selected ? `?${query}&date=${selected}` : null)

  // Back from another tab or app: someone may have booked in the meantime.
  const { reload: reloadDays } = days
  const { reload: reloadDay } = day
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') { reloadDays(); reloadDay() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reloadDays, reloadDay])

  const groups = day.data?.groups ?? []
  const slot = selected === date ? groups.flatMap((g) => g.slots).find((s) => s.time === time) : undefined
  const end = slot && new Date(Date.parse(slot.start) + day.data.totalMin * 60_000)

  // The chosen time is not free any more. Also the way back from a 409 SLOT_TAKEN on "Confirm & pay".
  const dayFull = wanted?.status === 'full'
  const gone = !slot && /^\d\d:\d\d$/.test(time) && (dayFull || (wanted?.status === 'open' && day.data)) && isStillAhead(date, time, salon.timezone) && (refused || !isOwnTime(salon.slug, date, time))
  const taken = gone && !dayFull ? time : null

  const shown = ['Morning', 'Afternoon', 'Evening'].map((name) => {
    const slots = groups.find((g) => g.name === name)?.slots ?? []
    const all = taken && groupOf(taken) === name ? [...slots, { time: taken, taken: true }].sort((a, b) => a.time.localeCompare(b.time)) : slots
    return { name, slots: all }
  }).filter((g) => g.slots.length)

  const paise = day.data?.totalPaise ?? totals.paise
  const summary = slot ? `${formatDate(date)} · ${formatTimeRange(slot.start, end, salon.timezone)}` : 'Pick a time'
  const spoken = slot
    ? `${formatDate(date)}, ${formatTime(slot.start, salon.timezone)} to ${formatTime(end, salon.timezone)}, ${speakPaise(paise)}`
    : gone ? `${formatClock(time)} was just booked. Pick another time.` : 'Pick a time'

  return (
    <StepPage
      salon={salon}
      title="Pick date & time"
      subtitle={`${person?.name ?? 'Any stylist'} · ${totals.summary}`}
      step={3}
      gap="gap-4"
      backLabel="Back to stylists"
      onBack={onBack}
      footer={<StickyFooter summary={summary} total={formatPaise(paise)} spoken={spoken} disabled={!slot} onAction={() => onContinue({ date, time })} />}
    >
      {(gone || (refused && slot)) && (
        <Banner
          variant="warning"
          title="Just booked — here are nearby times"
          message={slot ? `${formatClock(time)} is still free with ${slot.staffName}.` : dayFull && firstOpen ? `${formatDate(date)} is full now. The next free day is ${formatDate(firstOpen.date)}.` : undefined}
        />
      )}
      {days.error && <LoadError what="dates" onRetry={days.reload} />}
      {!days.data && !days.error && <div aria-hidden="true" data-skeleton className="flex gap-2 overflow-hidden">{[1, 2, 3, 4, 5].map((n) => <Bone key={n} className="h-[4.75rem] w-[4.125rem] shrink-0" />)}</div>}
      {days.data && <DateStrip days={days.data.days} selected={selected} onSelect={(d) => onChange({ date: d })} />}
      <p className="text-caption text-text-secondary">{`Only times that fit your ${formatDuration(totals.min)} visit are shown.`}</p>

      {days.data && !firstOpen && (
        <>
          <Banner title={`No time fits ${formatDuration(totals.min)} in the next ${salon.settings.bookingWindowDays} days`} message={person ? 'Try another stylist or fewer services.' : 'Try fewer services, or call the salon.'} />
          <CallButton salon={salon} className="self-start" />
        </>
      )}
      {day.error && !days.error && <LoadError what="times" onRetry={day.reload} />}
      {!days.error && !day.error && !day.data && (selected || !days.data) && (
        <div aria-hidden="true" data-skeleton className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} className="h-[3.25rem] w-[6rem]" />)}</div>
      )}
      {day.data && days.data && shown.length === 0 && <Banner title={`No free time left on ${formatDate(selected)}`} message="Try another day." />}
      {days.data && shown.map((g) => (
        <section key={g.name} className="flex flex-col gap-2">
          <h2 className="text-body-strong text-text-secondary">{g.name}</h2>
          <RadioGroup label={g.name} className="flex flex-wrap gap-2">
            {g.slots.map((s) => (
              <TimeSlotChip
                key={s.time}
                name={`time-${g.name}`}
                time={s.time}
                stylist={person ? undefined : s.staffName}
                selected={s === slot}
                taken={s.taken}
                onSelect={() => onChange({ date: selected, time: s.time })}
              />
            ))}
          </RadioGroup>
        </section>
      ))}
    </StepPage>
  )
}
