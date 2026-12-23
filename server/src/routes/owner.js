// Owner salon setup, endpoints 19–25 (docs/08 §2.5). Screens O2, O7, O8, O9, O10.
// Every route needs the owner's access cookie, and every query is scoped to
// req.owner.salonId from that token. A salonId sent by the client is never used.
import { Router } from 'express'
import mongoose from 'mongoose'
import { Booking, Service, Staff } from '../models/index.js'
import { ApiError, badRequest } from '../lib/errors.js'
import { requireOwner } from '../lib/auth.js'
import { ownDoc, ownSalon } from '../lib/ownerScope.js'
import { registerBookingRoutes } from './ownerBookings.js'
import {
  cleanDates, cleanOpeningHours, cleanPhotos, cleanService, cleanStaff, isObject, mergeSettings,
} from '../lib/ownerInput.js'
import { demoLocked } from '../services/demoSalon.js'
import { setupGaps } from '../services/setup.js'
import { bookingsNeedingAttention, bookingsOutsideSalon, mustBeAccepted } from '../services/staffConflicts.js'

const invalid = (bad) => badRequest('Please check the highlighted fields', bad)
const bodyOf = (req) => (isObject(req.body) ? req.body : {})

// ---- views: only what the screens need, ids as strings ----
const salonView = (s) => ({
  id: String(s._id), name: s.name, slug: s.slug, address: s.address ?? {}, phone: s.phone,
  timezone: s.timezone,
  openingHours: s.openingHours.map(({ day, open, close, closed }) => ({ day, open, close, closed })),
  closedDates: s.closedDates, settings: s.settings, photos: s.photos ?? [], isLive: s.isLive,
})
const serviceView = (s) => ({
  id: String(s._id), name: s.name, category: s.category, durationMin: s.durationMin,
  pricePaise: s.pricePaise, isActive: s.isActive, sortOrder: s.sortOrder,
})
const range = ({ day, start, end }) => ({ day, start, end })
const staffView = (s) => ({
  id: String(s._id), name: s.name, role: s.role, serviceIds: s.serviceIds.map(String),
  weeklyHours: s.weeklyHours.map(range), breaks: s.breaks.map(range),
  leaves: s.leaves.map(({ date, reason }) => ({ date, ...(reason && { reason }) })),
  isActive: s.isActive, sortOrder: s.sortOrder,
})

// "http://localhost:5180/" + "/s/glow-studio" without a double slash.
const bookingLink = (slug) => `${(process.env.CLIENT_URL ?? '').replace(/\/+$/, '')}/s/${slug}`

// New items go to the end of the owner's list.
async function nextSortOrder(Model, salonId) {
  const last = await Model.findOne({ salonId }, { sortOrder: 1 }).sort({ sortOrder: -1 }).lean()
  return (last?.sortOrder ?? 0) + 1
}

// Skills must be services of this salon (hidden ones are fine: the owner may show them later).
async function checkServiceIds(list, salonId, bad) {
  if (!Array.isArray(list)) return void bad.push('serviceIds')
  const valid = list.filter((id) => mongoose.isValidObjectId(id))
  const found = await Service.find({ _id: { $in: valid }, salonId }, { _id: 1 }).lean()
  const ours = new Set(found.map((s) => String(s._id)))
  list.forEach((id, i) => { if (!ours.has(String(id))) bad.push(`serviceIds.${i}`) })
  return [...new Set(list.map(String))]
}

export function ownerRouter() {
  const router = Router()
  router.use(requireOwner)

  // 19. Full salon for O2, O9, O10
  // setupGaps is sent for live salons too: O9 warns if a change broke booking.
  router.get('/salon', async (req, res) => {
    const salon = await ownSalon(req)
    res.json({ salon: salonView(salon), bookingLink: bookingLink(salon.slug), setupGaps: await setupGaps(salon) })
  })

  // 20. Update details, hours, closed dates, settings. slug and isLive are ignored:
  // the slug is in shared links and printed QR posters; isLive changes only via go-live.
  // Visits outside new opening hours or on a closed date: 409 and acceptBookings, as for a stylist (25).
  router.patch('/salon', async (req, res) => {
    const body = bodyOf(req)
    // Name, hours, closed dates and photos stay as they are for everybody. The booking rules can be tried out.
    if (req.owner.isDemo && Object.keys(body).some((key) => key !== 'settings')) throw demoLocked()
    const salon = await ownSalon(req)
    const bad = []
    const changes = {}

    if (body.name !== undefined) {
      if (typeof body.name === 'string' && body.name.trim() && body.name.length <= 80) changes.name = body.name.trim()
      else bad.push('name')
    }
    if (body.phone !== undefined) {
      if (typeof body.phone === 'string' && body.phone.length <= 20) changes.phone = body.phone.trim()
      else bad.push('phone')
    }
    if (body.address !== undefined) {
      if (!isObject(body.address)) bad.push('address')
      else {
        const address = { ...salon.toObject().address }
        for (const key of ['line', 'area', 'city']) {
          const v = body.address[key]
          if (v === undefined) continue
          if (typeof v === 'string' && v.length <= 120) address[key] = v.trim()
          else bad.push(`address.${key}`)
        }
        changes.address = address
      }
    }
    if (body.openingHours !== undefined) changes.openingHours = cleanOpeningHours(body.openingHours, bad)
    if (body.closedDates !== undefined) changes.closedDates = cleanDates(body.closedDates, bad)
    if (body.photos !== undefined) changes.photos = cleanPhotos(body.photos, bad)
    if (body.settings !== undefined) changes.settings = mergeSettings(salon.toObject().settings, body.settings, bad)
    const accepted = body.acceptBookings ?? []
    if (!Array.isArray(accepted)) bad.push('acceptBookings')

    if (bad.length) throw invalid(bad)
    const before = salon.toObject()
    if (changes.openingHours || changes.closedDates) mustBeAccepted(await bookingsOutsideSalon(before, { ...before, ...changes }), accepted)
    const { cancellationHours } = before.settings
    if (changes.settings && changes.settings.cancellationHours !== cancellationHours) {
      // A new rule is for new bookings. Those from before the field existed get the old one now.
      await Booking.updateMany({ salonId: salon._id, cancellationHours: { $exists: false } }, { $set: { cancellationHours } })
    }
    salon.set(changes)
    await salon.save()
    res.json({ salon: salonView(salon), bookingLink: bookingLink(salon.slug) })
  })

  // 21. Go live (O2 last step): the booking link only works once a customer could really book.
  router.post('/salon/go-live', async (req, res) => {
    const salon = await ownSalon(req)
    const missing = await setupGaps(salon)
    if (missing.length) {
      throw new ApiError(409, 'SETUP_INCOMPLETE', 'A few things are missing before customers can book', { missing })
    }
    salon.isLive = true
    await salon.save()
    res.json({ salon: salonView(salon), bookingLink: bookingLink(salon.slug) })
  })

  // 22. Services for O2 and O7, hidden ones included
  router.get('/services', async (req, res) => {
    const services = await Service.find({ salonId: req.owner.salonId }).sort({ sortOrder: 1, _id: 1 }).lean()
    res.json({ services: services.map(serviceView) })
  })

  router.post('/services', async (req, res) => {
    const bad = []
    const fields = cleanService(bodyOf(req), bad, { create: true })
    if (bad.length) throw invalid(bad)
    const service = await Service.create({
      sortOrder: await nextSortOrder(Service, req.owner.salonId),
      ...fields,
      salonId: req.owner.salonId, // last, so the body can never set it
    })
    res.status(201).json({ service: serviceView(service) })
  })

  // 23. Edit, reorder, hide/show. There is no DELETE: old bookings still point here.
  router.patch('/services/:id', async (req, res) => {
    const service = await ownDoc(Service, req, 'Service')
    const bad = []
    const fields = cleanService(bodyOf(req), bad, { create: false })
    if (bad.length) throw invalid(bad)
    service.set(fields)
    await service.save()
    res.json({ service: serviceView(service) })
  })

  // 24. Staff for O2 and O8, inactive ones included
  router.get('/staff', async (req, res) => {
    const staff = await Staff.find({ salonId: req.owner.salonId }).sort({ sortOrder: 1, _id: 1 }).lean()
    res.json({ staff: staff.map(staffView) })
  })

  router.post('/staff', async (req, res) => {
    const body = bodyOf(req)
    const bad = []
    const fields = cleanStaff(body, bad, { create: true })
    if (body.serviceIds !== undefined) fields.serviceIds = await checkServiceIds(body.serviceIds, req.owner.salonId, bad)
    if (bad.length) throw invalid(bad)
    const staff = await Staff.create({
      sortOrder: await nextSortOrder(Staff, req.owner.salonId),
      ...fields,
      salonId: req.owner.salonId,
    })
    res.status(201).json({ staff: staffView(staff) })
  })

  // 25. Edit skills, hours, breaks, leaves, active. If booked visits would be left outside the hours, without the
  // skill or with someone who has left: 409 with the list, nothing saved. The owner sees them and sends the same
  // again with their ids in acceptBookings.
  router.patch('/staff/:id', async (req, res) => {
    const staff = await ownDoc(Staff, req, 'Stylist')
    const body = bodyOf(req)
    const bad = []
    const fields = cleanStaff(body, bad, { create: false })
    if (body.serviceIds !== undefined) fields.serviceIds = await checkServiceIds(body.serviceIds, req.owner.salonId, bad)
    const accepted = body.acceptBookings ?? []
    if (!Array.isArray(accepted)) bad.push('acceptBookings')
    if (bad.length) throw invalid(bad)

    const bookings = await bookingsNeedingAttention(await ownSalon(req), staff.toObject(), { ...staff.toObject(), ...fields })
    mustBeAccepted(bookings, accepted)
    staff.set(fields)
    await staff.save()
    res.json({ staff: staffView(staff) })
  })

  // 26–31. Daily work: Today, bookings, status, move, cancel, walk-ins
  registerBookingRoutes(router)

  return router
}
