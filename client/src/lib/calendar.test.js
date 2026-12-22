import { afterEach, expect, it, vi } from 'vitest'
import { calendarEvent } from './calendar.js'

afterEach(() => vi.useRealTimers())
const data = (over = {}) => ({
  booking: { id: 'x1', staffName: 'Shreya', items: [{ name: 'Haircut & blow dry' }, { name: 'Hair spa' }], start: '2026-12-14T05:00:00.000Z', end: '2026-12-14T06:45:00.000Z', payment: { dueAtSalonPaise: 141900 } },
  salon: { name: 'Glow, Unisex; Salon', phone: '+919800000000', address: { line: '12 CG Road', area: 'Satellite', city: 'Ahmedabad' }, ...over },
})
const unfold = (text) => text.replaceAll('\r\n ', '')

it('one event in UTC, with place, services and what is left to pay', () => {
  vi.useFakeTimers({ now: new Date('2026-12-10T08:09:10.123Z') })
  expect(unfold(calendarEvent(data())).split('\r\n')).toEqual([
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Salon Booking App//EN', 'BEGIN:VEVENT',
    'UID:x1@salon-booking-app', 'DTSTAMP:20261210T080910Z', 'DTSTART:20261214T050000Z', 'DTEND:20261214T064500Z',
    'SUMMARY:Glow\\, Unisex\\; Salon with Shreya',
    'LOCATION:Glow\\, Unisex\\; Salon\\, 12 CG Road\\, Satellite\\, Ahmedabad',
    'DESCRIPTION:Haircut & blow dry\\, Hair spa\\nWith Shreya\\nTo pay at the salon: ₹1\\,419\\nSalon: +919800000000',
    'END:VEVENT', 'END:VCALENDAR', '',
  ])
})

it('no line over 75 bytes (Outlook refuses them), and no letter is cut in half', () => {
  const text = calendarEvent(data({ name: 'सुंदर सैलून '.repeat(12) }))
  for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  expect(unfold(text)).toContain('सुंदर सैलून '.repeat(12))
})
