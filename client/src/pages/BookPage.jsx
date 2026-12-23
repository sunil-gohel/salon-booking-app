// C3–C7 · Booking. The choices live in the URL (?services=id1,id2&staff=any|id&date=…&time=10:30&step=time), so back and refresh keep them.
import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ServiceCard } from '../components/ServiceCard.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { formatPaise } from '../lib/format.js'
import { ConfirmStep } from './ConfirmStep.jsx'
import { StepPage, totalsOf } from './StepPage.jsx'
import { StylistStep } from './StylistStep.jsx'
import { TimeStep } from './TimeStep.jsx'
import { Bone, CallButton, NoServices, WithSalon } from './WithSalon.jsx'

const skeleton = (
  <>
    <Bone className="h-control w-1/2" />
    <Bone className="h-8" />
    {[1, 2, 3, 4].map((n) => <Bone key={n} className="h-16" />)}
  </>
)

const isBookable = (service) => service.staffNames.length > 0
// Not URLSearchParams: it would write the comma as %2C and "10:30" as "10%3A30".
const encode = (value) => encodeURIComponent(value).replaceAll('%2C', ',').replaceAll('%3A', ':')
function toSearch(ids, { staff, date, time, step } = {}) {
  if (!ids.length) return ''
  const all = Object.entries({ services: ids.join(','), staff, date, time, step })
  return `?${all.filter(([, v]) => v).map(([k, v]) => `${k}=${encode(v)}`).join('&')}`
}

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
  const { search, state } = useLocation()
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

  const picked = services.filter((s) => chosen.includes(s.id))
  const replace = (to) => navigate({ search: toSearch(chosen, to) }, { replace: true, preventScrollReset: true })
  const go = (to) => navigate({ search: toSearch(chosen, to) })

  if (step === 'stylist' && chosen.length) {
    return (
      <StylistStep
        salon={salon}
        staff={staff}
        picked={picked}
        staffId={staffId}
        onChange={(id) => replace({ staff: id ?? 'any', step })}
        onBack={(id) => go({ staff: id ?? 'any' })}
        onContinue={(id) => go({ staff: id ?? 'any', step: 'time' })}
      />
    )
  }
  // Changing the stylist or the services drops date and time (only C5 writes them): they belong to that choice.
  if ((step === 'time' || step === 'confirm') && chosen.length) {
    const person = staff.find((s) => s.id === staffId && chosen.every((id) => s.serviceIds.includes(id))) ?? null
    const at = { staff: person?.id ?? 'any' }
    const date = params.get('date'), time = params.get('time')
    if (step === 'confirm' && /^\d{4}-\d\d-\d\d$/.test(date) && /^\d\d:\d\d$/.test(time)) {
      const to = (what) => ({ search: toSearch(chosen, { ...at, ...what }) })
      const edit = { services: to(), stylist: to({ step: 'stylist' }), time: to({ date, time, step: 'time' }) }
      return (
        <ConfirmStep
          salon={salon}
          person={person}
          picked={picked}
          date={date}
          time={time}
          edit={edit}
          onBack={() => navigate(edit.time)}
          onTaken={() => navigate(edit.time, { replace: true, state: { taken: true } })}
          onBooked={(token, result) => navigate(`/m/${encodeURIComponent(token)}`, { replace: true, state: result })} // replace: "back" must not book again
        />
      )
    }
    return (
      <TimeStep
        salon={salon}
        person={person}
        picked={picked}
        date={date}
        time={time}
        taken={state?.taken === true}
        onChange={(when) => replace({ ...at, ...when, step: 'time' })}
        onBack={() => go({ ...at, step: 'stylist' })}
        onServices={() => go(at)}
        onContinue={(when) => go({ ...at, ...when, step: 'confirm' })}
      />
    )
  }
  return <Services salon={salon} categories={categories} chosen={chosen} onChange={toggle} onContinue={() => go({ staff: staffId ?? 'any', step: 'stylist' })} />
}

export const Component = () => <WithSalon skeleton={skeleton}>{(data) => <Booking {...data} />}</WithSalon>
