// O8: which booked visits need the owner before a stylist's hours, breaks, leave, skills or "Works here" change
// (docs/08 §2.5). Only finds them. Nothing here moves or cancels a booking: that is for the owner to decide.
import { Booking } from '../models/index.js'
import { canDoAll, insideHours } from '../slots/availability.js'
import { utcToZoned, weekdayOf } from '../lib/time.js'
import { cardView } from './bookingViews.js'

/** What is wrong with this visit for this stylist. One reason is enough: the strongest comes first. */
function problem(salon, staff, visit) {
  if (!staff.isActive) return 'left'
  if (!canDoAll(staff, visit.serviceIds)) return 'skill'
  if (insideHours(salon, staff, visit)) return null
  if (staff.leaves?.some((l) => l.date === visit.date)) return 'leave'
  if (!staff.weeklyHours.some((h) => h.day === weekdayOf(visit.date))) return 'day_off'
  return insideHours(salon, { ...staff, breaks: [] }, visit) ? 'break' : 'hours'
}
// Only another kind of problem is news: a visit that was too late and is now on a leave day had the wrong time before.
const KIND = { left: 3, skill: 2, leave: 1, day_off: 1, break: 1, hours: 1 }

/**
 * Visits to come that get a problem through the change. One that was there before does not come up again,
 * except when the stylist leaves: then every visit needs someone else.
 * @param {object} before  the stylist as saved  @param {object} after  with the changes
 */
export async function bookingsNeedingAttention(salon, before, after, now = new Date()) {
  const bookings = await Booking.find({ staffId: before._id, salonId: salon._id, status: { $in: ['booked', 'waiting'] }, end: { $gt: now } }).sort({ start: 1 }).lean()
  return bookings.flatMap((b) => {
    const { date, minutes: start } = utcToZoned(b.start, salon.timezone)
    const visit = { date, start, end: start + (b.end - b.start) / 60000, serviceIds: b.items.map((i) => i.serviceId) }
    const [was, reason] = [problem(salon, before, visit), problem(salon, after, visit)]
    if (!reason || (was && KIND[was] >= KIND[reason])) return []
    const cannotDo = b.items.filter((i) => !canDoAll(after, [i.serviceId])).map((i) => i.name)
    return [{ ...cardView(b, salon.timezone), date, services: b.items.map((i) => i.name), reason, ...(reason === 'skill' && { cannotDo }) }]
  })
}
