import { describe, expect, it } from 'vitest'
import { breakLines, copyFirst, hoursOf, leaveChip, nextBreak, TIMES, weekErrors, weekLines, weekOf, withBreaks } from './hours.js'

const salon = { openingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '20:00', closed: day === 2 })), closedDates: ['2026-12-25'] }
const ravi = { weeklyHours: [{ day: 1, start: '12:00', end: '19:00' }], breaks: [{ day: 1, start: '15:00', end: '16:00' }], leaves: [] }
const day = (week, n) => week.find((d) => d.day === n)

describe('the week in the form', () => {
  it('Monday first; there and back gives the same', () => {
    const week = weekOf(salon, ravi)
    expect(week.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(day(week, 3)).toEqual({ day: 3, on: false, start: '10:00', end: '20:00', breaks: [{ start: '15:00', end: '16:00' }] }) // ready to be switched on
    expect(hoursOf(week)).toEqual({ weeklyHours: ravi.weeklyHours, breaks: ravi.breaks })
  })

  it('a new stylist works when the salon is open', () => {
    expect(hoursOf(weekOf(salon)).weeklyHours.map((h) => h.day)).toEqual([1, 3, 4, 5, 6, 0])
  })

  it('copy the first working day: only to working days, and no shared objects', () => {
    const week = weekOf(salon, { ...ravi, weeklyHours: [{ day: 3, start: '12:00', end: '19:00' }, { day: 5, start: '10:00', end: '14:00' }], breaks: [{ day: 3, start: '15:00', end: '16:00' }] })
    const copied = copyFirst(week)
    expect(day(copied, 5)).toEqual({ day: 5, on: true, start: '12:00', end: '19:00', breaks: [{ start: '15:00', end: '16:00' }] })
    expect(day(copied, 5).breaks[0]).not.toBe(day(copied, 3).breaks[0])
    expect([1, 2, 4, 6, 0].map((n) => day(copied, n).on)).toEqual([false, false, false, false, false])
  })

  it('one break for every day; only the part within the hours is sent', () => {
    const week = withBreaks(weekOf(salon, { ...ravi, weeklyHours: [1, 3, 4].map((n) => ({ day: n, start: ['', '10:00', '', '13:30', '16:00'][n], end: '19:00' })) }), [{ start: '13:00', end: '14:00' }])
    expect(hoursOf(week).breaks).toEqual([{ day: 1, start: '13:00', end: '14:00' }, { day: 3, start: '13:30', end: '14:00' }])
  })

  it('every mistake at once; a day off has none', () => {
    const week = withBreaks(weekOf(salon, ravi), [{ start: '15:00', end: '16:00' }, { start: '16:00', end: '16:00' }])
    Object.assign(day(week, 3), { on: true, start: '18:00', end: '10:00' })
    Object.assign(day(week, 4), { start: '18:00', end: '10:00' })
    expect(weekErrors(week)).toEqual({ 'break.1': 'Must be later than the start', 3: 'Must be later than the start' })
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
  const hours = (days, start, end) => days.map((n) => ({ day: n, start, end }))
  const lines = (weeklyHours, breaks = []) => weekLines({ weeklyHours, breaks }, salon)

  it('the week in one line, or one per kind of day; not the day the salon is closed', () => {
    expect(lines(hours([3, 4, 5, 6, 0], '11:00', '21:00'), hours([3, 4, 5, 6, 0], '15:00', '16:00'))).toEqual(['Wed–Sun · 11 am – 9 pm · Break 3–4 pm'])
    expect(lines([...hours([1, 2, 3, 5], '10:00', '20:00'), ...hours([6], '10:30', '14:00')], hours([6], '11:30', '12:00'))).toEqual(['Mon, Wed, Fri · 10 am – 8 pm', 'Sat · 10:30 am – 2 pm · Break 11:30 am–12 pm'])
    expect(lines(hours([2], '10:00', '20:00'))).toEqual(['No working days'])
    expect(lines([])).toEqual(['No working days'])
  })

  it('the break: the same on all working days, different, or none', () => {
    const of = (breaks) => breakLines(weekOf(salon, { weeklyHours: hours([1, 3, 4], '10:00', '20:00'), breaks }))
    expect(of(hours([1, 3, 4], '15:00', '16:00'))).toEqual(['3–4 pm on working days'])
    expect(of(hours([1], '15:00', '16:00'))).toEqual(['Mon · 3–4 pm', 'Wed, Thu · no break'])
    expect(of([])).toEqual(['No break'])
  })

  it('the next leave from today on', () => {
    const chip = (...dates) => leaveChip({ leaves: dates.map((date) => ({ date })) }, '2026-12-14')
    expect(chip()).toBeNull()
    expect(chip('2026-12-10')).toBeNull()
    expect(chip('2026-12-14')).toBe('On leave today')
    expect(chip('2026-12-18', '2026-12-16', '2026-12-10')).toBe('On leave Wed 16 +1 more')
    expect(chip('2027-01-06')).toBe('On leave Wed 6 Jan')
  })
})
