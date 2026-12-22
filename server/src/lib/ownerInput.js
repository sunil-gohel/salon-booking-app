// Input cleaning for the owner setup screens (O2, O7, O8, O9; docs/08 §2.5).
// Pure functions: each one takes raw JSON from the client and a `bad` array.
// Problems are pushed to `bad` as field paths ("openingHours.1", "closedDates.0")
// so the form can mark every wrong field at once. Clean values are returned.

const HHMM = /^([01]\d|2[0-3]):(00|15|30|45)$/ // slots and their blocks start on the quarter of an hour
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isClock = (v) => typeof v === 'string' && HHMM.test(v)
const isDay = (v) => Number.isInteger(v) && v >= 0 && v <= 6 // 0 = Sunday
const isText = (v, max) => typeof v === 'string' && v.trim().length <= max
const isIntIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max

// "2026-12-25" and a real calendar day (rejects 2026-02-30).
export function isLocalDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

export const DEFAULT_OPEN = '10:00'
export const DEFAULT_CLOSE = '20:00'

// Salon opening hours: one entry per day, open < close.
// A closed day may come without times; we store 10:00–20:00 so re-opening is one tap.
export function cleanOpeningHours(list, bad, path = 'openingHours') {
  if (!Array.isArray(list)) return void bad.push(path)
  const seen = new Set()
  const out = []
  list.forEach((item, i) => {
    const p = `${path}.${i}`
    if (!isObject(item) || !isDay(item.day) || seen.has(item.day)) return bad.push(p)
    seen.add(item.day)
    if (item.closed !== undefined && typeof item.closed !== 'boolean') return bad.push(p)
    const closed = item.closed === true
    if (closed && item.open === undefined && item.close === undefined) {
      return out.push({ day: item.day, open: DEFAULT_OPEN, close: DEFAULT_CLOSE, closed })
    }
    // "HH:mm" strings compare correctly as text: "09:30" < "21:00"
    if (!isClock(item.open) || !isClock(item.close) || item.open >= item.close) return bad.push(p)
    out.push({ day: item.day, open: item.open, close: item.close, closed })
  })
  return out.sort((a, b) => a.day - b.day)
}

// Stylist hours and breaks: { day, start, end } with start < end.
// weeklyHours allows each day once; breaks may repeat a day (lunch + tea).
export function cleanDayRanges(list, bad, path, { onePerDay = false } = {}) {
  if (!Array.isArray(list)) return void bad.push(path)
  const seen = new Set()
  const out = []
  list.forEach((item, i) => {
    const p = `${path}.${i}`
    if (!isObject(item) || !isDay(item.day)) return bad.push(p)
    if (onePerDay && seen.has(item.day)) return bad.push(p)
    seen.add(item.day)
    if (!isClock(item.start) || !isClock(item.end) || item.start >= item.end) return bad.push(p)
    out.push({ day: item.day, start: item.start, end: item.end })
  })
  return out.sort((a, b) => a.day - b.day || (a.start < b.start ? -1 : 1))
}

// Holidays: real dates, duplicates removed, sorted.
export function cleanDates(list, bad, path = 'closedDates') {
  if (!Array.isArray(list)) return void bad.push(path)
  list.forEach((d, i) => { if (!isLocalDate(d)) bad.push(`${path}.${i}`) })
  return [...new Set(list.filter(isLocalDate))].sort()
}

// Stylist leave days: { date, reason? }, sorted by date.
export function cleanLeaves(list, bad, path = 'leaves') {
  if (!Array.isArray(list)) return void bad.push(path)
  const out = []
  list.forEach((item, i) => {
    if (!isObject(item) || !isLocalDate(item.date) || (item.reason !== undefined && !isText(item.reason, 120))) {
      return bad.push(`${path}.${i}`)
    }
    out.push({ date: item.date, ...(item.reason?.trim() && { reason: item.reason.trim() }) })
  })
  return out.sort((a, b) => (a.date < b.date ? -1 : 1))
}

// Settings are merged key by key onto what is stored, so O9 can send one toggle.
// Unknown keys are ignored.
export function mergeSettings(current, patch, bad) {
  const out = { ...current, advance: { ...current.advance } }
  if (!isObject(patch)) return bad.push('settings'), out

  const rules = {
    cancellationHours: (v) => isIntIn(v, 0, 168),
    bookingWindowDays: (v) => isIntIn(v, 1, 60),
    payAtSalonAllowed: (v) => typeof v === 'boolean',
    dailySummaryEmail: (v) => typeof v === 'boolean',
  }
  for (const [key, ok] of Object.entries(rules)) {
    if (patch[key] === undefined) continue
    if (ok(patch[key])) out[key] = patch[key]
    else bad.push(`settings.${key}`)
  }

  if (patch.advance !== undefined) {
    const a = patch.advance
    if (!isObject(a)) bad.push('settings.advance')
    else {
      if (a.enabled !== undefined) {
        if (typeof a.enabled === 'boolean') out.advance.enabled = a.enabled
        else bad.push('settings.advance.enabled')
      }
      if (a.amountPaise !== undefined) {
        if (isIntIn(a.amountPaise, 0, Number.MAX_SAFE_INTEGER)) out.advance.amountPaise = a.amountPaise
        else bad.push('settings.advance.amountPaise')
      }
    }
  }
  // An advance of ₹0 would open Razorpay for nothing.
  if (out.advance.enabled && !(out.advance.amountPaise > 0) && !bad.includes('settings.advance.amountPaise')) {
    bad.push('settings.advance.amountPaise')
  }
  return out
}

// Small images only (slow 4G): max 3 http(s) URLs.
export function cleanPhotos(list, bad) {
  if (!Array.isArray(list) || list.length > 3) return void bad.push('photos')
  list.forEach((url, i) => {
    if (typeof url !== 'string' || !/^https?:\/\/\S+$/.test(url) || url.length > 500) bad.push(`photos.${i}`)
  })
  return list
}

// Service fields (O7). `create` = name, durationMin and pricePaise are required.
export function cleanService(body, bad, { create }) {
  const out = {}
  const need = (key) => create && body[key] === undefined
  if (body.name !== undefined || need('name')) {
    if (isText(body.name, 80) && body.name.trim()) out.name = body.name.trim()
    else bad.push('name')
  }
  if (body.category !== undefined) {
    if (isText(body.category, 40)) out.category = body.category.trim()
    else bad.push('category')
  }
  if (body.durationMin !== undefined || need('durationMin')) {
    if (isIntIn(body.durationMin, 5, 480)) out.durationMin = body.durationMin
    else bad.push('durationMin')
  }
  if (body.pricePaise !== undefined || need('pricePaise')) {
    if (isIntIn(body.pricePaise, 0, Number.MAX_SAFE_INTEGER)) out.pricePaise = body.pricePaise // whole paise only
    else bad.push('pricePaise')
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive === 'boolean') out.isActive = body.isActive
    else bad.push('isActive')
  }
  if (body.sortOrder !== undefined) {
    if (Number.isInteger(body.sortOrder)) out.sortOrder = body.sortOrder
    else bad.push('sortOrder')
  }
  return out
}

// Stylist fields (O8), except serviceIds, which need the database (checked in the route).
export function cleanStaff(body, bad, { create }) {
  const out = {}
  if (body.name !== undefined || create) {
    if (isText(body.name, 60) && body.name.trim()) out.name = body.name.trim()
    else bad.push('name')
  }
  if (body.role !== undefined) {
    if (isText(body.role, 60)) out.role = body.role.trim()
    else bad.push('role')
  }
  if (body.weeklyHours !== undefined) out.weeklyHours = cleanDayRanges(body.weeklyHours, bad, 'weeklyHours', { onePerDay: true })
  if (body.breaks !== undefined) out.breaks = cleanDayRanges(body.breaks, bad, 'breaks')
  if (body.leaves !== undefined) out.leaves = cleanLeaves(body.leaves, bad)
  if (body.isActive !== undefined) {
    if (typeof body.isActive === 'boolean') out.isActive = body.isActive
    else bad.push('isActive')
  }
  if (body.sortOrder !== undefined) {
    if (Number.isInteger(body.sortOrder)) out.sortOrder = body.sortOrder
    else bad.push('sortOrder')
  }
  return out
}
