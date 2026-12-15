import { describe, it, expect } from 'vitest'
import { zonedToUtc, utcToZoned, addDays, weekdayOf, dayLabel, toClock, toMinutes } from './time.js'

const IST = 'Asia/Kolkata'

describe('time helpers', () => {
  it('converts salon-local time to UTC (IST is +5:30)', () => {
    expect(zonedToUtc('2026-12-15', 630, IST).toISOString()).toBe('2026-12-15T05:00:00.000Z')
    expect(zonedToUtc('2026-12-15', 0, IST).toISOString()).toBe('2026-12-14T18:30:00.000Z')
  })

  it('converts UTC back to salon-local date and minutes', () => {
    expect(utcToZoned(new Date('2026-12-14T18:30:00Z'), IST)).toEqual({ date: '2026-12-15', minutes: 0, weekday: 2 })
  })

  it('handles a zone with daylight saving', () => {
    // New York is UTC-4 in July, UTC-5 in December
    expect(zonedToUtc('2026-07-01', 600, 'America/New_York').toISOString()).toBe('2026-07-01T14:00:00.000Z')
    expect(zonedToUtc('2026-12-01', 600, 'America/New_York').toISOString()).toBe('2026-12-01T15:00:00.000Z')
  })

  it('does date maths and labels', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(weekdayOf('2026-12-14')).toBe(1)
    expect(dayLabel('2026-12-14')).toBe('Mon 14')
    expect(toClock(615)).toBe('10:15')
    expect(toMinutes('19:45')).toBe(1185)
  })
})
