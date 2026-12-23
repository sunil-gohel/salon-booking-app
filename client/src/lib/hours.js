// O8: a stylist's week as the form shows it, and back to what the API stores. Day 0 = Sunday, times "HH:mm".
import { formatClock, formatDate } from './format.js'

export const WEEK = [1, 2, 3, 4, 5, 6, 0] // the salon's week starts on Monday
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const two = (n) => String(n).padStart(2, '0')
/** Every quarter of an hour from 6 am to 11:45 pm: the slots start on these marks too. */
export const TIMES = Array.from({ length: 72 }, (_, i) => `${two(6 + Math.floor(i / 4))}:${two((i % 4) * 15)}`)

/** The salon's hours that day, or nothing. */
export const openOn = (salon, day) => salon.openingHours.find((h) => h.day === day && !h.closed)
export const salonOpen = (salon, day) => Boolean(openOn(salon, day))

const plain = (breaks) => breaks.map(({ start, end }) => ({ start, end }))
/** The part of the breaks that lies within the hours; the rest means nothing. "HH:mm" compares correctly as text. */
const within = ({ start, end, breaks }) => breaks
  .map((b) => ({ start: b.start > start ? b.start : start, end: b.end < end ? b.end : end }))
  .filter((b) => b.start < b.end)
const working = (week) => week.filter((d) => d.on)

/**
 * The form: one entry per weekday. A day off keeps the salon's hours and the usual break, so switching it on is one tap.
 * @param {object} [staff]  without: a new stylist, who works whenever the salon is open
 */
export function weekOf(salon, staff) {
  const week = WEEK.map((day) => {
    const open = openOn(salon, day)
    const hours = staff ? staff.weeklyHours.find((h) => h.day === day) : open && { start: open.open, end: open.close }
    const { start, end } = hours ?? { start: open?.open ?? '10:00', end: open?.close ?? '20:00' }
    return { day, on: Boolean(hours), start, end, breaks: plain((staff?.breaks ?? []).filter((b) => b.day === day)) }
  })
  return week.map((d) => (d.on ? d : { ...d, breaks: breaksOf(week) }))
}

/** O9: the salon's own week in the same form. A new salon starts with 10 to 8 on every day. */
export const salonWeek = (salon) => WEEK.map((day) => {
  const h = salon.openingHours.find((x) => x.day === day)
  return { day, on: h ? !h.closed : !salon.openingHours.length, start: h?.open ?? '10:00', end: h?.close ?? '20:00', breaks: [] }
})
export const openingHoursOf = (week) => week.map(({ day, on, start, end }) => ({ day, open: start, close: end, closed: !on }))

/** @returns {{ weeklyHours: object[], breaks: object[] }} for the API */
export const hoursOf = (week) => ({
  weeklyHours: working(week).map(({ day, start, end }) => ({ day, start, end })),
  breaks: working(week).flatMap((d) => within(d).map((b) => ({ day: d.day, ...b }))),
})

/** The breaks the form edits: those of the first working day. */
export const breaksOf = (week) => plain(working(week)[0]?.breaks ?? [])
/** @returns {string|false} */
export const rangeError = ({ start, end }) => start >= end && 'Must be later than the start'
/** One edit sets the breaks of every day; days off too, for when they are switched on. */
export const withBreaks = (week, breaks) => week.map((d) => ({ ...d, breaks: plain(breaks) }))

/** Hours and breaks of the first working day for all other working days. */
export function copyFirst(week) {
  const { start, end, breaks } = working(week)[0]
  return week.map((d) => (d.on ? { ...d, start, end, breaks: plain(breaks) } : d))
}

/** The first usual break that fits into the day and is not there yet. */
export function nextBreak({ start, end, breaks }) {
  const free = (b) => b.start >= start && b.end <= end && !breaks.some((x) => x.start < b.end && b.start < x.end)
  return [['13:00', '14:00'], ['16:30', '17:00'], ['11:00', '11:15']].map(([from, to]) => ({ start: from, end: to })).find(free) ?? { start, end: start }
}

const short = (time) => formatClock(time).replace(':00', '')
/** "2–3 pm", "11:30 am–12 pm" */
function shortRange({ start, end }) {
  const [a, b] = [short(start), short(end)]
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a}–${b}`
}

/** [1, 2, 3, 5] → "Mon–Wed, Fri" */
function dayNames(days) {
  const name = (day) => DAY_NAMES[day].slice(0, 3)
  const runs = []
  for (const day of days) {
    const last = runs.at(-1)
    if (last && WEEK.indexOf(day) === WEEK.indexOf(last.at(-1)) + 1) last.push(day)
    else runs.push([day])
  }
  return runs.map((r) => (r.length > 2 ? `${name(r[0])}–${name(r.at(-1))}` : r.map(name).join(', '))).join(', ')
}

/** Days with the same text together: [["Mon–Sat", "10 am – 8 pm"], …] */
function grouped(days, textOf) {
  const groups = new Map()
  for (const d of days) groups.set(textOf(d), [...(groups.get(textOf(d)) ?? []), d.day])
  return [...groups].map(([text, list]) => [dayNames(list), text])
}

/** The card: "Mon–Sat · 10 am – 8 pm · Break 2–3 pm", a line for each different kind of day. */
export function weekLines(staff, salon) {
  const days = working(weekOf(salon, staff)).filter((d) => salonOpen(salon, d.day))
  if (!days.length) return ['No working days']
  return grouped(days, (d) => [`${short(d.start)} – ${short(d.end)}`, d.breaks.length && `Break ${d.breaks.map(shortRange).join(', ')}`].filter(Boolean).join(' · ')).map((g) => g.join(' · '))
}

/** O2, O9: "Mon–Sat 10 am – 9 pm", "Sun closed", or "Every day · 10 am – 8 pm". Never set: nothing. */
export function openingLines(salon) {
  if (!salon.openingHours.length) return []
  const week = salonWeek(salon)
  const byHours = grouped(working(week), (d) => `${short(d.start)} – ${short(d.end)}`)
  const off = week.filter((d) => !d.on).map((d) => d.day)
  if (off.length === week.length) return ['Closed on every day']
  if (!off.length && byHours.length === 1) return [`Every day · ${byHours[0][1]}`]
  return [...byHours.map((g) => g.join(' ')), ...(off.length ? [`${dayNames(off)} closed`] : [])]
}

/** O9: "Fri 25 Dec · 1 day", "Fri 25 Dec +2 more", or "None". */
export function closedLine(salon, today) {
  const [next, ...more] = salon.closedDates.filter((d) => d >= today).sort()
  return next ? `${formatDate(next)}${more.length ? ` +${more.length} more` : ' · 1 day'}` : 'None'
}

/** The form: "3–4 pm on working days", or by day where they differ. */
export function breakLines(week) {
  const groups = grouped(working(week), (d) => within(d).map(shortRange).join(', '))
  if (groups.every(([, text]) => !text)) return ['No break']
  if (groups.length === 1) return [`${groups[0][1]} on working days`]
  return groups.map(([days, text]) => `${days} · ${text || 'no break'}`)
}

/** "On leave today", "On leave Wed 16 +2 more", or nothing. The month only when it is another one. */
export function leaveChip(staff, date) {
  const [next, ...more] = staff.leaves.map((l) => l.date).filter((d) => d >= date).sort()
  if (!next) return null
  const day = next.slice(0, 7) === date.slice(0, 7) ? formatDate(next).replace(/ \w+$/, '') : formatDate(next)
  return `On leave ${next === date ? 'today' : day}${more.length ? ` +${more.length} more` : ''}`
}
