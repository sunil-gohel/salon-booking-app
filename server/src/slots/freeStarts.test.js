import { describe, it, expect } from 'vitest'
import { freeStarts, pickStylist } from './freeStarts.js'

// Test helpers: write times as "10:30" instead of 630 so tests read like docs/07.
const m = (hhmm) => {
  const [h, min] = hhmm.split(':').map(Number)
  return h * 60 + min
}
const hhmm = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const range = (start, end) => ({ start: m(start), end: m(end) })

// Default input: an empty day for one stylist, 10:00–20:00, no lead-time limit.
const day = (overrides = {}) => ({
  window: range('10:00', '20:00'),
  breaks: [],
  takenStarts: new Set(),
  totalMin: 60,
  earliestStart: 0,
  ...overrides,
})

describe('freeStarts (docs/07 §10)', () => {
  it('1. empty day 10:00–20:00, 60 min → 37 starts from 10:00 to 19:00', () => {
    const starts = freeStarts(day())

    expect(starts).toHaveLength(37)
    expect(hhmm(starts[0])).toBe('10:00')
    expect(hhmm(starts.at(-1))).toBe('19:00')
  })

  it('2. worked example (Shreya, Mon 15 Dec) → 16 starts, 10:30 to 18:15', () => {
    const starts = freeStarts(
      day({
        breaks: [range('14:00', '15:00')],
        // Rahul 10:00–10:30, Sana 16:00–16:30
        takenStarts: new Set(['10:00', '10:15', '16:00', '16:15'].map(m)),
        totalMin: 45 + 60,
        earliestStart: m('08:30'), // now 08:00 + 30 min lead time
      }),
    )

    expect(starts.map(hhmm)).toEqual([
      '10:30', '10:45', '11:00', '11:15', '11:30', '11:45', '12:00', '12:15',
      '16:30', '16:45', '17:00', '17:15', '17:30', '17:45', '18:00', '18:15',
    ])
  })

  it('3. a visit that ends exactly when the break starts is allowed', () => {
    const starts = freeStarts(day({ breaks: [range('14:00', '15:00')], totalMin: 60 }))

    expect(starts.map(hhmm)).toContain('13:00') // 13:00–14:00
  })

  it('4. a visit that overlaps the break by 15 min is not allowed', () => {
    const starts = freeStarts(day({ breaks: [range('14:00', '15:00')], totalMin: 60 }))

    expect(starts.map(hhmm)).not.toContain('13:15') // 13:15–14:15
  })

  it('5. a 20-min service needs 2 blocks (30 min)', () => {
    const starts = freeStarts(
      day({
        window: range('10:00', '11:00'),
        takenStarts: new Set([m('10:30')]),
        totalMin: 20,
      }),
    )

    // 10:00 → 10:00 + 10:15 free ✓
    // 10:15 → needs 10:30, which is taken ✗
    // 10:45 → needs 11:00, which is past closing ✗
    expect(starts.map(hhmm)).toEqual(['10:00'])
  })

  it('6. lead time: now 11:10 on the same day → first start is 11:45', () => {
    const starts = freeStarts(day({ earliestStart: m('11:40') })) // 11:10 + 30 min

    expect(hhmm(starts[0])).toBe('11:45')
  })

  it('7. a visit longer than the whole window → no starts', () => {
    const starts = freeStarts(day({ window: range('10:00', '12:00'), totalMin: 180 }))

    expect(starts).toEqual([])
  })
})

describe('pickStylist for "Any" (docs/07 §5)', () => {
  it('8. two stylists free at 10:30 → picks the one with fewer booked minutes', () => {
    const picked = pickStylist([
      { staffId: 'shreya', bookedMin: 240, sortOrder: 1 },
      { staffId: 'ravi', bookedMin: 90, sortOrder: 2 },
    ])

    expect(picked.staffId).toBe('ravi')
  })
})
