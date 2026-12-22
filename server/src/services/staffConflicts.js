// O8: which booked visits would fall outside a stylist's new hours, breaks or leave (docs/08 §2.5).
// Only finds them. Nothing here moves or cancels a booking: that is for the owner to decide.
import { Booking } from '../models/index.js'
import { insideHours } from '../slots/availability.js'
import { toClock, utcToZoned } from '../lib/time.js'

/**
 * Visits that are inside the hours now and would not be after the change.
 * @param {object} before  the stylist as saved  @param {object} after  with the changes
 */
export async function bookingsLeftOutside(salon, before, after, now = new Date()) {
  const bookings = await Booking.find(
    { staffId: before._id, salonId: salon._id, status: { $in: ['booked', 'waiting'] }, end: { $gt: now } },
    { customer: 1, start: 1, end: 1 },
  ).sort({ start: 1 }).lean()
  return bookings.flatMap((b) => {
    const { date, minutes: start } = utcToZoned(b.start, salon.timezone)
    const visit = { date, start, end: start + (b.end - b.start) / 60000 }
    const fits = (staff) => staff.isActive && insideHours(salon, staff, visit)
    if (!fits(before) || fits(after)) return []
    return [{ id: String(b._id), customer: b.customer.name, date, time: toClock(start), end: toClock(visit.end) }]
  })
}
