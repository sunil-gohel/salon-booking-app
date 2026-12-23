// O9: the booking rules in words.
import { formatClock } from './format.js'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "Customers can cancel until …" */
export const cancelChoice = (hours) => (hours ? `${plural(hours, 'hour')} before` : 'The visit starts')
export const cancelText = (hours) => (hours ? `Until ${plural(hours, 'hour')} before the visit` : 'Until the visit starts')
/** "A 10:30 am visit can be cancelled until 8:30 am.", or "… until 10:30 pm the day before." */
export function cancelExample(hours) {
  const minutes = 10 * 60 + 30 - hours * 60
  const daysBefore = Math.max(0, Math.ceil(-minutes / 1440))
  const clock = minutes + daysBefore * 1440
  const time = formatClock(`${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`)
  return `A 10:30 am visit can be cancelled until ${time}${['', ' the day before'][daysBefore] ?? ` ${daysBefore} days before`}.`
}
/** "Customers can book up to …" */
export const windowChoice = (days) => `${plural(days, 'day')} ahead`
export const windowText = (days) => `Up to ${plural(days, 'day')}`

/** The choices for a rule, with the one that is set now even if it is an unusual one. */
export const choicesWith = (list, now) => [...new Set([...list, now])].sort((a, b) => a - b)
export const CANCEL_HOURS = [0, 1, 2, 4, 6, 12, 24, 48]
export const WINDOW_DAYS = [7, 14, 21, 30, 45, 60]

/** "Glow Unisex Salon · 98250 12345 · Satellite, Ahmedabad" is one line, so without the street. */
export const placeLine = ({ area, city } = {}) => [area, city].filter(Boolean).join(', ')
