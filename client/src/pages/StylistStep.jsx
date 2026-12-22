// C4 · Choose a stylist. Everything but the free times is known from the salon's answer, so the page is there at once.
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { OptionCard } from '../components/OptionCard.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { useAvailability } from '../lib/availability.js'
import { formatDayWord, formatPaise, formatTime, joinWords } from '../lib/format.js'
import { StepPage, totalsOf } from './StepPage.jsx'
import { CallButton } from './WithSalon.jsx'

const names = (services, last) => joinWords(services.map((s) => s.name), last)

/**
 * @param {object[]} picked  the chosen services
 * @param {string|null} staffId  from the URL; null = any
 * @param {(staffId: string|null) => void} onChange
 * @param {(staffId: string|null) => void} onContinue
 */
export function StylistStep({ salon, staff, picked, staffId, onChange, onBack, onContinue }) {
  const people = staff.map((s) => ({ ...s, cannot: picked.filter((service) => !s.serviceIds.includes(service.id)) }))
  const nobody = people.every((p) => p.cannot.length > 0)
  const { data, error, reload } = useAvailability(salon.slug, nobody ? null : `/next?serviceIds=${picked.map((s) => s.id).join(',')}`)

  // No line break inside "10:30 am" (\u00a0 = non-breaking space).
  const when = (slot) => `${formatDayWord(slot.date, data.today)} · ${formatTime(slot.start, salon.timezone).replace(' ', '\u00a0')}`
  const full = `No free time in the next ${salon.settings.bookingWindowDays} days`

  const options = people.map((p) => {
    if (p.cannot.length) return { ...p, disabled: true, description: `Doesn't do ${names(p.cannot, 'or')}` }
    const next = data?.staff.find((s) => s.staffId === p.id)?.next
    if (data && !next) return { ...p, disabled: true, description: full }
    const free = data ? `Next free: ${when(next)}` : error ? null : 'Finding the next free time…'
    return { ...p, disabled: false, description: [p.role, free].filter(Boolean).join(' · ') }
  })

  const noOne = nobody ? 'No stylist does all these services' : data && !data.any ? full : null
  const earliest = data?.any ? `Earliest: ${when(data.any)} with ${data.any.staffName}` : error ? 'We pick whoever is free first' : 'Finding the earliest time…'
  // An old link may name a stylist who left, cannot do these services or is full.
  const chosen = options.some((o) => o.id === staffId && !o.disabled) ? staffId : null

  const blocked = people.filter((p) => p.cannot.length)
  // The stylist who is one step away; removing every service is no advice.
  const [closest] = blocked.filter((p) => p.cannot.length < picked.length).sort((a, b) => a.cannot.length - b.cannot.length)
  const { summary, spoken, paise } = totalsOf(picked)

  return (
    <StepPage
      salon={salon}
      title="Choose a stylist"
      step={2}
      backLabel="Back to services"
      onBack={() => onBack(chosen)}
      footer={<StickyFooter summary={noOne ?? summary} total={formatPaise(paise)} spoken={noOne ?? spoken} disabled={Boolean(noOne)} onAction={() => onContinue(chosen)} />}
    >
      {error && (
        <>
          <Banner variant="error" title="Could not load free times" message="You can still choose a stylist and go on." />
          <Button variant="secondary" className="self-start" onClick={reload}>Retry</Button>
        </>
      )}
      <RadioGroup label="Stylist">
        <OptionCard
          name="stylist"
          title="Any available stylist"
          description={noOne ?? earliest}
          selected={!chosen}
          disabled={Boolean(noOne)}
          onSelect={() => onChange(null)}
        />
        <h2 className="text-body-strong text-text-secondary">Or pick a stylist</h2>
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
      {blocked.length > 0 && (
        <p className="text-caption text-text-secondary">
          Only stylists who can do all your services can be picked.
          {closest && ` To book ${closest.name}, go back and remove ${names(closest.cannot, 'and')}.`}
        </p>
      )}
      {noOne && <CallButton salon={salon} className="self-start" />}
    </StepPage>
  )
}
