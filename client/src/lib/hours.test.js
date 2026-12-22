import { describe, expect, it } from 'vitest'
import { copyMonday, hoursOf, leaveChip, nextBreak, TIMES, todayLine, weekErrors, weekOf } from './hours.js'

const salon = { openingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '20:00', closed: day === 2 })), closedDates: ['2026-12-25'] }
const ravi = { weeklyHours: [{ day: 1, start: '12:00', end: '19:00' }], breaks: [{ day: 1, start: '15:00', end: '16:00' }], leaves: [] }
const day = (week, n) => week.find((d) => d.day === n)

describe('the week in the form', () => {
  it('Monday first; there and back gives the same', () => {
    const week = weekOf(salon, ravi)
    expect(week.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(day(week, 3)).toEqual({ day: 3, on: false, start: '10:00', end: '20:00', breaks: [] })
    expect(hoursOf(week)).toEqual({ weeklyHours: ravi.weeklyHours, breaks: ravi.breaks })
  })

  it('a new stylist works when the salon is open', () => {
    expect(hoursOf(weekOf(salon)).weeklyHours.map((h) => h.day)).toEqual([1, 3, 4, 5, 6, 0])
  })

  it('copy Monday: hours and breaks, not to the day the salon is closed, and no shared objects', () => {
    const week = copyMonday(weekOf(salon, ravi), salon)
    expect(day(week, 0)).toEqual({ day: 0, on: true, start: '12:00', end: '19:00', breaks: [{ start: '15:00', end: '16:00' }] })
    expect(day(week, 2).on).toBe(false)
    expect(day(week, 0).breaks[0]).not.toBe(day(week, 1).breaks[0])
  })

  it('every mistake at once; a day off has none', () => {
    const week = weekOf(salon, ravi)
    Object.assign(day(week, 1), { breaks: [{ start: '11:00', end: '12:30' }, { start: '16:00', end: '16:00' }] })
    Object.assign(day(week, 3), { on: true, start: '18:00', end: '10:00' })
    Object.assign(day(week, 4), { start: '18:00', end: '10:00' })
    expect(weekErrors(week)).toEqual({ '1.0': 'Must be within 12:00 pm – 7:00 pm', '1.1': 'Must be later than the start', 3: 'Must be later than the start' })
  })

  it('a new break is a usual one that fits and is not there yet', () => {
    expect(nextBreak({ start: '10:00', end: '20:00', breaks: [] })).toEqual({ start: '13:00', end: '14:00' })
    expect(nextBreak({ start: '10:00', end: '20:00', breaks: [{ start: '13:30', end: '14:30' }] })).toEqual({ start: '16:30', end: '17:00' })
  })

  it('times are quarters of an hour, 6 am to 11:45 pm', () => {
    expect([TIMES[0], TIMES[1], TIMES.at(-1)]).toEqual(['06:00', '06:15', '23:45'])
  })
})

describe('the list', () => {
  it("today's hours with breaks, or why there are none", () => {
    expect(todayLine(ravi, salon, '2026-12-14')).toBe('Today 12:00 pm – 7:00 pm · Break 3:00 – 4:00')
    expect(todayLine({ ...ravi, leaves: [{ date: '2026-12-14' }] }, salon, '2026-12-14')).toBe('Not working today')
    expect(todayLine(ravi, salon, '2026-12-16')).toBe('Not working today')
    expect(todayLine(ravi, salon, '2026-12-15')).toBe('Salon closed today')
    expect(todayLine(ravi, salon, '2026-12-25')).toBe('Salon closed today')
  })

  it('the next leave from today on', () => {
    const chip = (...dates) => leaveChip({ leaves: dates.map((date) => ({ date })) }, '2026-12-14')
    expect(chip()).toBeNull()
    expect(chip('2026-12-10')).toBeNull()
    expect(chip('2026-12-14')).toBe('On leave today')
    expect(chip('2026-12-18', '2026-12-16', '2026-12-10')).toBe('On leave Wed 16 Dec +1 more')
  })
})
