// C3–C7 · Booking. The choices live in the URL (?services=id1,id2&step=stylist), so back and refresh keep them.
import { ChevronLeft } from 'lucide-react'
import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { IconButton } from '../components/IconButton.jsx'
import { ServiceCard } from '../components/ServiceCard.jsx'
import { Stepper } from '../components/Stepper.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { formatDuration, formatPaise, speakDuration, speakPaise } from '../lib/format.js'
import { Placeholder } from './Placeholder.jsx'
import { Bone, CallButton, NoServices, WithSalon } from './WithSalon.jsx'

const skeleton = (
  <>
    <Bone className="h-control w-1/2" />
    <Bone className="h-8" />
    {[1, 2, 3, 4].map((n) => <Bone key={n} className="h-16" />)}
  </>
)

const isBookable = (service) => service.staffNames.length > 0
// Not URLSearchParams: it would write the comma as %2C.
const toSearch = (ids, step) => (ids.length ? `?services=${ids.join(',')}${step ? `&step=${step}` : ''}` : '')

function Services({ salon, categories, chosen, onChange, onContinue }) {
  const navigate = useNavigate()
  const all = categories.flatMap((c) => c.services)
  const picked = all.filter((s) => chosen.includes(s.id))
  const min = picked.reduce((sum, s) => sum + s.durationMin, 0)
  const paise = picked.reduce((sum, s) => sum + s.pricePaise, 0)
  const count = `${picked.length} service${picked.length === 1 ? '' : 's'}`
  const none = picked.length === 0

  return (
    <main className="flex min-h-dvh flex-col">
      <header className="border-b border-border-default bg-bg-surface">
        <div className="mx-auto flex w-full max-w-[768px] flex-col gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <IconButton icon={ChevronLeft} label="Back to salon" onClick={() => navigate(`/s/${salon.slug}`)} />
            <div className="min-w-0 flex-1">
              <h1 className="text-heading-h3">Choose services</h1>
              <p className="text-caption text-text-secondary">{[salon.name, salon.address?.area].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <Stepper current={1} />
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[768px] flex-1 flex-col gap-3 px-4 py-4 desktop:flex-none">
        {all.length === 0 && <><NoServices salon={salon} /><CallButton salon={salon} className="self-start" /></>}
        {categories.map((c) => (
          <fieldset key={c.name} className="min-w-0">
            <legend className="mb-3 text-body-strong text-text-secondary">{c.name}</legend>
            <div className="flex flex-col gap-3">
              {c.services.map((s) => (
                <ServiceCard
                  key={s.id}
                  {...s}
                  selected={chosen.includes(s.id)}
                  unavailable={isBookable(s) ? undefined : 'Not available right now'}
                  onToggle={() => onChange(s.id)}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {all.length > 0 && (
        <StickyFooter
          summary={none ? 'Pick at least 1 service' : `${count} · ${formatDuration(min)}`}
          total={formatPaise(paise)}
          spoken={none ? 'Pick at least 1 service' : `${count}, ${speakDuration(min)}, ${speakPaise(paise)}`}
          disabled={none}
          onAction={onContinue}
        />
      )}
    </main>
  )
}

function Booking({ salon, categories }) {
  const { search } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(search)
  const wanted = (params.get('services') ?? '').split(',')
  // Menu order, and only what can be booked: an old link may name a service that is gone.
  const bookable = categories.flatMap((c) => c.services).filter(isBookable).map((s) => s.id)
  const chosen = bookable.filter((id) => wanted.includes(id))
  // Two quick taps can come before the URL has changed once: the second builds on the first.
  const latest = useRef(chosen)
  latest.current = chosen

  const toggle = (id) => {
    const now = latest.current
    latest.current = bookable.filter((x) => (x === id ? !now.includes(x) : now.includes(x)))
    navigate({ search: toSearch(latest.current) }, { replace: true, preventScrollReset: true }) // replace: "back" leaves the page, not one tap
  }

  if (params.get('step') === 'stylist' && chosen.length) return <Placeholder title="Choose a stylist" screen="C4 · Stylist" />
  return <Services salon={salon} categories={categories} chosen={chosen} onChange={toggle} onContinue={() => navigate({ search: toSearch(chosen, 'stylist') })} />
}

export const Component = () => <WithSalon skeleton={skeleton}>{(data) => <Booking {...data} />}</WithSalon>
