// C5 · Pick date & time. All dates and times are the salon's, wherever the customer is.
import { useEffect } from 'react'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { DateStrip, DateStripLoading, TimeGroups } from '../components/TimePicker.jsx'
import { useAvailability } from '../lib/availability.js'
import { addDays } from '../lib/bookings.js'
import { isOwnTime } from '../lib/customer.js'
import { formatClock, formatDate, formatDuration, formatPaise, formatTime, formatTimeRange, nowIn, speakPaise } from '../lib/format.js'
import { StepPage, totalsOf } from './StepPage.jsx'
import { Bone, CallButton } from './WithSalon.jsx'

const LEAD_MIN = 30 // the server offers nothing sooner than this (docs/07 rule 8)
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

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

/**
 * @param {object|null} person  the chosen stylist; null = any
 * @param {string|null} date  @param {string|null} time  from the URL: "2026-12-14", "10:30"
 * @param {boolean} [taken]  C7 was refused: somebody took this time from the chosen stylist
 * @param {(when: {date: string, time?: string}) => void} onChange
 * @param {() => void} onServices  back to C3
 */
export function TimeStep({ salon, person, picked, date, time, taken: refused = false, onChange, onBack, onServices, onContinue }) {
  const totals = totalsOf(picked)
  const query = `serviceIds=${picked.map((s) => s.id).join(',')}&staffId=${person?.id ?? 'any'}`
  const days = useAvailability(salon.slug, `/days?${query}`)

  const wanted = days.data?.days.find((d) => d.date === date)
  const firstOpen = days.data?.days.find((d) => d.status === 'open')
  // With a date in the link its times are asked for at once, without waiting for the strip.
  // A full day from the link stays: the customer sees why their time is gone, and the strip has the others.
  const selected = days.data ? (firstOpen && ['open', 'full'].includes(wanted?.status) ? date : firstOpen?.date) : /^\d{4}-\d\d-\d\d$/.test(date) ? date : undefined
  const day = useAvailability(salon.slug, selected ? `?${query}&date=${selected}` : null)

  // Back from another tab or app: someone may have booked in the meantime.
  const { reload: reloadDays } = days
  const { reload: reloadDay } = day
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') { reloadDays(); reloadDay() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reloadDays, reloadDay])

  const free = day.data?.groups.flatMap((g) => g.slots) ?? []
  // The times are the newer answer: the chip of this day follows them.
  const strip = days.data?.days.map((d) => (d.date === selected && day.data ? { ...d, status: free.length ? 'open' : 'full', free: free.length } : d))
  const today = nowIn(salon.timezone).date
  const slot = selected === date ? free.find((s) => s.time === time) : undefined
  const end = slot && new Date(Date.parse(slot.start) + day.data.totalMin * 60_000)

  // The chosen time is not free any more. Also the way back from a 409 SLOT_TAKEN on "Confirm & pay".
  const dayFull = Boolean(day.data) && free.length === 0
  const gone = !slot && /^\d\d:\d\d$/.test(time) && selected === date && day.data && isStillAhead(date, time, salon.timezone) && (refused || !isOwnTime(salon.slug, date, time))
  const taken = gone && !dayFull ? time : null

  const slots = taken ? [...free, { time: taken, taken: true }].sort((a, b) => a.time.localeCompare(b.time)) : free

  const paise = day.data?.totalPaise ?? totals.paise
  const summary = slot ? `${formatDate(date)} · ${formatTimeRange(slot.start, end, salon.timezone)}` : 'Pick a time'
  const spoken = slot
    ? `${formatDate(date)}, ${formatTime(slot.start, salon.timezone)} to ${formatTime(end, salon.timezone)}, ${speakPaise(paise)}`
    : gone ? `${formatClock(time)} was just booked. ${dayFull ? 'Try another day.' : 'Pick another time.'}` : 'Pick a time'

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
      {(taken || (refused && slot)) && (
        <Banner
          variant="warning"
          title="Just booked — here are nearby times"
          message={slot ? `${formatClock(time)} is still free with ${slot.staffName}.` : `Someone was faster. ${formatClock(time)} is taken now.`}
        />
      )}
      {days.error && <LoadError what="dates" onRetry={days.reload} />}
      {!days.data && !days.error && <DateStripLoading first={today} last={addDays(today, salon.settings.bookingWindowDays - 1)} />}
      {days.data && <DateStrip days={strip} selected={selected} onSelect={(d) => onChange({ date: d })} />}
      {!days.error && (firstOpen || !days.data) && <p className="text-caption text-text-secondary">{`Only times that fit your ${formatDuration(totals.min)} visit are shown.`}</p>}

      {days.data && !firstOpen && (
        <>
          <Banner title={`No time fits ${formatDuration(totals.min)} in the next ${salon.settings.bookingWindowDays} days`} message={person ? 'Try another stylist or fewer services.' : 'Try fewer services, or call the salon.'} />
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={person ? onBack : onServices}>{person ? 'Change stylist' : 'Change services'}</Button>
            <CallButton salon={salon} className="flex-1" />
          </div>
        </>
      )}
      {day.error && !days.error && <LoadError what="times" onRetry={day.reload} />}
      {!days.error && !day.error && !day.data && (selected || !days.data) && (
        <div aria-hidden="true" data-skeleton className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} className="h-[3.25rem] w-[6rem]" />)}</div>
      )}
      {dayFull && firstOpen && <Banner title={`No free time left on ${formatDate(selected)}`} message={gone ? `${formatClock(time)} was just booked. Try another day.` : 'Try another day.'} />}
      {days.data && <TimeGroups slots={slots} selected={slot} withStylist={!person} onSelect={(s) => onChange({ date: selected, time: s.time })} />}
    </StepPage>
  )
}
