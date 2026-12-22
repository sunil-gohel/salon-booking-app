import { Check } from 'lucide-react'
import { formatClock } from '../lib/format.js'
import { HiddenRadio } from './RadioGroup.jsx'

// Figma: TimeSlotChip. The group (Morning …) says am or pm, so the chip does not; a screen reader hears it.
// Without such a group (C8) it says "10:30 am": `period`.
const LOOK = {
  free: 'cursor-pointer border border-border-strong bg-bg-surface hovered:border-[1.5px] hovered:border-brand-primary hovered:bg-brand-primary-subtle pressed:border-[1.5px] pressed:border-brand-primary pressed:bg-brand-primary-muted',
  selected: 'cursor-pointer border border-brand-primary bg-brand-primary text-text-on-brand',
  taken: 'cursor-not-allowed border border-border-default bg-bg-subtle text-text-disabled',
}

/**
 * @param {string} time  "14:45", the salon's clock
 * @param {string} [stylist]  shown when the customer chose "Any"
 * @param {boolean} [period]  show am / pm
 * @param {boolean} [taken]  someone else was faster
 */
export function TimeSlotChip({ name, time, stylist, selected = false, taken = false, period = false, onSelect, ...rest }) {
  const look = taken ? 'taken' : selected ? 'selected' : 'free'
  const spoken = formatClock(time)
  const second = taken ? 'Booked' : stylist
  return (
    <label className={`relative flex h-[3.25rem] w-[6rem] flex-col items-center justify-center rounded-md outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[look]}`} {...rest}>
      <HiddenRadio name={name} spoken={`${spoken}${taken ? ', booked' : stylist ? `, with ${stylist}` : ''}`} selected={selected} disabled={taken} onSelect={onSelect} />
      <span aria-hidden="true" className="flex items-center gap-1 text-body-strong">
        {look === 'selected' && <Check className="size-icon-sm" />}
        <span className={taken ? 'line-through' : ''}>{period ? spoken : spoken.split(' ')[0]}</span>
      </span>
      {second && <span aria-hidden="true" className={`max-w-full truncate px-2 text-caption ${look === 'selected' ? '' : 'text-text-secondary'}`}>{second}</span>}
    </label>
  )
}
