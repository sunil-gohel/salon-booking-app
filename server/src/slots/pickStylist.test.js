import { describe, it, expect } from 'vitest'
import { pickStylist } from './pickStylist.js'

const shreya = { staffId: 'shreya', bookedMin: 240, sortOrder: 1 }
const ravi = { staffId: 'ravi', bookedMin: 90, sortOrder: 2 }

describe('pickStylist for "Any" (docs/07 §5)', () => {
  it('8. two stylists free at 10:30 → picks the one with fewer booked minutes', () => {
    expect(pickStylist([shreya, ravi]).staffId).toBe('ravi')
  })

  it('prefers the stylist the customer had last time, even if busier', () => {
    expect(pickStylist([shreya, ravi], 'shreya').staffId).toBe('shreya')
  })

  it('same booked minutes → falls back to the lower sortOrder', () => {
    const neha = { staffId: 'neha', bookedMin: 90, sortOrder: 3 }

    expect(pickStylist([neha, ravi]).staffId).toBe('ravi')
  })
})
