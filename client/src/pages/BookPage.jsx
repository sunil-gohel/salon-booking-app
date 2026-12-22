// C3–C7 · Booking. The choices live in the URL (?services=id1,id2&staff=id&step=stylist), so back and refresh keep them.
import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ServiceCard } from '../components/ServiceCard.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { formatPaise } from '../lib/format.js'
import { Placeholder } from './Placeholder.jsx'
import { StepPage, totalsOf } from './StepPage.jsx'
import { StylistStep } from './StylistStep.jsx'
import { Bone, CallButton, NoServices, WithSalon } from './WithSalon.jsx'

const skeleton = (
  <>
    <Bone className="h-control w-1/2" />
    <Bone className="h-8" />
    {[1, 2, 3, 4].map((n) => <Bone key={n} className="h-16" />)}
  </>
)

const isBookable = (service) => service.staffNames.length > 0
// Not URLSearchParams: it would write the comma as %2C. No staff = any stylist.
const toSearch = (ids, { staff, step } = {}) =>
  (ids.length ? `?services=${ids.join(',')}${staff ? `&staff=${encodeURIComponent(staff)}` : ''}${step ? `&step=${step}` : ''}` : '')

function Services({ salon, categories, chosen, onChange, onContinue }) {
  const navigate = useNavigate()
  const all = categories.flatMap((c) => c.services)
  const none = chosen.length === 0
  const totals = totalsOf(all.filter((s) => chosen.includes(s.id)))
  const missing = none && 'Pick at least 1 service'

  return (
    <StepPage
      salon={salon}
      title="Choose services"
      step={1}
      backLabel="Back to salon"
      onBack={() => navigate(`/s/${salon.slug}`)}
      footer={all.length > 0 && (
        <StickyFooter summary={missing || totals.summary} total={formatPaise(totals.paise)} spoken={missing || totals.spoken} disabled={none} onAction={onContinue} />
      )}
    >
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
    </StepPage>
  )
}

function Booking({ salon, categories, staff }) {
  const { search } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(search)
  const wanted = (params.get('services') ?? '').split(',')
  // Menu order, and only what can be booked: an old link may name a service that is gone.
  const services = categories.flatMap((c) => c.services).filter(isBookable)
  const bookable = services.map((s) => s.id)
  const chosen = bookable.filter((id) => wanted.includes(id))
  const staffId = params.get('staff')
  const step = params.get('step')
  // Two quick taps can come before the URL has changed once: the second builds on the first.
  const latest = useRef(chosen)
  latest.current = chosen

  const toggle = (id) => {
    const now = latest.current
    latest.current = bookable.filter((x) => (x === id ? !now.includes(x) : now.includes(x)))
    navigate({ search: toSearch(latest.current, { staff: staffId }) }, { replace: true, preventScrollReset: true }) // replace: "back" leaves the page, not one tap
  }

  const go = (to) => navigate({ search: toSearch(chosen, to) })

  if (step === 'stylist' && chosen.length) {
    return (
      <StylistStep
        salon={salon}
        staff={staff}
        picked={services.filter((s) => chosen.includes(s.id))}
        staffId={staffId}
        onChange={(id) => navigate({ search: toSearch(chosen, { staff: id, step }) }, { replace: true, preventScrollReset: true })}
        onBack={(id) => go({ staff: id })}
        onContinue={(id) => go({ staff: id, step: 'time' })}
      />
    )
  }
  if (step === 'time' && chosen.length) return <Placeholder title="Choose a time" screen="C5 · Date & time" />
  return <Services salon={salon} categories={categories} chosen={chosen} onChange={toggle} onContinue={() => go({ staff: staffId, step: 'stylist' })} />
}

export const Component = () => <WithSalon skeleton={skeleton}>{(data) => <Booking {...data} />}</WithSalon>
