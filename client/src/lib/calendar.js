// "Add to calendar" (C9): one .ics file that Google, Apple and Outlook all open. No library needed.
import { formatPaise } from './format.js'

const utc = (moment) => new Date(moment).toISOString().replace(/[-:]|\.\d{3}/g, '') // "20261214T050000Z"
const escape = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

// The format allows 75 bytes a line; a longer one goes on after a line break and a space.
function fold(line) {
  const size = (text) => new TextEncoder().encode(text).length
  const lines = ['']
  for (const char of line) {
    if (size(lines.at(-1) + char) > 75) lines.push(' ')
    lines[lines.length - 1] += char
  }
  return lines.join('\r\n')
}

export const mapsUrl = (salon) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeOf(salon))}`
export const placeOf = ({ name, address }) => [name, address?.line, address?.area, address?.city].filter(Boolean).join(', ')

/**
 * The visit as calendar text. Times in UTC: every calendar shows them in its own time zone.
 * Without the booking link on purpose: calendars are often shared, and the link can cancel the visit.
 */
export function calendarEvent({ booking, salon }) {
  const { payment } = booking
  const about = [
    booking.items.map((i) => i.name).join(', '),
    `With ${booking.staffName}`,
    payment.dueAtSalonPaise > 0 && `To pay at the salon: ${formatPaise(payment.dueAtSalonPaise)}`,
    salon.phone && `Salon: ${salon.phone}`,
  ].filter(Boolean).join('\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SalonBook//EN',
    'BEGIN:VEVENT',
    `UID:${booking.id}@salon-booking-app`, // the same visit added twice stays one entry
    `DTSTAMP:${utc(Date.now())}`,
    `DTSTART:${utc(booking.start)}`,
    `DTEND:${utc(booking.end)}`,
    `SUMMARY:${escape(`${salon.name} with ${booking.staffName}`)}`,
    `LOCATION:${escape(placeOf(salon))}`,
    `DESCRIPTION:${escape(about)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n'
}

export function downloadCalendar(data) {
  const url = URL.createObjectURL(new Blob([calendarEvent(data)], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${data.salon.slug}-visit.ics`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // slow phones are still reading it
}
