// O8: a stylist's week as the form shows it, and back to what the API stores. Day 0 = Sunday, times "HH:mm".
import { formatClock, formatClockRange, formatDate } from './format.js'

export const WEEK = [1, 2, 3, 4, 5, 6, 0] // the salon's week starts on Monday
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const two = (n) => String(n).padStart(2, '0')
/** Every quarter of an hour from 6 am to 11:45 pm: the slots start on these marks too. */
export const TIMES = Array.from({ length: 72 }, (_, i) => `${two(6 + Math.floor(i / 4))}:${two((i % 4) * 15)}`)

const openOn = (salon, day) => salon.openingHours.find((h) => h.day === day && !h.closed)
export const salonOpen = (salon, day) => Boolean(openOn(salon, day))

/**
 * The form: one entry per weekday. A day off keeps the salon's hours, so switching it on is one tap.
 * @param {object} [staff]  without: a new stylist, who works whenever the salon is open
 */
export const weekOf = (salon, staff) => WEEK.map((day) => {
  const open = openOn(salon, day)
  const hours = staff ? staff.weeklyHours.find((h) => h.day === day) : open && { start: open.open, end: open.close }
  const { start, end } = hours ?? { start: open?.open ?? '10:00', end: open?.close ?? '20:00' }
  const breaks = (staff?.breaks ?? []).filter((b) => b.day === day).map((b) => ({ start: b.start, end: b.end }))
  return { day, on: Boolean(hours), start, end, breaks }
})

/** @returns {{ weeklyHours: object[], breaks: object[] }} for the API */
export function hoursOf(week) {
  const working = week.filter((d) => d.on)
  return {
    weeklyHours: working.map(({ day, start, end }) => ({ day, start, end })),
    breaks: working.flatMap(({ day, breaks }) => breaks.map((b) => ({ day, start: b.start, end: b.end }))),
  }
}

/** Monday's hours and breaks for every day on which the salon is open. */
export function copyMonday(week, salon) {
  const monday = week.find((d) => d.day === 1)
  return week.map((d) => (d.day === 1 || !salonOpen(salon, d.day) ? d : { ...monday, day: d.day, breaks: monday.breaks.map((b) => ({ ...b })) }))
}

/** All mistakes: { "1": "…", "1.0": "…" } = Monday, Monday's first break. "HH:mm" compares correctly as text. */
export function weekErrors(week) {
  const errors = {}
  for (const { day, on, start, end, breaks } of week) {
    if (!on) continue
    if (start >= end) errors[day] = 'Must be later than the start'
    breaks.forEach((b, i) => {
      if (b.start >= b.end) errors[`${day}.${i}`] = 'Must be later than the start'
      else if (start < end && (b.start < start || b.end > end)) errors[`${day}.${i}`] = `Must be within ${formatClock(start)} – ${formatClock(end)}`
    })
  }
  return errors
}

/** The first usual break that fits into the day and is not there yet. */
export function nextBreak({ start, end, breaks }) {
  const free = (b) => b.start >= start && b.end <= end && !breaks.some((x) => x.start < b.end && b.start < x.end)
  return [['13:00', '14:00'], ['16:30', '17:00'], ['11:00', '11:15']].map(([from, to]) => ({ start: from, end: to })).find(free) ?? { start, end: start }
}

/** "Today 10:00 am – 7:00 pm · Break 1:00 – 2:00", or why not. */
export function todayLine(staff, salon, date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  if (!salonOpen(salon, day) || salon.closedDates.includes(date)) return 'Salon closed today'
  const hours = staff.weeklyHours.find((h) => h.day === day)
  if (!hours || staff.leaves.some((l) => l.date === date)) return 'Not working today'
  const breaks = staff.breaks.filter((b) => b.day === day).map((b) => formatClockRange(b.start, b.end))
  return [`Today ${formatClock(hours.start)} – ${formatClock(hours.end)}`, breaks.length && `Break ${breaks.join(', ')}`].filter(Boolean).join(' · ')
}

/** "On leave today", "On leave Wed 16 Dec +2 more", or nothing. */
export function leaveChip(staff, date) {
  const [next, ...more] = staff.leaves.map((l) => l.date).filter((d) => d >= date).sort()
  if (!next) return null
  return `On leave ${next === date ? 'today' : formatDate(next)}${more.length ? ` +${more.length} more` : ''}`
}
