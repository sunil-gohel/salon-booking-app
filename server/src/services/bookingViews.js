// How a booking looks to the salon: the O3 card, shared by the owner API and the live events.
// Money is always paise; the client formats ₹.
import { toClock, utcToZoned } from '../lib/time.js'

// held / expired are never shown to the owner (docs/06 §4); cancelled only in the O6 list.
export const DAY_STATUSES = ['booked', 'waiting', 'in_chair', 'completed', 'no_show']

// "Haircut + 1" for the BookingCard; the drawer shows the full list.
export const serviceLabel = (items) =>
  items.length > 1 ? `${items[0].name} + ${items.length - 1}` : (items[0]?.name ?? '')

export function cardView(b, tz) {
  const waiting = b.status === 'waiting' && b.history.findLast((h) => h.status === 'waiting') // the last: it may have been moved from another day
  return {
    id: String(b._id),
    time: toClock(utcToZoned(b.start, tz).minutes),
    end: toClock(utcToZoned(b.end, tz).minutes),
    customer: b.customer.name,
    serviceLabel: serviceLabel(b.items),
    status: b.status,
    source: b.source,
    paidPaise: b.payment.paidPaise,
    dueAtSalonPaise: b.payment.dueAtSalonPaise,
    ...(waiting && { waitingSince: toClock(utcToZoned(waiting.at, tz).minutes) }), // "Priya · since 10:28"
  }
}
