import { describe, expect, it } from 'vitest'
import { formatDate, formatDay, formatDayWord, formatDuration, formatPaise, formatTime, formatTimeRange, joinWords, speakDuration, speakPaise } from './format.js'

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

describe('durations', () => {
  it.each([[45, '45 min', '45 minutes'], [60, '1h', '1 hour'], [105, '1h 45m', '1 hour 45 minutes'], [120, '2h', '2 hours'], [121, '2h 1m', '2 hours 1 minute']])('%i → %s, spoken "%s"', (min, text, spoken) => {
    expect(formatDuration(min)).toBe(text)
    expect(speakDuration(min)).toBe(spoken)
  })
})

it('speakPaise: words, because "₹" is skipped or misread by many screen readers', () => {
  expect(speakPaise(161900)).toBe('rupees 1619')
  expect(speakPaise(71950)).toBe('rupees 719.50')
})

it('day words: today, tomorrow, then the date; also over the end of a year', () => {
  expect(formatDayWord('2026-12-14', '2026-12-14')).toBe('Today')
  expect(formatDayWord('2027-01-01', '2026-12-31')).toBe('Tomorrow')
  expect(formatDayWord('2026-12-16', '2026-12-14')).toBe('Wed 16 Dec')
})

it('lists in words; a name that contains the word stays whole', () => {
  expect([['A'], ['A', 'B'], ['A', 'B', 'C']].map((w) => joinWords(w, 'or'))).toEqual(['A', 'A or B', 'A, B or C'])
  expect(joinWords(['Cut or trim', 'Spa'], 'and')).toBe('Cut or trim and Spa')
})
