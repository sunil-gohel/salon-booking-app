import { formatClock, formatClockRange } from '../lib/format.js'
import { paymentLine } from '../lib/today.js'
import { StatusPill, statusWord } from './StatusPill.jsx'

export const bookingCardId = (id) => `booking-${id}`

/**
 * Figma: BookingCard. The whole card is one button that opens O4.
 * @param {object} booking  a card of GET /owner/today
 * @param {string} [staffName]  only where the list mixes stylists
 * @param {string} [when]  instead of the time, where the day is not clear: "Tue 15 Dec, 8:15 – 9:00 pm"
 * @param {string} [money]  instead of paymentLine(), e.g. for a refund
 */
export function BookingCard({ booking: b, staffName, when, money, onOpen, ...rest }) {
  return (
    <button
      type="button"
      id={bookingCardId(b.id)}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${b.customer}, ${when ?? `${formatClock(b.time)} to ${formatClock(b.end)}`}${staffName ? ` with ${staffName}` : ''}, ${statusWord(b.status)}`}
      className="flex w-full cursor-pointer flex-col gap-1 rounded-md border border-border-strong bg-bg-surface p-4 text-left outline-border-focus focused:outline-width-strong focused:outline-offset-2 hovered:border-border-hover hovered:bg-bg-subtle pressed:border-text-primary pressed:bg-bg-subtle"
      {...rest}
    >
      <span className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="text-body-strong">{[when ?? formatClockRange(b.time, b.end), staffName].filter(Boolean).join(' · ')}</span>
        <StatusPill status={b.status} />
      </span>
      <span className="text-heading-h3">{b.customer}</span>
      <span className="text-caption text-text-secondary">{b.serviceLabel}</span>
      <span className="text-caption">{money ?? paymentLine(b)}</span>
    </button>
  )
}
