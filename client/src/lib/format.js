// Money and time for the screen. The API sends integer paise and UTC moments (docs/08 §1).

// 161900 → "₹1,619"; paise are shown only if there are any: "₹719.50"
export function formatPaise(paise) {
  const digits = paise % 100 === 0 ? 0 : 2
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

// What someone types into a ₹ field: "1,200" → 120000, "719.5" → 71950; null = not a price. No float maths with money.
export function rupeesToPaise(text) {
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.replace(/[₹,\s]/g, ''))
  return m && Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
}
// 71950 → "719.50", 50000 → "500"
export const paiseToRupees = (paise) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100))

// Intl falls back to the browser's timezone without a word, so a missing one is an error here:
// a customer on holiday must still see the salon's clock.
function parts(moment, timeZone, options) {
  if (!timeZone) throw new Error('Pass the salon timezone')
  const list = new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(new Date(moment))
  return Object.fromEntries(list.map((p) => [p.type, p.value]))
}

// "10:30 am"
export function formatTime(moment, timeZone) {
  const p = parts(moment, timeZone, { hour: 'numeric', minute: '2-digit', hour12: true })
  return `${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`
}

// The API's salon-local clock: "14:45" → "2:45 pm"
export function formatClock(time) {
  const [h, m] = time.split(':')
  return `${Number(h) % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`
}

// ("10:30", "13:15") → "10:30 – 1:15": on a booking card the day makes am / pm clear
/** "8:15 – 9:00 pm", "11:30 am – 12:15 pm" */
export function formatClockSpan(start, end) {
  const [a, b] = [formatClock(start), formatClock(end)]
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} – ${b}`
}
export const formatClockRange = (start, end) => [start, end].map((t) => formatClock(t).slice(0, -3)).join(' – ')

// "+919825012345" → "98250 12345"; any other number as it is
export const formatPhone = (phone) => phone.replace(/^\+91(\d{5})(\d{5})$/, '$1 $2')

// 1 → "1st", 12 → "12th", 23 → "23rd"
export function ordinal(n) {
  const suffix = { one: 'st', two: 'nd', few: 'rd', other: 'th' }[new Intl.PluralRules('en', { type: 'ordinal' }).select(n)]
  return `${n}${suffix}`
}

// "10:30 am – 12:15 pm"
export const formatTimeRange = (start, end, timeZone) => `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`

// "Mon 14 Dec"
export function formatDay(moment, timeZone) {
  const p = parts(moment, timeZone, { weekday: 'short', day: 'numeric', month: 'short' })
  return `${p.weekday} ${p.day} ${p.month}`
}

// The API's salon-local dates, "2026-12-14" → "Mon 14 Dec". Read and written in UTC, so it cannot shift.
export const formatDate = (date) => formatDay(`${date}T00:00:00Z`, 'UTC')

// "2026-12-14" → "Monday, 14 Dec"
export function formatLongDate(date) {
  const p = parts(`${date}T00:00:00Z`, 'UTC', { weekday: 'long', day: 'numeric', month: 'short' })
  return `${p.weekday}, ${p.day} ${p.month}`
}

// "Today", "Tomorrow", then "Wed 16 Dec". `today` comes from the API: the salon's date, not the phone's.
export function formatDayWord(date, today) {
  const days = (Date.parse(date) - Date.parse(today)) / 86_400_000
  return ['Today', 'Tomorrow'][days] ?? formatDate(date)
}

// (['A', 'B', 'C'], 'or') → "A, B or C"
export const joinWords = (words, last) => [words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(` ${last} `)

// The month(s) of a date strip: "December 2026", "Nov – Dec 2026", "Dec 2026 – Jan 2027"
export function formatMonths(first, last) {
  const month = (date, style) => parts(`${date}T00:00:00Z`, 'UTC', { month: style, year: 'numeric' })
  if (first.slice(0, 7) === last.slice(0, 7)) return `${month(first, 'long').month} ${month(first, 'long').year}`
  const a = month(first, 'short'), b = month(last, 'short')
  return `${a.month}${a.year === b.year ? '' : ` ${a.year}`} – ${b.month} ${b.year}`
}

// The salon's date and minutes since midnight, right now.
export const nowIn = (timeZone) => clockIn(Date.now(), timeZone)

/** The same for any moment: { date: "2026-12-14", minutes: 630 } */
export function clockIn(moment, timeZone) {
  const p = parts(moment, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

// Minutes → "45 min", "1h", "1h 45m"
export function formatDuration(min) {
  if (min < 60) return `${min} min`
  const rest = min % 60
  return `${Math.floor(min / 60)}h${rest ? ` ${rest}m` : ''}`
}

// The same for screen readers: "1h 45m" and "₹" are read as letters or not at all.
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
export function speakDuration(min) {
  const h = Math.floor(min / 60), m = min % 60
  return [h && count(h, 'hour'), (m || !h) && count(m, 'minute')].filter(Boolean).join(' ')
}
export const speakPaise = (paise) => `rupees ${paise % 100 === 0 ? paise / 100 : (paise / 100).toFixed(2)}`
