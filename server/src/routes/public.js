// Public customer endpoints (docs/08 §2.1, §3.1–§3.4, §3.6). No login.
import { Router } from 'express'
import mongoose from 'mongoose'
import { Booking, Salon, Service, Staff } from '../models/index.js'
import { ApiError, badRequest, notFound } from '../lib/errors.js'
import { addDays, dayLabel, toClock, toMinutes, utcToZoned, zonedToUtc } from '../lib/time.js'
import { dayAvailability, groupOf, nearbySlots, salonClosed } from '../slots/availability.js'
import { loadLiveSalon, loadServices, loadStaff, loadTaken } from '../services/availabilityData.js'
import { createBooking, publicBooking, SlotTakenError, HOLD_MS } from '../services/bookings.js'
import { createManageToken, readManageToken } from '../lib/manageToken.js'

export const publicRouter = Router()

const PAYMENT_MODES = ['advance', 'full', 'at_salon']
const csv = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => x.trim()).filter(Boolean)
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

function openNow(salon, now) {
  const local = utcToZoned(now, salon.timezone)
  const today = salon.openingHours.find((h) => h.day === local.weekday)
  if (salonClosed(salon, local.date) || !today) return { isOpen: false, label: 'Closed today' }
  const open = toMinutes(today.open), close = toMinutes(today.close)
  const fmt = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}` }
  if (local.minutes < open) return { isOpen: false, label: `Opens at ${fmt(open)}` }
  if (local.minutes >= close) return { isOpen: false, label: 'Closed now' }
  return { isOpen: true, label: `Open now · Closes ${fmt(close)}` }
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
      name: salon.name, slug: salon.slug, address: salon.address, phone: salon.phone,
      openNow: openNow(salon, new Date()),
      settings: { cancellationHours: salon.settings.cancellationHours, bookingWindowDays: salon.settings.bookingWindowDays, advance: salon.settings.advance, payAtSalonAllowed: salon.settings.payAtSalonAllowed },
      photos: salon.photos ?? [],
    },
    categories,
    staff: staffList.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((s) => ({ id: String(s._id), name: s.name, role: s.role, serviceIds: s.serviceIds.map(String) })),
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

// 5. POST /api/bookings — C7 Confirm & pay
publicRouter.post('/bookings', async (req, res) => {
  const b = req.body ?? {}
  const missing = []
  if (!b.salonSlug) missing.push('salonSlug')
  if (!b.start || Number.isNaN(Date.parse(b.start))) missing.push('start')
  if (!b.customer?.name?.trim()) missing.push('customer.name')
  if (!/^\+?\d[\d\s-]{8,14}$/.test(b.customer?.phone ?? '')) missing.push('customer.phone')
  if (b.customer?.email && !/^\S+@\S+\.\S+$/.test(b.customer.email)) missing.push('customer.email')
  if (!PAYMENT_MODES.includes(b.paymentMode)) missing.push('paymentMode')
  if (missing.length) throw badRequest('Please check the highlighted fields', missing)

  const salon = await loadLiveSalon(b.salonSlug)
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
  if (!slot) throw slotTaken(day.slots)

  let booking
  try {
    booking = await createBooking({
      salon, staffId: slot.staffId, services, start, paymentMode: b.paymentMode, now,
      customer: { name: b.customer.name.trim(), phone, ...(b.customer.email && { email: b.customer.email.trim() }) },
    })
  } catch (err) {
    if (err instanceof SlotTakenError) throw slotTaken((await check()).slots)
    throw err
  }

  const manageToken = createManageToken({ bookingId: booking._id, version: booking.manageTokenVersion, expiresAt: new Date(booking.end.getTime() + 24 * 3600 * 1000) })
  res.status(201).json({
    booking: publicBooking(booking, names.get(String(booking.staffId))),
    manageToken,
    // Razorpay order comes in Phase 4 Step 5; until then online bookings stay "held" for HOLD_MS.
    razorpay: null,
    holdMinutes: booking.status === 'held' ? HOLD_MS / 60000 : undefined,
  })
})

// 6. GET /api/manage/:token — C9 Confirmed, C10 Manage booking
publicRouter.get('/manage/:token', async (req, res) => {
  const t = readManageToken(req.params.token)
  if (!t || !mongoose.isValidObjectId(t.bookingId)) throw notFound('This booking link is not valid')
  const booking = await Booking.findById(t.bookingId).lean()
  if (!booking || booking.manageTokenVersion !== t.version) throw notFound('This booking link is not valid')
  const [staff, salon] = await Promise.all([
    Staff.findById(booking.staffId, { name: 1 }).lean(),
    Salon.findById(booking.salonId, { name: 1, slug: 1, phone: 1, address: 1, settings: 1 }).lean(),
  ])
  res.json({
    booking: publicBooking(booking, staff?.name),
    salon: { name: salon.name, slug: salon.slug, phone: salon.phone, address: salon.address, cancellationHours: salon.settings.cancellationHours },
  })
})
