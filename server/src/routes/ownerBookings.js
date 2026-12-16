// Owner daily work, endpoints 26–31 (docs/08 §2.6). Screens O3 Today, O4 drawer, O5 walk-in, O6 list.
// Registered on the /api/owner router, so requireOwner already ran and every
// query below is scoped to req.owner.salonId.
import mongoose from 'mongoose'
import { Booking, Staff } from '../models/index.js'
import { ApiError, badRequest } from '../lib/errors.js'
import { ownDoc, ownSalon } from '../lib/ownerScope.js'
import { isLocalDate, isObject } from '../lib/ownerInput.js'
import { addDays, toClock, utcToZoned, weekdayOf, zonedToUtc } from '../lib/time.js'
import { releaseBlocksFrom } from '../services/bookings.js'

// held / expired are never shown to the owner (docs/06 §4); cancelled only in the O6 list.
export const DAY_STATUSES = ['booked', 'waiting', 'in_chair', 'completed', 'no_show']
export const LIST_STATUSES = [...DAY_STATUSES, 'cancelled']

// Allowed status moves by the salon (docs/06 §4). Anything else → 409 INVALID_STATUS.
export const MOVES = {
  booked: ['waiting', 'in_chair', 'no_show'],
  waiting: ['in_chair'],
  in_chair: ['completed'],
}
export const MOVABLE = ['booked', 'waiting'] // can still be moved or cancelled

const invalidStatus = (from, to) => new ApiError(409, 'INVALID_STATUS', `A ${from.replace('_', ' ')} booking cannot become ${to.replace('_', ' ')}`)
const str = (v) => (typeof v === 'string' ? v.trim() : undefined) // ?q=a&q=b arrives as an array: ignore it

// "Haircut + 1" for the BookingCard; the drawer shows the full list.
export const serviceLabel = (items) =>
  items.length > 1 ? `${items[0].name} + ${items.length - 1}` : (items[0]?.name ?? '')

// What the salon may do next (O4 buttons). No-show only once the start has passed.
export function allowedActions(b, now = new Date()) {
  const moves = (MOVES[b.status] ?? []).filter((s) => s !== 'no_show' || now >= b.start)
  return [...moves, ...(MOVABLE.includes(b.status) ? ['move', 'cancel'] : [])]
}

// ---- views. Money is always paise; the client formats ₹ ----
function cardView(b, tz) {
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

function listView(b, tz, staffNames) {
  const start = utcToZoned(b.start, tz)
  return {
    ...cardView(b, tz),
    date: start.date,
    customer: { name: b.customer.name, ...(b.customer.phone && { phone: b.customer.phone }) },
    staffId: String(b.staffId),
    staffName: staffNames.get(String(b.staffId)),
  }
}

export async function detailView(b, salon) {
  const [staff, visitCount] = await Promise.all([
    Staff.findById(b.staffId, { name: 1 }).lean(),
    // "3rd visit" in O4: completed visits of this phone here. Walk-in without phone → unknown.
    b.customer.phone
      ? Booking.countDocuments({ salonId: salon._id, 'customer.phone': b.customer.phone, status: 'completed' })
      : null,
  ])
  return {
    ...listView(b, salon.timezone, new Map([[String(b.staffId), staff?.name]])),
    customer: { name: b.customer.name, ...(b.customer.phone && { phone: b.customer.phone }), ...(b.customer.email && { email: b.customer.email }) },
    startsAt: b.start,
    endsAt: b.end,
    items: b.items.map(({ name, durationMin, pricePaise }) => ({ name, durationMin, pricePaise })),
    totalPaise: b.totalPaise,
    payment: { mode: b.payment.mode, paidPaise: b.payment.paidPaise, dueAtSalonPaise: b.payment.dueAtSalonPaise },
    ...(b.cancelledBy && { cancelledBy: b.cancelledBy, cancelReason: b.cancelReason }),
    history: b.history.map(({ status, at, by }) => ({ status, at, by })),
    visitCount,
    allowedActions: allowedActions(b),
  }
}

// A booking of this salon that the owner may see (held / expired → 404).
export const ownBooking = (req) => ownDoc(Booking, req, 'Booking', { status: { $in: LIST_STATUSES } })

// Salon-local day → [start, end) in UTC
const dayRange = (date, tz) => ({ $gte: zonedToUtc(date, 0, tz), $lt: zonedToUtc(addDays(date, 1), 0, tz) })

export function registerBookingRoutes(router) {
  // 26. O3 Today: stats strip + one column per stylist for one salon-local date (default today)
  router.get('/today', async (req, res) => {
    const salon = await ownSalon(req)
    const tz = salon.timezone
    const now = new Date()
    const asked = str(req.query.date)
    if (asked !== undefined && !isLocalDate(asked)) throw badRequest('Use a date like 2026-12-21', ['date'])
    const date = asked ?? utcToZoned(now, tz).date

    const bookings = await Booking.find({ salonId: salon._id, start: dayRange(date, tz), status: { $in: DAY_STATUSES } })
      .sort({ start: 1, _id: 1 }).lean()
    // Active stylists, plus anyone who left but still has bookings that day.
    const staff = await Staff.find({
      salonId: salon._id,
      $or: [{ isActive: true }, { _id: { $in: bookings.map((b) => b.staffId) } }],
    }).sort({ sortOrder: 1, _id: 1 }).lean()

    const weekday = weekdayOf(date)
    const columns = staff.map((s) => ({
      id: String(s._id),
      name: s.name,
      isActive: s.isActive,
      breaks: s.breaks.filter((b) => b.day === weekday).map(({ start, end }) => ({ start, end })),
      bookings: bookings.filter((b) => String(b.staffId) === String(s._id)).map((b) => cardView(b, tz)),
    }))

    const count = (status) => bookings.filter((b) => b.status === status).length
    const stats = {
      booked: bookings.length,
      inChair: count('in_chair'),
      waiting: count('waiting'),
      toCheckOut: bookings.filter((b) => b.status === 'in_chair' && b.end <= now).length,
      // Money already with the salon: full price of finished visits + advances of the rest.
      takenPaise: bookings.reduce((t, b) => t + (b.status === 'completed' ? b.totalPaise : b.payment.paidPaise), 0),
    }
    res.json({ date, stats, staff: columns })
  })

  // 27. O6 bookings list: search + filters, paged, oldest first
  router.get('/bookings', async (req, res) => {
    const salon = await ownSalon(req)
    const tz = salon.timezone
    const q = str(req.query.q)
    const from = str(req.query.from)
    const to = str(req.query.to)
    const staffId = str(req.query.staffId)
    const status = str(req.query.status)
    const bad = []
    if (from !== undefined && !isLocalDate(from)) bad.push('from')
    if (to !== undefined && !isLocalDate(to)) bad.push('to')
    if (staffId !== undefined && !mongoose.isValidObjectId(staffId)) bad.push('staffId')
    if (status !== undefined && !LIST_STATUSES.includes(status)) bad.push('status')
    if (q !== undefined && q.length > 60) bad.push('q')
    const page = req.query.page === undefined ? 1 : Number(req.query.page)
    const limitRaw = req.query.limit === undefined ? 20 : Number(req.query.limit)
    if (!Number.isInteger(page) || page < 1) bad.push('page')
    if (!Number.isInteger(limitRaw) || limitRaw < 1) bad.push('limit')
    if (bad.length) throw badRequest('Please check the filters', bad)
    const limit = Math.min(limitRaw, 50)

    // Default: from today onwards (what's coming up).
    const start = { $gte: zonedToUtc(from ?? utcToZoned(new Date(), tz).date, 0, tz) }
    if (to) start.$lt = zonedToUtc(addDays(to, 1), 0, tz)
    const filter = { salonId: salon._id, start, status: status ?? { $in: LIST_STATUSES } }
    if (staffId) filter.staffId = staffId
    if (q) {
      // Escape regex characters, so "a+b(" is searched literally and cannot crash the query.
      const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const digits = q.replace(/[\s-]/g, '') // phones are stored without spaces
      filter.$or = [
        { 'customer.name': { $regex: escape(q), $options: 'i' } },
        ...(digits ? [{ 'customer.phone': { $regex: escape(digits) } }] : []),
      ]
    }

    const [rows, total, staff] = await Promise.all([
      Booking.find(filter).sort({ start: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Booking.countDocuments(filter),
      Staff.find({ salonId: salon._id }, { name: 1 }).lean(),
    ])
    const names = new Map(staff.map((s) => [String(s._id), s.name]))
    res.json({ bookings: rows.map((b) => listView(b, tz, names)), total, page })
  })

  // 28. O4 drawer: one booking + visit count + allowed actions
  router.get('/bookings/:id', async (req, res) => {
    const [salon, booking] = await Promise.all([ownSalon(req), ownBooking(req)])
    res.json({ booking: await detailView(booking, salon) })
  })

  // 29. Check in / start / complete / no-show
  router.patch('/bookings/:id/status', async (req, res) => {
    const body = isObject(req.body) ? req.body : {}
    const target = body.status
    if (!['waiting', 'in_chair', 'completed', 'no_show'].includes(target)) throw badRequest('Pick a valid status', ['status'])
    const [salon, booking] = await Promise.all([ownSalon(req), ownBooking(req)])
    if (!(MOVES[booking.status] ?? []).includes(target)) throw invalidStatus(booking.status, target)

    const now = new Date()
    if (target === 'no_show' && now < booking.start) {
      throw new ApiError(409, 'NO_SHOW_TOO_EARLY', 'You can mark a no-show once the start time has passed')
    }

    // Only if nobody changed it in the meantime (two phones at the counter).
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, salonId: salon._id, status: booking.status },
      { $set: { status: target }, $push: { history: { status: target, at: now, by: 'salon' } } },
      { returnDocument: 'after' },
    )
    if (!updated) throw invalidStatus(booking.status, target)
    if (target === 'completed' || target === 'no_show') await releaseBlocksFrom(updated._id, now)
    // TODO step 6: emit 'booking.updated' to Socket.io room salon:<salonId>

    res.json({ booking: await detailView(updated, salon) })
  })
}
