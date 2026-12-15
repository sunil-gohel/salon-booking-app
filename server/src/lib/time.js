// Timezone helpers without extra libraries (docs/05 §4.7).
// Moments are UTC Dates; the salon works in local "YYYY-MM-DD" + minutes from midnight.

const partsCache = new Map()
function formatter(tz) {
  if (!partsCache.has(tz)) {
    partsCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }))
  }
  return partsCache.get(tz)
}

function zonedParts(date, tz) {
  const p = Object.fromEntries(formatter(tz).formatToParts(date).map((x) => [x.type, x.value]))
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second }
}

// How many minutes the zone is ahead of UTC at this moment (IST = 330).
function offsetMinutes(date, tz) {
  const p = zonedParts(date, tz)
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s)
  return Math.round((asUtc - date.getTime()) / 60000)
}

// "2026-12-15" + 630 (10:30) in Asia/Kolkata → Date 2026-12-15T05:00:00Z
export function zonedToUtc(dateStr, minutes, tz) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  const guess = Date.UTC(y, mo - 1, d, 0, minutes)
  const first = guess - offsetMinutes(new Date(guess), tz) * 60000
  return new Date(guess - offsetMinutes(new Date(first), tz) * 60000)
}

// Date → { date: "2026-12-15", minutes: 630, weekday: 1 } in the salon's zone.
export function utcToZoned(date, tz) {
  const p = zonedParts(date, tz)
  const dateStr = `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
  return { date: dateStr, minutes: p.h * 60 + p.mi, weekday: new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay() }
}

export function addDays(dateStr, n) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10)
}

export function weekdayOf(dateStr) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay()
}

export const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
export const toClock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayLabel = (dateStr) => `${DAY_NAMES[weekdayOf(dateStr)]} ${Number(dateStr.slice(8))}`
