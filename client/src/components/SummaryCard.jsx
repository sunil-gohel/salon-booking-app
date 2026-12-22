import { useId } from 'react'
import { Link } from 'react-router'
import { formatDuration, formatPaise, speakDuration, speakPaise } from '../lib/format.js'

// 20px text, 44px touch target: the padding is taken back by the negative margin.
const Edit = ({ to, what }) => to && (
  <Link to={to} aria-label={`Edit ${what}`} className="-my-3 -mr-2 shrink-0 rounded-sm px-2 py-3 text-body-strong text-text-brand underline outline-border-focus focused:outline-width-strong focused:-outline-offset-2">Edit</Link>
)
const Money = ({ paise, className = '' }) => (
  <dd className={`shrink-0 ${className}`}>
    <span aria-hidden="true">{formatPaise(paise)}</span>
    <span className="sr-only">{speakPaise(paise)}</span>
  </dd>
)
const ROW = 'flex items-center justify-between gap-3'

/**
 * Figma: SummaryCard. The same card on C7, C8 and C9, so the numbers never look different.
 * @param {string} [when]  "Mon 14 Dec · 10:30 am – 12:15 pm"; missing = still loading
 * @param {{ name: string, pricePaise: number, durationMin: number }[]} items
 * @param {string} [split]  "Pay now ₹200 · At salon ₹1,419"
 * @param {{ services: object, stylist: object, time: object }} [edit]  links to the steps (C7 only)
 */
export function SummaryCard({ salonName, when, staffName, items, totalPaise, split, edit }) {
  const id = useId()
  const min = items.reduce((sum, i) => sum + i.durationMin, 0)
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 rounded-lg border border-border-default bg-bg-surface p-4">
      <h2 id={id} className="text-body-strong">{salonName}</h2>
      {edit ? (
        <>
          <div className={ROW}><p className="text-caption text-text-secondary">{when ?? 'Checking your time…'}</p><Edit to={edit.time} what="date and time" /></div>
          <div className={ROW}><p className="text-caption text-text-secondary">{staffName}</p><Edit to={edit.stylist} what="stylist" /></div>
        </>
      ) : <p className="text-caption text-text-secondary">{[when, staffName].filter(Boolean).join(' · ')}</p>}
      <hr className="border-t border-border-default" />
      {edit && <div className={ROW}><p className="text-caption text-text-secondary">Services</p><Edit to={edit.services} what="services" /></div>}
      <dl className="flex flex-col gap-2">
        {items.map((i) => (
          <div key={i.name} className={ROW}><dt className="min-w-0">{i.name}</dt><Money paise={i.pricePaise} /></div>
        ))}
        <div className={`${ROW} border-t border-border-default pt-2`}>
          <dt className="text-body-strong"><span aria-hidden="true">{`Total · ${formatDuration(min)}`}</span><span className="sr-only">{`Total, ${speakDuration(min)}`}</span></dt>
          <Money paise={totalPaise} className="text-price" />
        </div>
      </dl>
      {split && <p className="text-caption text-text-secondary">{split}</p>}
    </section>
  )
}
