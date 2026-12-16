// Loads what the pure availability code needs from MongoDB (3 queries, docs/07 §6).
import mongoose from 'mongoose'
import { Salon, Service, Staff, TimeBlock } from '../models/index.js'
import { ApiError, badRequest, notFound } from '../lib/errors.js'
import { toClock, utcToZoned, zonedToUtc, addDays } from '../lib/time.js'
import { nearbySlots } from '../slots/availability.js'

export async function loadLiveSalon(slug) {
  const salon = await Salon.findOne({ slug: String(slug).toLowerCase(), isLive: true }).lean()
  if (!salon) throw notFound('Salon not found')
  return salon
}

// Validates the selected services: same salon, active, at least one.
export async function loadServices(salon, serviceIds) {
  const ids = [...new Set((serviceIds ?? []).map(String).filter(Boolean))]
  if (!ids.length) throw badRequest('Pick at least one service', ['serviceIds'])
  if (!ids.every((x) => mongoose.isValidObjectId(x))) throw badRequest('Unknown service', ['serviceIds'])
  const services = await Service.find({ _id: { $in: ids }, salonId: salon._id, isActive: true }).lean()
  if (services.length !== ids.length) throw new ApiError(400, 'VALIDATION_ERROR', 'One of the services is not available', { fields: ['serviceIds'] })
  const order = new Map(ids.map((x, i) => [x, i]))
  services.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)))
  return { services, ids, totalMin: services.reduce((t, s) => t + s.durationMin, 0), totalPaise: services.reduce((t, s) => t + s.pricePaise, 0) }
}

// Sorted by the owner's order, so every caller (C3 staff names, C4 list,
// "Any stylist" tie-break) sees stylists in the same order.
export const loadStaff = (salon) =>
  Staff.find({ salonId: salon._id, isActive: true }).sort({ sortOrder: 1, _id: 1 }).lean()

// Taken block starts per stylist per local date, for dates [from, to] inclusive.
// Hold blocks whose expiresAt has passed are ignored (TTL cleaner can be ~1 min late, docs/07 rule 7).
// `ignoreBookingId`: treat that booking's own blocks as free (owner moves a booking by 15 min).
export async function loadTaken(salon, staffList, from, to, now = new Date(), { ignoreBookingId } = {}) {
  const tz = salon.timezone
  const rangeStart = zonedToUtc(from, 0, tz)
  const rangeEnd = zonedToUtc(addDays(to, 1), 0, tz)
  const blocks = await TimeBlock.find({
    staffId: { $in: staffList.map((s) => s._id) },
    start: { $gte: rangeStart, $lt: rangeEnd },
    expiresAt: { $gt: now },
    ...(ignoreBookingId && { bookingId: { $ne: ignoreBookingId } }),
  }, { staffId: 1, start: 1 }).lean()
  const byDate = new Map() // date → Map(staffId → Set(minutes))
  for (const b of blocks) {
    const local = utcToZoned(b.start, tz)
    if (!byDate.has(local.date)) byDate.set(local.date, new Map())
    const day = byDate.get(local.date)
    const key = String(b.staffId)
    if (!day.has(key)) day.set(key, new Set())
    day.get(key).add(local.minutes)
  }
  return (date) => byDate.get(date) ?? new Map()
}

// 409 SLOT_TAKEN with up to 6 nearby free starts (C5/C7 chips, O3 move, walk-ins, rebook).
export function slotTakenError(salon, staffList, date, slots, wantedMinutes, message = 'That time is taken — here are nearby times') {
  const names = new Map(staffList.map((s) => [String(s._id), s.name]))
  return new ApiError(409, 'SLOT_TAKEN', message, {
    nearby: nearbySlots(slots, wantedMinutes).map((s) => ({
      time: toClock(s.minutes), start: zonedToUtc(date, s.minutes, salon.timezone), staffId: s.staffId, staffName: names.get(s.staffId),
    })),
  })
}
