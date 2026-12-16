// What is still missing before customers can really book (O2 checklist, O9 warning).
// One function for both go-live and GET /owner/salon, so they never disagree.
import { Service, Staff } from '../models/index.js'
import { toMinutes } from '../lib/time.js'

// A stylist can take bookings if, on at least one weekday, the salon is open,
// the stylist works, and the two time ranges overlap.
export function sharesOpenHours(salon, staff) {
  return staff.weeklyHours.some((h) => {
    const open = salon.openingHours.find((o) => o.day === h.day && !o.closed)
    if (!open) return false
    const start = Math.max(toMinutes(open.open), toMinutes(h.start))
    const end = Math.min(toMinutes(open.close), toMinutes(h.end))
    return end > start
  })
}

/** @returns {Promise<string[]>} subset of ['openingHours', 'services', 'staff'], [] when ready */
export async function setupGaps(salon) {
  const gaps = []
  if (!salon.openingHours.some((h) => !h.closed)) gaps.push('openingHours')

  const activeServices = await Service.find({ salonId: salon._id, isActive: true }, { _id: 1 }).lean()
  const activeIds = new Set(activeServices.map((s) => String(s._id)))
  if (!activeIds.size) gaps.push('services')

  // Ready stylist: active, can do at least one shown service, and works when the salon is open.
  const staff = await Staff.find({ salonId: salon._id, isActive: true }, { weeklyHours: 1, serviceIds: 1 }).lean()
  const ready = staff.some((s) => s.serviceIds.some((id) => activeIds.has(String(id))) && sharesOpenHours(salon, s))
  if (!ready) gaps.push('staff')

  return gaps
}
