import { formatDate } from '../lib/format.js'
import { HiddenRadio } from './RadioGroup.jsx'

// Figma: DateChip. One day in the strip with its free times, so nobody opens an empty day.
// 66 wide, not 60 as in Figma: at 360 the fifth chip is then cut in half, which shows that there are more days.
const LOOK = {
  open: 'cursor-pointer border-border-strong bg-bg-surface hovered:border-border-hover hovered:bg-bg-subtle pressed:border-text-primary pressed:bg-bg-subtle',
  selected: 'cursor-pointer border-brand-primary bg-brand-primary text-text-on-brand',
  off: 'cursor-not-allowed border-border-default bg-bg-subtle text-text-disabled',
}
const WORD = { full: 'Full', closed: 'Closed' }

/**
 * @param {string} date  "2026-12-14", the salon's date
 * @param {'open'|'full'|'closed'} status  full and closed days stay visible, but cannot be selected
 */
export function DateChip({ name = 'date', date, status, free, selected = false, onSelect, ...rest }) {
  const off = status !== 'open'
  const look = selected ? 'selected' : off ? 'off' : 'open' // selected and full: its last time went a moment ago
  const spoken = formatDate(date) // "Mon 14 Dec"
  const [weekday, day] = spoken.split(' ')
  const strike = off ? 'line-through' : ''
  return (
    <label className={`relative flex h-[4.75rem] w-[4.125rem] shrink-0 flex-col items-center justify-center rounded-md border px-1 outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[look]}`} {...rest}>
      <HiddenRadio name={name} spoken={`${spoken}, ${off ? status : `${free} free time${free === 1 ? '' : 's'}`}`} selected={selected} disabled={off && !selected} onSelect={onSelect} />
      <span aria-hidden="true" className={`text-caption ${look === 'open' ? 'text-text-secondary' : ''}`}>{weekday}</span>
      <span aria-hidden="true" className={`text-heading-h3 ${strike}`}>{day}</span>
      <span aria-hidden="true" className={`text-caption ${look === 'open' ? 'text-status-success' : ''}`}>{WORD[status] ?? `${free} free`}</span>
    </label>
  )
}
