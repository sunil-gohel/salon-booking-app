// C2 · Salon page. The landing page of the salon's link and QR code. Notes: docs/figma-notes-c2-c3.md
import { useState } from 'react'
import { ButtonLink } from '../components/Button.jsx'
import { FooterBar } from '../components/StickyFooter.jsx'
import { formatPaise, speakDuration, speakPaise } from '../lib/format.js'
import { Bone, CallButton, NoServices, WithSalon } from './WithSalon.jsx'

const PREVIEW = 3

const skeleton = (
  <>
    <Bone className="h-8 w-1/2" />
    <Bone className="h-4 w-full" />
    <Bone className="h-control w-1/2" />
    {[1, 2, 3].map((n) => <Bone key={n} className="h-control" />)}
  </>
)

// One light image, no carousel: cheap phones on slow 4G.
function Photo({ src, name }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return null
  return <img src={src} alt={`Photo of ${name}`} loading="lazy" onError={() => setBroken(true)} className="aspect-[16/9] w-full rounded-md bg-bg-subtle object-cover" />
}

function Salon({ salon, categories }) {
  const services = categories.flatMap((c) => c.services)
  const book = `/s/${salon.slug}/book`
  const { line, area, city } = salon.address ?? {}
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-customer flex-1 flex-col gap-4 px-4 py-4 desktop:flex-none">
        <Photo src={salon.photos[0]} name={salon.name} />
        <div className="flex flex-col gap-1">
          <h1 className="text-heading-h2">{salon.name}</h1>
          <p className="text-text-secondary">{[line, area, city].filter(Boolean).join(', ')}</p>
          <p className={`flex items-center gap-2 text-body-strong ${salon.openNow.isOpen ? 'text-status-success' : 'text-text-secondary'}`}>
            <span aria-hidden="true" className="size-2 rounded-full bg-current" />
            {salon.openNow.label}
          </p>
        </div>
        <CallButton salon={salon} className="self-start" />
        {services.length === 0 ? <NoServices salon={salon} /> : (
          <ul aria-label="Services" className="flex flex-col gap-4">
            {services.slice(0, PREVIEW).map((s) => (
              <li key={s.id} className="flex flex-col gap-1">
                <span className="text-body-strong">{s.name}</span>
                <span className="sr-only">{`${speakDuration(s.durationMin)}, ${speakPaise(s.pricePaise)}`}</span>
                <span aria-hidden="true" className="text-text-secondary">{`${s.durationMin} min · ${formatPaise(s.pricePaise)}`}</span>
              </li>
            ))}
          </ul>
        )}
        {services.length > PREVIEW && <ButtonLink to={book} variant="ghost" className="self-start">{`See all ${services.length} services`}</ButtonLink>}
      </div>
      {services.length > 0 && <FooterBar><ButtonLink to={book} className="w-full">Book now</ButtonLink></FooterBar>}
    </main>
  )
}

export const Component = () => <WithSalon skeleton={skeleton}>{(data) => <Salon {...data} />}</WithSalon>
