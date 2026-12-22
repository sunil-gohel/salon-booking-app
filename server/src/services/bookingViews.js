// How a booking looks to the salon: the O3 card, shared by the owner API and the live events.
// Money is always paise; the client formats ₹.
import { toClock, utcToZoned } from '../lib/time.js'

// "Haircut + 1" for the BookingCard; the drawer shows the full list.
export const serviceLabel = (items) =>
  items.length > 1 ? `${items[0].name} + ${items.length - 1}` : (items[0]?.name ?? '')

export function cardView(b, tz) {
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
  }
}
