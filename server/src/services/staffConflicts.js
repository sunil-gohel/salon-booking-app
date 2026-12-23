// O8: which booked visits need the owner before a stylist's hours, breaks, leave, skills or "Works here" change
// (docs/08 §2.5). Only finds them. Nothing here moves or cancels a booking: that is for the owner to decide.
import { Booking } from '../models/index.js'
import { canDoAll, insideHours } from '../slots/availability.js'
import { toClock, utcToZoned } from '../lib/time.js'

/** What is wrong with this visit for this stylist. One reason is enough: the strongest comes first. */
function problem(salon, staff, visit) {
  if (!staff.isActive) return 'left'
  if (!canDoAll(staff, visit.serviceIds)) return 'skill'
  return insideHours(salon, staff, visit) ? null : 'hours'
}

/**
 * Visits to come that get a problem through the change. One that was there before does not come up again,
 * except when the stylist leaves: then every visit needs someone else.
 * @param {object} before  the stylist as saved  @param {object} after  with the changes
 */
export async function bookingsNeedingAttention(salon, before, after, now = new Date()) {
  const bookings = await Booking.find(
    { staffId: before._id, salonId: salon._id, status: { $in: ['booked', 'waiting'] }, end: { $gt: now } },
    { customer: 1, start: 1, end: 1, items: 1 },
  ).sort({ start: 1 }).lean()
  return bookings.flatMap((b) => {
    const { date, minutes: start } = utcToZoned(b.start, salon.timezone)
    const visit = { date, start, end: start + (b.end - b.start) / 60000, serviceIds: b.items.map((i) => i.serviceId) }
    const [was, reason] = [problem(salon, before, visit), problem(salon, after, visit)]
    if (!reason || reason === was || was === 'left') return []
    if (was === 'skill' && reason === 'hours') return [] // it had a worse problem already
    return [{ id: String(b._id), customer: b.customer.name, date, time: toClock(start), end: toClock(visit.end), reason }]
  })
}
