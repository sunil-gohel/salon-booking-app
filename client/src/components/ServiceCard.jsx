import { Check } from 'lucide-react'
import { formatPaise, speakDuration, speakPaise } from '../lib/format.js'

// Figma: ServiceCard (Selected × State). The whole card is the label of a native checkbox,
// so taps, Space and screen readers work by themselves. Only Enter is added.
const LOOK = {
  no: 'cursor-pointer border border-border-strong bg-bg-surface hovered:border-border-hover hovered:bg-bg-subtle pressed:bg-bg-subtle',
  yes: 'cursor-pointer border-width-strong border-brand-primary bg-brand-primary-muted hovered:bg-bg-subtle pressed:bg-bg-subtle',
  unavailable: 'cursor-not-allowed border border-border-default bg-bg-subtle text-text-disabled',
}
const BOX = {
  no: 'border-width-strong border-border-strong bg-bg-surface',
  yes: 'bg-brand-primary text-text-on-brand',
  unavailable: 'border-width-strong border-border-default bg-bg-surface',
}

/**
 * @param {string[]} staffNames  who does it
 * @param {string} [unavailable]  the reason; the card stays visible and readable but cannot be chosen
 * @param {() => void} onToggle
 */
export function ServiceCard({ name, durationMin, staffNames, pricePaise, selected = false, unavailable, onToggle, ...rest }) {
  const state = unavailable ? 'unavailable' : selected ? 'yes' : 'no'
  const who = staffNames.join(', ')
  const toggle = () => { if (!unavailable) onToggle() }
  return (
    <label className={`relative flex items-center gap-3 rounded-md px-4 py-3 outline-border-focus child-focused:outline-width-strong child-focused:outline-offset-2 ${LOOK[state]}`} {...rest}>
      <input
        type="checkbox"
        className="sr-only"
        checked={state === 'yes'}
        aria-disabled={unavailable ? true : undefined}
        onChange={toggle}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (!e.repeat) toggle()
        }}
      />
      <span className="sr-only">{`${name}, ${unavailable ?? `${speakDuration(durationMin)}, with ${who}`}, ${speakPaise(pricePaise)}`}</span>
      <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body-strong">{name}</span>
        <span className={`text-caption ${unavailable ? '' : 'text-text-secondary'}`}>{unavailable ?? `${durationMin} min · ${who}`}</span>
      </span>
      <span aria-hidden="true" className="text-price">{formatPaise(pricePaise)}</span>
      <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-sm ${BOX[state]}`}>
        {state === 'yes' && <Check className="size-icon-sm" />}
      </span>
    </label>
  )
}
