import { describe, it, expect } from 'vitest'
import { dayAvailability, nearbySlots, groupOf } from './availability.js'
import { toMinutes as m } from '../lib/time.js'

const week = (fn) => [0, 1, 2, 3, 4, 5, 6].map(fn)
const salon = { openingHours: week((day) => ({ day, open: '10:00', close: '20:00', closed: day === 2 })), closedDates: ['2026-12-25'] }
const shreya = {
  _id: 's1', sortOrder: 1, serviceIds: ['cut', 'colour'],
  weeklyHours: week((day) => ({ day, start: '10:00', end: '19:00' })),
  breaks: week((day) => ({ day, start: '13:00', end: '14:00' })),
}
const ravi = { _id: 'r1', sortOrder: 2, serviceIds: ['cut', 'beard'], weeklyHours: week((day) => ({ day, start: '12:00', end: '20:00' })) }
const base = { salon, staffList: [shreya, ravi], now: { date: '2026-12-13', minutes: 600 }, taken: new Map() }

describe('dayAvailability', () => {
  it('lists Shreya\'s 105-minute starts on Mon 14 around her break', () => {
    const r = dayAvailability({ ...base, serviceIds: ['cut', 'colour'], totalMin: 105, date: '2026-12-14', staffId: 's1' })
    const times = r.slots.map((s) => s.minutes)
    expect(r.status).toBe('open')
    expect(times[0]).toBe(m('10:00'))
    expect(times).toContain(m('11:15'))
    expect(times).not.toContain(m('11:30')) // would run into lunch
    expect(times).toContain(m('14:00'))
    expect(times.at(-1)).toBe(m('17:15'))
    expect(times).toHaveLength(6 + 14)
  })

  it('leadMin: customers wait 30 min by default; the owner (leadMin 0) gets the next 15-minute mark', () => {
    const now = { date: '2026-12-14', minutes: m('10:20') }
    const args = { ...base, now, serviceIds: ['cut'], totalMin: 45, date: '2026-12-14', staffId: 's1' }

    expect(dayAvailability(args).slots[0].minutes).toBe(m('11:00')) // 10:20 + 30 → 10:50 → first grid start 11:00
    expect(dayAvailability({ ...args, leadMin: 0 }).slots[0].minutes).toBe(m('10:30'))
  })

  it('closed day and closed date', () => {
    expect(dayAvailability({ ...base, serviceIds: ['cut'], totalMin: 45, date: '2026-12-15' }).status).toBe('closed')
    expect(dayAvailability({ ...base, serviceIds: ['cut'], totalMin: 45, date: '2026-12-25' }).status).toBe('closed')
  })

  it('only stylists who can do every service', () => {
    const r = dayAvailability({ ...base, serviceIds: ['cut', 'beard'], totalMin: 60, date: '2026-12-14' })
    expect(new Set(r.slots.map((s) => s.staffId))).toEqual(new Set(['r1']))
  })

  it('"any" spreads work: fewest booked minutes wins', () => {
    const taken = new Map([['s1', new Set([m('15:00'), m('15:15')])]])
    const r = dayAvailability({ ...base, taken, serviceIds: ['cut'], totalMin: 45, date: '2026-12-14' })
    expect(r.slots.find((s) => s.minutes === m('12:00')).staffId).toBe('r1')
    expect(r.slots.find((s) => s.minutes === m('10:00')).staffId).toBe('s1') // only Shreya works at 10
  })

  it('today respects the 30-minute lead time', () => {
    const r = dayAvailability({ ...base, now: { date: '2026-12-14', minutes: m('16:05') }, serviceIds: ['cut'], totalMin: 45, date: '2026-12-14' })
    expect(r.slots[0].minutes).toBe(m('16:45'))
  })

  it('past day has nothing', () => {
    expect(dayAvailability({ ...base, serviceIds: ['cut'], totalMin: 45, date: '2026-12-12' }).slots).toEqual([])
  })

  it('a stylist on leave is skipped', () => {
    const away = { ...shreya, leaves: [{ date: '2026-12-14' }] }
    const r = dayAvailability({ ...base, staffList: [away], serviceIds: ['cut'], totalMin: 45, date: '2026-12-14' })
    expect(r.status).toBe('full')
  })
})

describe('nearbySlots and groups', () => {
  it('returns up to 6 closest times in order', () => {
    const slots = [600, 615, 630, 645, 660, 900, 915, 930].map((minutes) => ({ minutes }))
    expect(nearbySlots(slots, 650).map((s) => s.minutes)).toEqual([600, 615, 630, 645, 660, 900])
  })
  it('groups', () => {
    expect([m('11:45'), m('12:00'), m('17:00')].map(groupOf)).toEqual(['Morning', 'Afternoon', 'Evening'])
  })
})
