// Money and time for the screen. The API sends integer paise and UTC moments (docs/08 §1).

// 161900 → "₹1,619"; paise are shown only if there are any: "₹719.50"
export function formatPaise(paise) {
  const digits = paise % 100 === 0 ? 0 : 2
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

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

// "10:30 am – 12:15 pm"
export const formatTimeRange = (start, end, timeZone) => `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`

// "Mon 14 Dec"
export function formatDay(moment, timeZone) {
  const p = parts(moment, timeZone, { weekday: 'short', day: 'numeric', month: 'short' })
  return `${p.weekday} ${p.day} ${p.month}`
}

// The API's salon-local dates, "2026-12-14" → "Mon 14 Dec". Read and written in UTC, so it cannot shift.
export const formatDate = (date) => formatDay(`${date}T00:00:00Z`, 'UTC')

// "Today", "Tomorrow", then "Wed 16 Dec". `today` comes from the API: the salon's date, not the phone's.
export function formatDayWord(date, today) {
  const days = (Date.parse(date) - Date.parse(today)) / 86_400_000
  return ['Today', 'Tomorrow'][days] ?? formatDate(date)
}

// (['A', 'B', 'C'], 'or') → "A, B or C"
export const joinWords = (words, last) => [words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(` ${last} `)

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
