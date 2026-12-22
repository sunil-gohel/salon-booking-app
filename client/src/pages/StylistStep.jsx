// C4 · Choose a stylist. Notes and states: docs/figma-notes-c4.md
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { OptionCard } from '../components/OptionCard.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { useAvailability } from '../lib/availability.js'
import { formatDayWord, formatPaise, formatTime, joinWords } from '../lib/format.js'
import { StepPage, totalsOf } from './StepPage.jsx'
import { Bone, WAKING_UP } from './WithSalon.jsx'

const names = (services, last) => joinWords(services.map((s) => s.name), last)

/**
 * @param {object[]} picked  the chosen services
 * @param {string|null} staffId  from the URL; null = any
 * @param {(staffId: string|null) => void} onChange
 * @param {(staffId: string|null) => void} onBack
 * @param {(staffId: string|null) => void} onContinue
 */
export function StylistStep({ salon, staff, picked, staffId, onChange, onBack, onContinue }) {
  const people = staff.map((s) => ({ ...s, cannot: picked.filter((service) => !s.serviceIds.includes(service.id)) }))
  const nobody = people.every((p) => p.cannot.length > 0)
  const { data, error, slow, reload } = useAvailability(salon.slug, nobody ? null : `/next?serviceIds=${picked.map((s) => s.id).join(',')}`)
  const loading = !nobody && !data && !error

  // No line break inside "10:30 am" (\u00a0 = non-breaking space).
  const when = (slot) => `${formatDayWord(slot.date, data.today)}, ${formatTime(slot.start, salon.timezone).replace(' ', '\u00a0')}`
  const full = `No free time in the next ${salon.settings.bookingWindowDays} days`

  const options = people.map((p) => {
    if (p.cannot.length) return { ...p, disabled: true, description: `Doesn't do ${names(p.cannot, 'or')}` }
    const next = data?.staff.find((s) => s.staffId === p.id)?.next
    return next ? { ...p, disabled: false, description: `Next free: ${when(next)}` } : { ...p, disabled: true, description: full }
  })

  const noOne = nobody ? 'No stylist does all of these together' : data && !data.any ? full : null
  // An old link may name a stylist who left, cannot do these services or is full.
  // Until the times are there, keep the choice: "back" must not lose it.
  const chosen = !data && !nobody ? staffId : options.some((o) => o.id === staffId && !o.disabled) ? staffId : null

  const blocked = people.filter((p) => p.cannot.length)
  // The stylist who is one step away; removing every service is no advice.
  const [closest] = blocked.filter((p) => p.cannot.length < picked.length).sort((a, b) => a.cannot.length - b.cannot.length)
  const { summary, spoken, paise } = totalsOf(picked)
  const problem = noOne ?? (error ? "Couldn't load free times" : loading ? 'Finding free times…' : null)
  const visits = picked.length === 2 ? 'two' : 'separate'
  const call = salon.phone ? ' The salon can also help on a call.' : ''

  return (
    <StepPage
      salon={salon}
      title="Choose a stylist"
      step={2}
      backLabel="Back to services"
      onBack={() => onBack(chosen)}
      footer={<StickyFooter summary={summary} total={formatPaise(paise)} spoken={problem ?? spoken} disabled={Boolean(problem)} onAction={() => onContinue(chosen)} />}
    >
      {loading && (
        <>
          {/* 68 and 66 high, like the real cards: nothing jumps when they come. */}
          <div aria-hidden="true" data-skeleton className="flex flex-col gap-3">
            <Bone className="h-[4.25rem]" />
            {[1, 2, 3].map((n) => <Bone key={n} className="h-[4.125rem]" />)}
          </div>
          <p role="status" className="text-caption text-text-secondary">{slow ? WAKING_UP : 'Finding free times…'}</p>
        </>
      )}
      {error && (
        <>
          <Banner variant="error" title="Couldn't load free times" message="Check your internet and try again. Your services are saved." />
          <Button variant="secondary" className="self-start" onClick={reload}>Try again</Button>
        </>
      )}
      {(data || nobody) && (
        <RadioGroup label="Stylist">
          <OptionCard
            name="stylist"
            title="Any available stylist"
            description={noOne ?? `Earliest: ${when(data.any)} · ${data.any.staffName}`}
            selected={!chosen}
            disabled={Boolean(noOne)}
            onSelect={() => onChange(null)}
          />
          {!noOne && <h2 className="text-body-strong text-text-secondary">Or pick a stylist</h2>}
          {options.map((o) => (
            <OptionCard
              key={o.id}
              name="stylist"
              title={o.name}
              description={o.description}
              selected={o.id === chosen}
              disabled={o.disabled}
              onSelect={() => onChange(o.id)}
            />
          ))}
        </RadioGroup>
      )}
      {data && !noOne && blocked.length > 0 && (
        <p className="text-caption text-text-secondary">
          Only stylists who can do all your services can be picked.
          {closest && ` To book ${closest.name}, go back and remove ${names(closest.cannot, 'and')}.`}
        </p>
      )}
      {noOne && (
        <>
          <Banner
            title={nobody ? `Book these as ${visits} visits` : 'Fully booked'}
            message={(nobody ? 'Or go back and remove one service.' : 'Fewer services may still fit in.') + call}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => onBack(chosen)}>Change services</Button>
            {salon.phone && <ButtonLink variant="ghost" href={`tel:${salon.phone}`}>Call salon</ButtonLink>}
          </div>
        </>
      )}
    </StepPage>
  )
}
