// C2 · Salon page. The landing page of the salon's link and QR code. Notes: docs/figma-notes-c2-c3.md
import { Check, Clock, IndianRupee } from 'lucide-react'
import { useState } from 'react'
import { ButtonLink } from '../components/Button.jsx'
import { DemoBanner } from '../components/DemoBanner.jsx'
import { FooterBar } from '../components/StickyFooter.jsx'
import { formatPaise, speakDuration, speakPaise } from '../lib/format.js'
import { Bone, ContactButtons, NoServices, WithSalon } from './WithSalon.jsx'

const PREVIEW = 3

const skeleton = (
  <>
    <Bone className="h-8" />
    <Bone className="h-5" />
    <Bone className="h-control" />
    <Bone className="h-[13rem] rounded-lg" />
    <Bone className="h-[6rem]" />
  </>
)

// One light image, no carousel: cheap phones on slow 4G.
function Photo({ src, name }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return null
  return <img src={src} alt={`Photo of ${name}`} loading="lazy" onError={() => setBroken(true)} className="aspect-[16/9] w-full rounded-md bg-bg-subtle object-cover" />
}

/** What a customer wants to know before the first tap, from the settings of the salon. */
function GoodToKnow({ settings: { cancellationHours: hours, advance, payAtSalonAllowed } }) {
  const now = advance?.enabled ? `${formatPaise(advance.amountPaise)} advance now` : 'Pay online'
  const lines = [
    [Check, 'Book in 4 steps. No app, no login.'],
    [Clock, `Free cancellation until ${hours ? `${hours} hour${hours === 1 ? '' : 's'} before` : 'your visit starts'}.`],
    [IndianRupee, payAtSalonAllowed ? `${now}, or pay at the salon.` : advance?.enabled ? `${now}, the rest at the salon.` : `${now} when you book.`],
  ]
  return (
    <section className="flex flex-col gap-2">
      <h2 id="good-to-know" className="text-body-strong">Good to know</h2>
      <ul aria-labelledby="good-to-know" className="flex flex-col gap-2">
        {lines.map(([Icon, text]) => (
          <li key={text} className="flex gap-2 text-text-secondary"><Icon aria-hidden="true" className="size-icon-md shrink-0" />{text}</li>
        ))}
      </ul>
    </section>
  )
}

function Salon({ salon, categories }) {
  const services = categories.flatMap((c) => c.services)
  const book = `/s/${salon.slug}/book`
  const { line, area, city } = salon.address ?? {}
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-customer flex-1 flex-col gap-4 px-4 py-4 desktop:flex-none">
        <DemoBanner salon={salon} />
        <Photo src={salon.photos[0]} name={salon.name} />
        <div className="flex flex-col gap-1">
          <h1 className="text-heading-h1 break-words">{salon.name}</h1>
          <p className="text-text-secondary">{[line, area, city].filter(Boolean).join(', ')}</p>
          <p className={`flex items-center gap-2 text-body-strong ${salon.openNow.isOpen ? 'text-status-success' : 'text-text-secondary'}`}>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
            {salon.openNow.label}
          </p>
        </div>
        {services.length === 0 && <NoServices salon={salon} />}
        <ContactButtons salon={salon} />
        {services.length > 0 && (
          <ul aria-label="Services" className="flex flex-col divide-y divide-border-default rounded-lg border border-border-default bg-bg-surface px-4 py-1">
            {services.slice(0, PREVIEW).map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-body-strong break-words">{s.name}</span>
                  <span aria-hidden="true" className="text-caption text-text-secondary">{`${s.durationMin} min`}</span>
                </span>
                <span className="sr-only">{`${speakDuration(s.durationMin)}, ${speakPaise(s.pricePaise)}`}</span>
                <span aria-hidden="true" className="shrink-0 text-price">{formatPaise(s.pricePaise)}</span>
              </li>
            ))}
          </ul>
        )}
        {services.length > PREVIEW && <ButtonLink to={book} variant="ghost">{`See all ${services.length} services`}</ButtonLink>}
        {services.length > 0 && <GoodToKnow settings={salon.settings} />}
      </div>
      {services.length > 0 && <FooterBar><ButtonLink to={book} className="w-full">Book now</ButtonLink></FooterBar>}
    </main>
  )
}

export const Component = () => <WithSalon skeleton={skeleton}>{(data) => <Salon {...data} />}</WithSalon>
