// Availability for one salon day (docs/07 §2–§5). Pure: plain objects in, plain objects out.
// The route loads data from MongoDB and hands it here, so this file is unit-tested without a database.
import { freeStarts, BLOCK_MIN } from './freeStarts.js'
import { pickStylist } from './pickStylist.js'
import { toMinutes, weekdayOf } from '../lib/time.js'

export const LEAD_MIN = 30 // rule 8: at least 30 minutes from now

const id = (x) => String(x)

// Rule 3: the stylist can do every selected service.
export function canDoAll(staff, serviceIds) {
  const skills = new Set(staff.serviceIds.map(id))
  return serviceIds.every((s) => skills.has(id(s)))
}

// Rules 1, 4, 5: overlap of salon hours and stylist hours that day, or null.
export function workingWindow(salon, staff, dateStr) {
  const day = weekdayOf(dateStr)
  const open = salon.openingHours.find((h) => h.day === day)
  if (!open || open.closed) return null
  if (staff.leaves?.some((l) => l.date === dateStr)) return null
  const hours = staff.weeklyHours.find((h) => h.day === day)
  if (!hours) return null
  const start = Math.max(toMinutes(open.open), toMinutes(hours.start))
  const end = Math.min(toMinutes(open.close), toMinutes(hours.end))
  return end > start ? { start, end } : null
}

// Does a visit (minutes of that day) fit into the stylist's hours, without a break in it?
export function insideHours(salon, staff, { date, start, end }) {
  const window = workingWindow(salon, staff, date)
  if (!window || start < window.start || end > window.end) return false
  const day = weekdayOf(date)
  return !(staff.breaks ?? []).some((b) => b.day === day && start < toMinutes(b.end) && end > toMinutes(b.start))
}

export function salonClosed(salon, dateStr) {
  const open = salon.openingHours.find((h) => h.day === weekdayOf(dateStr))
  return !open || open.closed || (salon.closedDates ?? []).includes(dateStr)
}

export const groupOf = (min) => (min < 12 * 60 ? 'Morning' : min < 17 * 60 ? 'Afternoon' : 'Evening')

/**
 * @param {object} p
 * @param {object} p.salon         openingHours, closedDates
 * @param {object[]} p.staffList   active stylists of the salon
 * @param {string[]} p.serviceIds  selected services
 * @param {number} p.totalMin      sum of their durations
 * @param {string} p.date          salon-local "YYYY-MM-DD"
 * @param {{date: string, minutes: number}} p.now   salon-local now
 * @param {Map<string, Set<number>>} p.taken  staffId → taken block starts (minutes) on that date
 * @param {string} [p.staffId]     a stylist id, or "any" (default)
 * @param {string} [p.lastStaffId] stylist from the customer's previous visit
 * @param {number} [p.leadMin]     minutes from now before the first start today: 30 for customers
 *                                 (rule 8); 0 for the owner, so the next 15-minute mark is offered
 * @returns {{status: 'open'|'full'|'closed', slots: {minutes: number, staffId: string}[]}}
 */
export function dayAvailability({ salon, staffList, serviceIds, totalMin, date, now, taken, staffId = 'any', lastStaffId, leadMin = LEAD_MIN }) {
  if (salonClosed(salon, date)) return { status: 'closed', slots: [] }
  if (date < now.date) return { status: 'full', slots: [] }
  const earliestStart = date === now.date ? now.minutes + leadMin : 0

  const eligible = staffList.filter((s) => (staffId === 'any' || id(s._id) === id(staffId)) && canDoAll(s, serviceIds))
  const byStart = new Map() // minutes → candidates
  for (const s of eligible) {
    const window = workingWindow(salon, s, date)
    if (!window) continue
    const day = weekdayOf(date)
    const breaks = (s.breaks ?? []).filter((b) => b.day === day).map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) }))
    const takenStarts = taken.get(id(s._id)) ?? new Set()
    for (const start of freeStarts({ window, breaks, takenStarts, totalMin, earliestStart })) {
      if (!byStart.has(start)) byStart.set(start, [])
      byStart.get(start).push({ staffId: id(s._id), bookedMin: takenStarts.size * BLOCK_MIN, sortOrder: s.sortOrder ?? 0 })
    }
  }

  const slots = [...byStart.keys()].sort((a, b) => a - b)
    .map((minutes) => ({ minutes, staffId: pickStylist(byStart.get(minutes), lastStaffId).staffId }))
  return { status: slots.length ? 'open' : 'full', slots }
}

// Up to `limit` free starts closest to the time the customer wanted (for 409 SLOT_TAKEN).
export function nearbySlots(slots, wantedMinutes, limit = 6) {
  return [...slots]
    .sort((a, b) => Math.abs(a.minutes - wantedMinutes) - Math.abs(b.minutes - wantedMinutes) || a.minutes - b.minutes)
    .slice(0, limit)
    .sort((a, b) => a.minutes - b.minutes)
}
