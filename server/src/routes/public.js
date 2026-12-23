// Public customer endpoints (docs/08 §2.1, §3.1–§3.4). No login. Manage link: routes/manage.js.
import { Router } from 'express'
import { Booking, Payment, Service, Staff, TimeBlock } from '../models/index.js'
import { ApiError, badRequest } from '../lib/errors.js'
import { addDays, dayLabel, toClock, toMinutes, utcToZoned, weekdayOf, zonedToUtc } from '../lib/time.js'
import { canDoAll, dayAvailability, groupOf, nearbySlots, salonClosed } from '../slots/availability.js'
import { loadLiveSalon, loadServices, loadStaff, loadTaken } from '../services/availabilityData.js'
import { bookingForKey, createBooking, isDuplicateKey, publicBooking, stillWorking, SlotTakenError, HOLD_MS } from '../services/bookings.js'
import { emailConfirmed } from '../services/bookingEmails.js'
import { bookingCreated } from '../services/events.js'
import { manageTokenFor } from '../lib/manageToken.js'

export const publicRouter = Router()

const PAYMENT_MODES = ['advance', 'full', 'at_salon']
const csv = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => x.trim()).filter(Boolean)
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

export function openNow(salon, now) {
  const local = utcToZoned(now, salon.timezone)
  const hoursOn = (date) => (salonClosed(salon, date) ? null : salon.openingHours.find((h) => h.day === weekdayOf(date)))
  const fmt = (clock) => { const [h, m] = clock.split(':'); return `${((Number(h) + 11) % 12) + 1}:${m} ${h < 12 ? 'am' : 'pm'}` }
  const today = hoursOn(local.date)
  if (today && local.minutes >= toMinutes(today.open) && local.minutes < toMinutes(today.close)) return { isOpen: true, label: `Open now · Closes ${fmt(today.close)}` }
  // The next opening within two weeks. Later (a long holiday) there is no promise.
  for (let i = today && local.minutes < toMinutes(today.open) ? 0 : 1; i <= 14; i += 1) {
    const date = addDays(local.date, i)
    const hours = hoursOn(date)
    const day = ['today', 'tomorrow'][i] ?? (i < 7 ? dayLabel(date).split(' ')[0] : `${dayLabel(date)},`) // "Mon", from a week on "Mon 28,"
    if (hours) return { isOpen: false, label: `Closed now · Opens ${day} ${fmt(hours.open)}` }
  }
  return { isOpen: false, label: 'Closed now' }
}

// 2. GET /api/salons/:slug — loads C2, C3, C4 in one request (slow 4G)
publicRouter.get('/salons/:slug', async (req, res) => {
  const salon = await loadLiveSalon(req.params.slug)
  const staffList = await loadStaff(salon)
  const services = await Service.find({ salonId: salon._id, isActive: true }).sort({ sortOrder: 1 }).lean()
  const namesFor = (serviceId) => staffList.filter((s) => s.serviceIds.some((x) => String(x) === String(serviceId))).map((s) => s.name)
  const categories = []
  for (const s of services) {
    const name = s.category || 'Services'
    let cat = categories.find((c) => c.name === name)
    if (!cat) categories.push((cat = { name, services: [] }))
    cat.services.push({ id: String(s._id), name: s.name, durationMin: s.durationMin, pricePaise: s.pricePaise, staffNames: namesFor(s._id) })
  }
  res.set('Cache-Control', 'public, max-age=60').json({
    salon: {
      name: salon.name, slug: salon.slug, address: salon.address, phone: salon.phone, timezone: salon.timezone,
      openNow: openNow(salon, new Date()),
      paymentProvider: req.app.locals.razorpay.demo ? 'demo' : 'razorpay', // demo: C7 does not load Razorpay's script
      settings: { cancellationHours: salon.settings.cancellationHours, bookingWindowDays: salon.settings.bookingWindowDays, advance: salon.settings.advance, payAtSalonAllowed: salon.settings.payAtSalonAllowed },
      photos: salon.photos ?? [],
      ...(salon.isDemo && { isDemo: true }), // C2–C7 show the "Demo salon" banner
    },
    categories,
    staff: staffList.map((s) => ({ id: String(s._id), name: s.name, role: s.role, serviceIds: s.serviceIds.map(String) })),
  })
})

async function availabilityContext(req) {
  const salon = await loadLiveSalon(req.params.slug)
  const { ids, totalMin, totalPaise } = await loadServices(salon, csv(req.query.serviceIds))
  const staffList = await loadStaff(salon)
  const staffId = req.query.staffId && req.query.staffId !== 'any' ? String(req.query.staffId) : 'any'
  if (staffId !== 'any' && !staffList.some((s) => String(s._id) === staffId)) throw badRequest('Unknown stylist', ['staffId'])
  const now = new Date()
  return { salon, ids, totalMin, totalPaise, staffList, staffId, now, nowLocal: utcToZoned(now, salon.timezone) }
}

// 3. GET /api/salons/:slug/availability/days — C5 date strip
publicRouter.get('/salons/:slug/availability/days', async (req, res) => {
  const c = await availabilityContext(req)
  const from = isDate(req.query.from) && req.query.from > c.nowLocal.date ? req.query.from : c.nowLocal.date
  const last = addDays(c.nowLocal.date, c.salon.settings.bookingWindowDays - 1)
  const dates = []
  for (let d = from; d <= last; d = addDays(d, 1)) dates.push(d)
  const takenFor = await loadTaken(c.salon, c.staffList, from, last, c.now)
  const days = dates.map((date) => {
    const r = dayAvailability({ salon: c.salon, staffList: c.staffList, serviceIds: c.ids, totalMin: c.totalMin, date, now: c.nowLocal, taken: takenFor(date), staffId: c.staffId })
    return { date, label: dayLabel(date), status: r.status, free: r.slots.length }
  })
  res.json({ totalMin: c.totalMin, days })
})

// 4. GET /api/salons/:slug/availability?date= — C5 time chips, C4 "fastest"
publicRouter.get('/salons/:slug/availability', async (req, res) => {
  const c = await availabilityContext(req)
  const date = req.query.date
  if (!isDate(date)) throw badRequest('Pick a date (YYYY-MM-DD)', ['date'])
  const last = addDays(c.nowLocal.date, c.salon.settings.bookingWindowDays - 1)
  const takenFor = await loadTaken(c.salon, c.staffList, date, date, c.now)
  const r = date > last
    ? { status: 'closed', slots: [] }
    : dayAvailability({ salon: c.salon, staffList: c.staffList, serviceIds: c.ids, totalMin: c.totalMin, date, now: c.nowLocal, taken: takenFor(date), staffId: c.staffId })
  const names = new Map(c.staffList.map((s) => [String(s._id), s.name]))
  const toSlot = (s) => ({ time: toClock(s.minutes), start: zonedToUtc(date, s.minutes, c.salon.timezone), staffId: s.staffId, staffName: names.get(s.staffId) })
  const groups = ['Morning', 'Afternoon', 'Evening'].map((name) => ({ name, slots: r.slots.filter((s) => groupOf(s.minutes) === name).map(toSlot) }))
  res.json({ date, status: r.status, totalMin: c.totalMin, totalPaise: c.totalPaise, groups, fastest: r.slots[0] ? toSlot(r.slots[0]) : null })
})

// 4b. GET /api/salons/:slug/availability/next — C4: the first free time of "any" and of each stylist
// who can do all services, in one request instead of two per stylist.
publicRouter.get('/salons/:slug/availability/next', async (req, res) => {
  const c = await availabilityContext(req)
  const from = c.nowLocal.date
  const last = addDays(from, c.salon.settings.bookingWindowDays - 1)
  const able = c.staffList.filter((s) => canDoAll(s, c.ids))
  const takenFor = await loadTaken(c.salon, able, from, last, c.now)
  const firstFree = (staffId) => {
    for (let date = from; date <= last; date = addDays(date, 1)) {
      const { slots: [s] } = dayAvailability({ salon: c.salon, staffList: able, serviceIds: c.ids, totalMin: c.totalMin, date, now: c.nowLocal, taken: takenFor(date), staffId })
      if (s) return { date, time: toClock(s.minutes), start: zonedToUtc(date, s.minutes, c.salon.timezone), staffId: s.staffId, staffName: able.find((x) => String(x._id) === s.staffId).name }
    }
    return null
  }
  // `today` in the salon's city: the client says "Today" / "Tomorrow" without trusting the phone's clock.
  res.json({ today: from, totalMin: c.totalMin, any: firstFree('any'), staff: able.map((s) => ({ staffId: String(s._id), next: firstFree(s._id) })) })
})

// 5. POST /api/bookings — C7 Confirm & pay
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

// What the client needs to open the checkout. `demo`: ours instead of Razorpay's.
const checkoutOf = (client, orderId, amountPaise) => ({ orderId, keyId: client.keyId(), amountPaise, ...(client.demo && { demo: true }) })

/** The same key again: the first booking as it is now, without doing anything twice. */
async function sameBooking(req, booking, now) {
  const running = booking.status === 'held' && booking.holdExpiresAt > now
  const [staff, payment] = await Promise.all([
    Staff.findById(booking.staffId, { name: 1 }).lean(),
    running && Payment.findOne({ bookingId: booking._id }).lean(),
  ])
  return {
    booking: publicBooking(booking, staff?.name),
    manageToken: manageTokenFor(booking),
    // Nothing to pay any more once the hold is over: C8 says so.
    razorpay: payment ? checkoutOf(req.app.locals.razorpay, payment.razorpayOrderId, payment.amountPaise) : null,
    holdMinutes: running ? (booking.holdExpiresAt - now) / 60000 : undefined, // what is left of the 10
  }
}

publicRouter.post('/bookings', async (req, res) => {
  const b = req.body ?? {}
  const missing = []
  if (!b.salonSlug) missing.push('salonSlug')
  if (!b.start || Number.isNaN(Date.parse(b.start))) missing.push('start')
  if (!b.customer?.name?.trim()) missing.push('customer.name')
  if (!/^\+?\d[\d\s-]{8,14}$/.test(b.customer?.phone ?? '')) missing.push('customer.phone')
  if (b.customer?.email && !/^\S+@\S+\.\S+$/.test(b.customer.email)) missing.push('customer.email')
  if (!PAYMENT_MODES.includes(b.paymentMode)) missing.push('paymentMode')
  const idempotencyKey = req.get('Idempotency-Key') // optional
  if (idempotencyKey !== undefined && !UUID.test(idempotencyKey)) missing.push('Idempotency-Key')
  if (missing.length) throw badRequest('Please check the highlighted fields', missing)

  const salon = await loadLiveSalon(b.salonSlug)
  // Answers a retry of a request that was already carried out; false = there is none.
  const answeredBefore = async () => {
    const earlier = idempotencyKey && await bookingForKey(salon._id, idempotencyKey)
    if (!earlier) return false
    res.json(await sameBooking(req, earlier, new Date()))
    return true
  }
  if (await answeredBefore()) return

  if (b.paymentMode === 'at_salon' && !salon.settings.payAtSalonAllowed) throw badRequest('This salon does not take pay at salon', ['paymentMode'])
  if (b.paymentMode === 'advance' && !salon.settings.advance?.enabled) throw badRequest('This salon does not take an advance', ['paymentMode'])
  const { services, ids, totalMin } = await loadServices(salon, b.serviceIds)
  const staffList = await loadStaff(salon)
  const wantedStaff = b.staffId && b.staffId !== 'any' ? String(b.staffId) : 'any'
  if (wantedStaff !== 'any' && !staffList.some((s) => String(s._id) === wantedStaff)) throw badRequest('Unknown stylist', ['staffId'])

  const now = new Date()
  const start = new Date(b.start)
  const local = utcToZoned(start, salon.timezone)
  const nowLocal = utcToZoned(now, salon.timezone)
  const lastDay = addDays(nowLocal.date, salon.settings.bookingWindowDays - 1)
  const phone = b.customer.phone.replace(/[\s-]/g, '')
  const previous = await Booking.findOne({ salonId: salon._id, 'customer.phone': phone, status: { $in: ['booked', 'completed'] } }, { staffId: 1 }).sort({ start: -1 }).lean()

  // Server re-checks the slot (rules 1–9); price + duration come from the database, never the client.
  const check = async () => {
    const takenFor = await loadTaken(salon, staffList, local.date, local.date, now)
    return local.date > lastDay
      ? { status: 'closed', slots: [] }
      : dayAvailability({ salon, staffList, serviceIds: ids, totalMin, date: local.date, now: nowLocal, taken: takenFor(local.date), staffId: wantedStaff, lastStaffId: previous && String(previous.staffId) })
  }
  const names = new Map(staffList.map((s) => [String(s._id), s.name]))
  const slotTaken = (slots) => new ApiError(409, 'SLOT_TAKEN', 'Just booked — here are nearby times', {
    nearby: nearbySlots(slots, local.minutes).map((s) => ({ time: toClock(s.minutes), start: zonedToUtc(local.date, s.minutes, salon.timezone), staffId: s.staffId, staffName: names.get(s.staffId) })),
  })

  const day = await check()
  const slot = day.slots.find((s) => s.minutes === local.minutes)
  if (!slot) {
    // Perhaps taken by this same request, sent twice, a moment ago.
    if (await answeredBefore()) return
    throw slotTaken(day.slots)
  }

  let booking
  try {
    booking = await createBooking({
      salon, staffId: slot.staffId, services, start, paymentMode: b.paymentMode, now, idempotencyKey,
      customer: { name: b.customer.name.trim(), phone, ...(b.customer.email && !salon.isDemo && { email: b.customer.email.trim() }) },
    })
  } catch (err) {
    if (isDuplicateKey(err)) { // sent twice at once, and the other one was faster
      if (await answeredBefore()) return
      throw stillWorking() // it failed meanwhile: the customer's next try is a fresh one
    }
    if (err instanceof SlotTakenError) throw slotTaken((await check()).slots)
    throw err
  }

  // 5. Online pay → Razorpay order + payments doc. If that fails, nothing may stay
  // behind: a booking or blocks without an order would hide the time for 10 minutes.
  let razorpay = null
  if (booking.status === 'held') {
    const client = req.app.locals.razorpay
    const amountPaise = b.paymentMode === 'advance' ? Math.min(salon.settings.advance.amountPaise, booking.totalPaise) : booking.totalPaise
    try {
      const order = await client.createOrder({ amountPaise, receipt: String(booking._id) })
      await Payment.create({ bookingId: booking._id, salonId: salon._id, razorpayOrderId: order.id, amountPaise })
      razorpay = checkoutOf(client, order.id, amountPaise)
    } catch (err) {
      await TimeBlock.deleteMany({ bookingId: booking._id })
      await Booking.deleteOne({ _id: booking._id })
      await Payment.deleteMany({ bookingId: booking._id })
      console.error(`Razorpay order for booking ${booking._id} failed: ${err.message}`)
      throw new ApiError(502, 'PAYMENT_UNAVAILABLE', 'Online payment is not available right now. Please try again or pay at the salon.')
    }
  }

  if (booking.status === 'booked') { // holds stay hidden, and without an email, until paid
    await bookingCreated(booking, salon)
    emailConfirmed(booking)
  }

  const manageToken = manageTokenFor(booking)
  res.status(201).json({
    booking: publicBooking(booking, names.get(String(booking.staffId))),
    manageToken,
    razorpay, // null for pay at salon
    holdMinutes: booking.status === 'held' ? HOLD_MS / 60000 : undefined,
  })
})
