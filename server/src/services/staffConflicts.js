// O8: which booked visits need the owner before a stylist's hours, breaks, leave, skills or "Works here" change,
// and O9: before the salon's opening hours or closed dates change
// (docs/08 §2.5). Only finds them. Nothing here moves or cancels a booking: that is for the owner to decide.
import { Booking, Staff } from '../models/index.js'
import { ApiError } from '../lib/errors.js'
import { canDoAll, insideHours } from '../slots/availability.js'
import { toMinutes, utcToZoned, weekdayOf } from '../lib/time.js'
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


/** The same for the salon as a whole, whoever does the visit: is it open then? */
function salonProblem(salon, visit) {
  if ((salon.closedDates ?? []).includes(visit.date)) return 'closed_date'
  const open = salon.openingHours.find((h) => h.day === weekdayOf(visit.date) && !h.closed)
  if (!open) return 'salon_day'
  return visit.start < toMinutes(open.open) || visit.end > toMinutes(open.close) ? 'salon_hours' : null
}
const SALON_KIND = { closed_date: 2, salon_day: 2, salon_hours: 1 }

/** Booked visits to come that match, by time, with what the checks need: [{ booking, visit }] */
async function visitsToCome(salon, filter, now) {
  const bookings = await Booking.find({ ...filter, salonId: salon._id, status: { $in: ['booked', 'waiting'] }, end: { $gt: now } }).sort({ start: 1, _id: 1 }).lean()
  return bookings.map((booking) => {
    const { date, minutes: start } = utcToZoned(booking.start, salon.timezone)
    return { booking, visit: { date, start, end: start + (booking.end - booking.start) / 60000, serviceIds: booking.items.map((i) => i.serviceId) } }
  })
}
const row = ({ booking: b, visit }, salon, reason) => ({ ...cardView(b, salon.timezone), date: visit.date, services: b.items.map((i) => i.name), reason })

/**
 * Visits to come that get a problem through the change. One that was there before does not come up again,
 * except when the stylist leaves: then every visit needs someone else.
 * @param {object} before  the stylist as saved  @param {object} after  with the changes
 */
export async function bookingsNeedingAttention(salon, before, after, now = new Date()) {
  return (await visitsToCome(salon, { staffId: before._id }, now)).flatMap((v) => {
    const [was, reason] = [problem(salon, before, v.visit), problem(salon, after, v.visit)]
    if (!reason || (was && KIND[was] >= KIND[reason])) return []
    const cannotDo = v.booking.items.filter((i) => !canDoAll(after, [i.serviceId])).map((i) => i.name)
    return [{ ...row(v, salon, reason), ...(reason === 'skill' && { cannotDo }) }]
  })
}

/** The same for new opening hours or closed dates, with the visits of every stylist. */
export async function bookingsOutsideSalon(before, after, now = new Date()) {
  const found = (await visitsToCome(before, {}, now)).flatMap((v) => {
    const [was, reason] = [salonProblem(before, v.visit), salonProblem(after, v.visit)]
    return !reason || (was && SALON_KIND[was] >= SALON_KIND[reason]) ? [] : [{ v, reason }]
  })
  if (!found.length) return []
  const staff = await Staff.find({ salonId: before._id }, { name: 1 }).lean()
  const names = new Map(staff.map((s) => [String(s._id), s.name]))
  return found.map(({ v, reason }) => {
    const staffId = String(v.booking.staffId)
    return { ...row(v, before, reason), staffId, staffName: names.get(staffId) }
  })
}

/** 409 unless the owner has accepted every one of them. `accepted`: ids, from acceptBookings. */
export function mustBeAccepted(bookings, accepted) {
  if (bookings.every((b) => accepted.includes(b.id))) return
  const n = bookings.length
  throw new ApiError(409, 'BOOKINGS_NEED_ATTENTION', `${n} ${n === 1 ? 'booking needs' : 'bookings need'} your attention first`, { bookings })
}
