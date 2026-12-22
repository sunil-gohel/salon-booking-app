import { describe, expect, it } from 'vitest'
import { formatDate, formatDay, formatPaise, formatTime, formatTimeRange } from './format.js'

const IST = 'Asia/Kolkata'

it('these tests run in a browser timezone that is not the salon\'s', () => {
  expect(new Date('2026-12-14T05:00:00Z').getHours()).toBe(0) // New York, see vite.config.js
})

describe('formatPaise', () => {
  it.each([[161900, '₹1,619'], [0, '₹0'], [71950, '₹719.50'], [5, '₹0.05'], [12345600, '₹1,23,456']])('%i → %s', (paise, text) => {
    expect(formatPaise(paise)).toBe(text)
  })
})

describe('times are shown in the salon timezone', () => {
  it('time, day and range', () => {
    expect(formatTime('2026-12-14T05:00:00.000Z', IST)).toBe('10:30 am')
    expect(formatTime('2026-12-14T06:30:00.000Z', IST)).toBe('12:00 pm')
    expect(formatTimeRange('2026-12-14T05:00:00Z', '2026-12-14T06:45:00Z', IST)).toBe('10:30 am – 12:15 pm')
    expect(formatDay('2026-12-14T20:00:00.000Z', IST)).toBe('Tue 15 Dec') // already the next day in India
    expect(formatDay('2026-12-14T20:00:00.000Z', 'Europe/London')).toBe('Mon 14 Dec')
  })

  it('a missing timezone is an error, not silently the browser timezone', () => {
    expect(() => formatTime('2026-12-14T05:00:00Z')).toThrow(/timezone/)
    expect(() => formatDay('2026-12-14T05:00:00Z', '')).toThrow(/timezone/)
  })

  it('a salon-local date from the API needs no timezone', () => {
    expect(formatDate('2026-12-14')).toBe('Mon 14 Dec')
  })
})
