// Owner daily work, endpoints 26–31 (docs/08 §2.6). Screens O3 Today, O4 drawer, O5 walk-in, O6 list.
// Registered on the /api/owner router, so requireOwner already ran and every
// query below is scoped to req.owner.salonId.
import mongoose from 'mongoose'
import { Booking, Service, Staff, TimeBlock } from '../models/index.js'
import { ApiError, badRequest, notFound } from '../lib/errors.js'
import { ownDoc, ownSalon } from '../lib/ownerScope.js'
import { isLocalDate, isObject } from '../lib/ownerInput.js'
import { addDays, toClock, toMinutes, utcToZoned, weekdayOf, zonedToUtc } from '../lib/time.js'
import {
  SlotTakenError, claimBlocks, confirmedBlockExpiry, createBooking, releaseBlocksFrom,
} from '../services/bookings.js'
import { loadStaff, loadTaken } from '../services/availabilityData.js'
import { canDoAll, dayAvailability, nearbySlots } from '../slots/availability.js'
import { BLOCK_MIN } from '../slots/freeStarts.js'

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

// ---- helpers for move / free-now / walk-ins ----
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const PHONE = /^\+?\d[\d\s-]{8,14}$/ // same rule as the public booking form
const csv = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean)
const nextMark = (minutes) => Math.ceil(minutes / BLOCK_MIN) * BLOCK_MIN // 10:20 → 10:30, 10:30 → 10:30

// Services of THIS salon for owner work. Hidden ones are allowed: "shown online" only
// affects customers, the salon may still do it for a walk-in. Unknown / other salon → 404.
async function ownServices(salon, raw) {
  const ids = [...new Set(csv(raw))]
  if (!ids.length) throw badRequest('Pick at least one service', ['serviceIds'])
  if (!ids.every((x) => mongoose.isValidObjectId(x))) throw notFound('Service not found')
  const services = await Service.find({ _id: { $in: ids }, salonId: salon._id }).lean()
  if (services.length !== ids.length) throw notFound('Service not found')
  const order = new Map(ids.map((x, i) => [x, i]))
  services.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)))
  return { services, ids, totalMin: services.reduce((t, s) => t + s.durationMin, 0) }
}

// An active stylist of this salon by id, or 404 (also for ids of another salon).
function findStylist(staffList, staffId) {
  const s = staffList.find((x) => String(x._id) === String(staffId))
  if (!s) throw notFound('Stylist not found')
  return s
}

function slotTaken(salon, staffList, date, slots, wantedMinutes) {
  const names = new Map(staffList.map((s) => [String(s._id), s.name]))
  return new ApiError(409, 'SLOT_TAKEN', 'That time is taken — here are nearby times', {
    nearby: nearbySlots(slots, wantedMinutes).map((s) => ({
      time: toClock(s.minutes), start: zonedToUtc(date, s.minutes, salon.timezone), staffId: s.staffId, staffName: names.get(s.staffId),
    })),
  })
}

// Owner view of one day for some stylists: lead time 0, so the next 15-minute mark counts.
async function ownerDay({ salon, staffList, staffId = 'any', serviceIds, totalMin, date, now, ignoreBookingId }) {
  const nowLocal = utcToZoned(now, salon.timezone)
  const takenFor = await loadTaken(salon, staffList, date, date, now, { ignoreBookingId })
  return dayAvailability({ salon, staffList, serviceIds, totalMin, date, now: nowLocal, taken: takenFor(date), staffId, leadMin: 0 })
}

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

  // 30a. Move to another stylist and/or time (O3 drag, O4 "Move to…")
  router.post('/bookings/:id/move', async (req, res) => {
    const body = isObject(req.body) ? req.body : {}
    if (typeof body.start !== 'string' || Number.isNaN(Date.parse(body.start))) throw badRequest('Pick a new time', ['start'])
    const [salon, booking] = await Promise.all([ownSalon(req), ownBooking(req)])
    if (!MOVABLE.includes(booking.status)) throw new ApiError(409, 'INVALID_STATUS', 'Only booked or waiting bookings can be moved')

    const staffList = await loadStaff(salon)
    const staff = findStylist(staffList, body.staffId ?? booking.staffId)
    const serviceIds = booking.items.map((i) => String(i.serviceId))
    if (!canDoAll(staff, serviceIds)) throw badRequest(`${staff.name} does not do all services of this booking`, ['staffId'])

    const now = new Date()
    const start = new Date(body.start)
    const totalMin = (booking.end - booking.start) / 60000
    const end = new Date(start.getTime() + totalMin * 60000)
    const local = utcToZoned(start, salon.timezone)
    // The booking's own blocks count as free, so it can shift by 15 minutes.
    const check = () => ownerDay({ salon, staffList: [staff], staffId: staff._id, serviceIds, totalMin, date: local.date, now, ignoreBookingId: booking._id })
    const day = await check()
    if (!day.slots.some((s) => s.minutes === local.minutes)) throw slotTaken(salon, staffList, local.date, day.slots, local.minutes)

    // Swap the blocks. If the new ones are taken in the meantime (E11000),
    // put the old ones back so the booking keeps its original time.
    const oldBlocks = await TimeBlock.find({ bookingId: booking._id }).lean()
    await TimeBlock.deleteMany({ bookingId: booking._id })
    const restoreOld = async () => {
      if (!oldBlocks.length) return
      try {
        await TimeBlock.insertMany(oldBlocks, { ordered: false })
      } catch (err) {
        console.error(`Could not restore blocks of booking ${booking._id}`, err) // someone took the old time in between
      }
    }
    try {
      await claimBlocks({ _id: booking._id, staffId: staff._id, start, end }, confirmedBlockExpiry(end), now)
    } catch (err) {
      await restoreOld()
      if (err instanceof SlotTakenError) throw slotTaken(salon, staffList, local.date, (await check()).slots, local.minutes)
      throw err
    }

    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, salonId: salon._id, status: { $in: MOVABLE } },
      { $set: { staffId: staff._id, start, end }, $push: { history: { status: 'moved', at: now, by: 'salon' } } },
      { returnDocument: 'after' },
    )
    if (!updated) { // status changed meanwhile (e.g. cancelled on another phone): undo the swap
      await TimeBlock.deleteMany({ bookingId: booking._id })
      await restoreOld()
      throw new ApiError(409, 'INVALID_STATUS', 'This booking changed meanwhile. Please refresh.')
    }
    // TODO step 6: emit 'booking.updated' to Socket.io room salon:<salonId>
    res.json({ booking: await detailView(updated, salon) })
  })

  // 30b. Salon cancels (O4). Salon cancel = full refund, no fee (CLAUDE.md product rule).
  router.post('/bookings/:id/cancel', async (req, res) => {
    const body = isObject(req.body) ? req.body : {}
    if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 200)) throw badRequest('Reason is too long', ['reason'])
    const [salon, booking] = await Promise.all([ownSalon(req), ownBooking(req)])
    if (!MOVABLE.includes(booking.status)) throw new ApiError(409, 'INVALID_STATUS', 'Only booked or waiting bookings can be cancelled')

    const set = { status: 'cancelled', cancelledBy: 'salon', ...(body.reason?.trim() && { cancelReason: body.reason.trim() }) }
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, salonId: salon._id, status: { $in: MOVABLE } },
      { $set: set, $push: { history: { status: 'cancelled', at: new Date(), by: 'salon' } } },
      { returnDocument: 'after' },
    )
    if (!updated) throw new ApiError(409, 'INVALID_STATUS', 'This booking changed meanwhile. Please refresh.')
    await TimeBlock.deleteMany({ bookingId: updated._id }) // the slot is bookable again right away

    const paid = updated.payment.paidPaise
    // TODO step 5: start the Razorpay refund of `paid` and store refundId on the payment.
    // TODO step 6: emit 'booking.updated' to Socket.io room salon:<salonId>
    res.json({
      booking: await detailView(updated, salon),
      ...(paid > 0 && { refund: { pending: true, amountPaise: paid } }),
    })
  })

  // 31a. O5 "Who's free now?" (docs/07 §7): free at the next 15-minute mark, else the next free time today
  router.get('/free-now', async (req, res) => {
    const salon = await ownSalon(req)
    const { ids, totalMin } = await ownServices(salon, req.query.serviceIds)
    const staffList = (await loadStaff(salon)).filter((s) => canDoAll(s, ids))
    const now = new Date()
    const nowLocal = utcToZoned(now, salon.timezone)
    const mark = nextMark(nowLocal.minutes)
    const takenFor = await loadTaken(salon, staffList, nowLocal.date, nowLocal.date, now)

    const staff = staffList.map((s) => {
      const day = dayAvailability({
        salon, staffList, serviceIds: ids, totalMin, date: nowLocal.date, now: nowLocal,
        taken: takenFor(nowLocal.date), staffId: s._id, leadMin: 0,
      })
      const first = day.slots[0]?.minutes // slots start at the next mark at the earliest
      return first === mark
        ? { staffId: String(s._id), name: s.name, free: true }
        : { staffId: String(s._id), name: s.name, free: false, nextTime: first === undefined ? null : toClock(first) }
    })
    res.json({ time: toClock(mark), totalMin, staff })
  })

  // 31b. O5 add walk-in: "now" = next 15-minute mark (in chair) or "HH:mm" later today (booked)
  router.post('/walk-ins', async (req, res) => {
    const body = isObject(req.body) ? req.body : {}
    const customer = isObject(body.customer) ? body.customer : {}
    const bad = []
    if (body.start !== 'now' && !(typeof body.start === 'string' && HHMM.test(body.start))) bad.push('start')
    if (customer.name !== undefined && (typeof customer.name !== 'string' || customer.name.length > 60)) bad.push('customer.name')
    const phoneGiven = customer.phone !== undefined && customer.phone !== ''
    if (phoneGiven && !(typeof customer.phone === 'string' && PHONE.test(customer.phone))) bad.push('customer.phone')
    if (bad.length) throw badRequest('Please check the highlighted fields', bad)

    const salon = await ownSalon(req)
    const { services, ids, totalMin } = await ownServices(salon, body.serviceIds)
    const staffList = await loadStaff(salon)
    const staffId = body.staffId === undefined || body.staffId === 'any' ? 'any' : String(findStylist(staffList, body.staffId)._id)

    const now = new Date()
    const nowLocal = utcToZoned(now, salon.timezone)
    const minutes = body.start === 'now' ? nextMark(nowLocal.minutes) : toMinutes(body.start)
    const check = () => ownerDay({ salon, staffList, staffId, serviceIds: ids, totalMin, date: nowLocal.date, now })
    const day = await check()
    const slot = day.slots.find((s) => s.minutes === minutes)
    if (!slot) throw slotTaken(salon, staffList, nowLocal.date, day.slots, minutes)

    let booking
    try {
      booking = await createBooking({
        salon, staffId: slot.staffId, services, start: zonedToUtc(nowLocal.date, minutes, salon.timezone), now,
        customer: {
          name: customer.name?.trim() || 'Walk-in',
          ...(phoneGiven && { phone: customer.phone.replace(/[\s-]/g, '') }),
        },
        paymentMode: 'at_salon',
        source: 'walk_in',
        status: body.start === 'now' ? 'in_chair' : 'booked',
        by: 'salon',
      })
    } catch (err) {
      if (err instanceof SlotTakenError) throw slotTaken(salon, staffList, nowLocal.date, (await check()).slots, minutes)
      throw err
    }
    // TODO step 6: emit 'booking.created' to Socket.io room salon:<salonId>
    res.status(201).json({ booking: await detailView(booking, salon) })
  })
}
