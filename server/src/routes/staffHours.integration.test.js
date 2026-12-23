import { describe, expect, it } from 'vitest'
import { Booking, Staff } from '../models/index.js'
import { createBooking } from '../services/bookings.js'
import { MONDAY, at, call, ownerHeaders, setNow, useTestApp } from '../test/harness.js'

// O8: new hours, breaks or leave that leave a booked visit outside. The owner is told before anything is saved,
// and nothing is ever moved or cancelled for them. Now: Mon 21 Dec, 10:05. Shreya: 10–19, break 13–14, Tue off.
const t = useTestApp()
const WEDNESDAY = '2026-12-23'

const book = async (time, { date = MONDAY, staff = t.demo.staff.shreya, name = 'Priya Shah', status = 'booked' } = {}) => String((await createBooking({
  salon: t.demo.salon, staffId: staff._id, services: [t.demo.services.haircut], start: at(time, date),
  customer: { name, phone: '+919876543210' }, paymentMode: status === 'held' ? 'full' : 'at_salon', status,
}))._id)
const patch = (body, staff = t.demo.staff.shreya) => call(`${t.base}/owner/staff/${staff._id}`, { method: 'PATCH', body, headers: ownerHeaders(t.demo.salon) })
const hours = (start, end) => [0, 1, 3, 4, 5, 6].map((day) => ({ day, start, end }))
const outside = (r) => r.body.error?.details.bookings?.map((b) => b.id)
const saved = () => Staff.findById(t.demo.staff.shreya._id).lean()

describe('PATCH /owner/staff/:id with bookings outside the new hours', () => {
  it('409 with the bookings by time, and nothing is saved', async () => {
    const late = await book('18:00', { date: WEDNESDAY, name: 'Meera K.' })
    const early = await book('17:30')
    await book('15:00')
    const r = await patch({ role: 'Changed', weeklyHours: hours('10:00', '18:00') })
    expect(r.status).toBe(409)
    expect(r.body.error).toMatchObject({ code: 'BOOKINGS_NEED_ATTENTION', message: '2 bookings need your attention first' })
    const same = { serviceLabel: 'Haircut', services: ['Haircut'], status: 'booked', source: 'online', paidPaise: 0, dueAtSalonPaise: 50000, reason: 'hours' }
    expect(r.body.error.details.bookings).toEqual([
      { id: early, customer: 'Priya Shah', date: MONDAY, time: '17:30', end: '18:15', ...same },
      { id: late, customer: 'Meera K.', date: WEDNESDAY, time: '18:00', end: '18:45', ...same },
    ])
    expect(await saved()).toMatchObject({ role: 'Senior stylist' })
    expect((await saved()).weeklyHours[0].end).toBe('19:00')
  })

  it('saved once the owner accepts exactly these bookings; the bookings stay as they are', async () => {
    const id = await book('18:00')
    const before = await Booking.findById(id).lean()
    const weeklyHours = hours('10:00', '18:00')
    const r = await patch({ weeklyHours, acceptBookings: [id] })
    expect(r.status).toBe(200)
    expect(r.body.staff.weeklyHours).toEqual(weeklyHours)
    expect(await Booking.findById(id).lean()).toEqual(before)
  })

  it('a booking that came in after the warning is not accepted unseen: all are listed again', async () => {
    const seen = await book('18:00')
    const unseen = await book('18:00', { date: WEDNESDAY })
    const r = await patch({ weeklyHours: hours('10:00', '18:00'), acceptBookings: [seen] })
    expect(outside(r)).toEqual([seen, unseen])
  })

  it('a day off, a leave, a break and a stylist who leaves count too', async () => {
    const id = await book('15:00')
    const found = async (body) => (await patch(body)).body.error.details.bookings.map((b) => [b.id, b.reason])
    expect(await found({ weeklyHours: hours('10:00', '19:00').filter((h) => h.day !== 1) })).toEqual([[id, 'day_off']])
    expect(await found({ leaves: [{ date: MONDAY }] })).toEqual([[id, 'leave']])
    expect(await found({ breaks: [{ day: 1, start: '15:30', end: '16:00' }] })).toEqual([[id, 'break']])
    expect(await found({ isActive: false })).toEqual([[id, 'left']])
  })

  it('exactly up to the edge is inside', async () => {
    await book('15:00') // until 15:45
    expect((await patch({ weeklyHours: hours('15:00', '15:45'), breaks: [{ day: 1, start: '14:00', end: '15:00' }, { day: 1, start: '15:45', end: '16:00' }] })).status).toBe(200)
  })

  it('only what this change causes: one already outside does not come up again', async () => {
    const id = await book('18:00')
    await patch({ weeklyHours: hours('10:00', '18:00'), acceptBookings: [id] })
    expect((await patch({ role: 'Colourist' })).status).toBe(200)
    expect((await patch({ weeklyHours: hours('10:00', '17:00') })).status).toBe(200)
    expect((await patch({ leaves: [{ date: MONDAY }] })).status).toBe(200) // another reason, but the time did not fit before either
  })

  it('over, cancelled, held and other stylists do not count; waiting and late does', async () => {
    await book('16:00', { status: 'cancelled' })
    await book('17:00', { status: 'held' })
    await book('18:00', { staff: t.demo.staff.ravi })
    await book('10:15')
    const waiting = await book('11:00', { status: 'waiting' })
    setNow('11:10')
    expect(outside(await patch({ leaves: [{ date: MONDAY }] }))).toEqual([waiting])
  })

  it('bad input first, and acceptBookings must be a list of ids', async () => {
    await book('18:00')
    expect((await patch({ name: '', weeklyHours: hours('10:00', '18:00') })).body.error.details.fields).toEqual(['name'])
    expect((await patch({ weeklyHours: hours('10:00', '18:00'), acceptBookings: true })).body.error.details.fields).toEqual(['acceptBookings'])
  })
})

describe('PATCH /owner/staff/:id with "Works here" off or a skill less', () => {
  const reasons = (r) => r.body.error?.details.bookings.map((b) => [b.customer, b.reason])
  const without = (service) => t.demo.staff.shreya.serviceIds.map(String).filter((id) => id !== String(service._id))

  it('leaving: every visit to come, also one that is outside the hours already; saved once accepted', async () => {
    const late = await book('18:00', { name: 'Late L.' })
    const early = await book('11:00', { name: 'Early E.' })
    await patch({ weeklyHours: hours('10:00', '18:00'), acceptBookings: [late] })
    const r = await patch({ isActive: false })
    expect(r.status).toBe(409)
    expect(reasons(r)).toEqual([['Early E.', 'left'], ['Late L.', 'left']])
    expect((await saved()).isActive).toBe(true)
    expect((await patch({ isActive: false, acceptBookings: [early, late] })).body.staff.isActive).toBe(false)
    expect(await Booking.countDocuments({ status: 'booked', staffId: t.demo.staff.shreya._id })).toBe(2)
  })

  it('no visits to come: no warning; and whoever has left is not asked about again', async () => {
    const id = await book('11:00')
    await patch({ isActive: false, acceptBookings: [id] })
    expect((await patch({ weeklyHours: [], serviceIds: [] })).status).toBe(200)
    expect((await patch({ isActive: true })).status).toBe(200)
  })

  it('a skill that a visit needs is taken away: only that visit, and only once', async () => {
    const id = await book('15:00')
    const { colour, haircut } = t.demo.services
    expect((await patch({ serviceIds: without(colour) })).status).toBe(200)
    const r = await patch({ serviceIds: without(haircut) })
    expect(reasons(r)).toEqual([['Priya Shah', 'skill']])
    expect(r.body.error.details.bookings[0].cannotDo).toEqual(['Haircut'])
    expect((await patch({ serviceIds: without(haircut), acceptBookings: [id] })).status).toBe(200)
    expect((await patch({ role: 'Colourist' })).status).toBe(200)
  })

  it('a visit with two services: only the one that is gone is named', async () => {
    const { colour, haircut } = t.demo.services
    await createBooking({ salon: t.demo.salon, staffId: t.demo.staff.shreya._id, services: [haircut, colour], start: at('11:00'), customer: { name: 'Both B.', phone: '+919876543210' }, paymentMode: 'at_salon', status: 'booked' })
    const [both] = (await patch({ serviceIds: without(colour) })).body.error.details.bookings
    expect([both.services, both.cannotDo]).toEqual([['Haircut', 'Hair colour'], ['Hair colour']])
  })

  it('hours and skill in one save: each visit once', async () => {
    await book('18:00')
    expect(reasons(await patch({ serviceIds: without(t.demo.services.haircut), weeklyHours: hours('10:00', '17:00') }))).toEqual([['Priya Shah', 'skill']])
  })

  it('not offered anywhere any more, but the name stays on old bookings', async () => {
    const id = await book('11:00')
    const shreya = String(t.demo.staff.shreya._id), cut = t.demo.services.haircut._id
    await patch({ isActive: false, acceptBookings: [id] })
    const get = async (path, headers) => JSON.stringify((await call(`${t.base}${path}`, { headers })).body)
    const mine = ownerHeaders(t.demo.salon)
    const paths = [`/salons/glow-studio`, `/salons/glow-studio/availability?serviceIds=${cut}&date=${WEDNESDAY}`, `/salons/glow-studio/availability/next?serviceIds=${cut}`]
    for (const path of paths) {
      const text = await get(path)
      expect(text, path).not.toMatch(/"error"|Shreya/)
      expect(text, path).not.toContain(shreya)
    }
    expect((await call(`${t.base}/salons/glow-studio/availability?serviceIds=${cut}&date=${WEDNESDAY}&staffId=${shreya}`)).status).toBe(400)
    expect(await get(`/owner/free-now?serviceIds=${cut}`, mine)).not.toMatch(/"error"|Shreya/)
    expect(await get(`/owner/bookings/${id}`, mine)).toContain('"staffName":"Shreya"')
    expect(await get('/owner/today', mine)).toContain('Shreya')
  })
})

describe('hours are on the quarter of an hour, like the slots', () => {
  it('400 for 10:10 in stylist hours, breaks and opening hours', async () => {
    expect((await patch({ weeklyHours: [{ day: 1, start: '10:10', end: '18:00' }], breaks: [{ day: 1, start: '13:00', end: '13:20' }] })).body.error.details.fields).toEqual(['weeklyHours.0', 'breaks.0'])
    const r = await call(`${t.base}/owner/salon`, { method: 'PATCH', body: { openingHours: [{ day: 1, open: '09:50', close: '20:00' }] }, headers: ownerHeaders(t.demo.salon) })
    expect(r.body.error.details.fields).toEqual(['openingHours.0'])
  })
})
