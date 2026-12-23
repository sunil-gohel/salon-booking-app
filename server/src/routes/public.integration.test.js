import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { NO_LIMITS, listen, resetDb } from '../test/harness.js'
import { Booking, Staff, TimeBlock } from '../models/index.js'
import { seedDemoSalon } from '../seed/demoSalon.js'
import { addDays, utcToZoned, weekdayOf, zonedToUtc } from '../lib/time.js'
import { openNow } from './public.js'
import { claimBlocks } from '../services/bookings.js'
import { fakeRazorpay } from '../test/fakeRazorpay.js'

// Integration test: real Express app + real MongoDB in memory. Calls the API with fetch.
let mongod, server, base, demo

beforeAll(async () => {
  process.env.BOOKING_LINK_SECRET = 'test-secret'
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).init()))
  server = await listen(createApp({ limits: NO_LIMITS, razorpay: fakeRazorpay() })) // no network in tests
  base = `http://127.0.0.1:${server.address().port}/api`
}, 120_000)

afterAll(async () => {
  server?.close()
  await mongoose.disconnect()
  await mongod?.stop()
})

beforeEach(async () => {
  await resetDb()
  demo = await seedDemoSalon()
})

const IST = 'Asia/Kolkata'
// Next Monday that is at least 2 days away (inside the 14-day window, never "today").
function nextMonday() {
  let d = addDays(utcToZoned(new Date(), IST).date, 2)
  while (weekdayOf(d) !== 1) d = addDays(d, 1)
  return d
}
const at = (date, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return zonedToUtc(date, h * 60 + m, IST).toISOString() }
const get = (path) => fetch(base + path).then(async (r) => ({ status: r.status, body: await r.json(), headers: r.headers }))
const post = (path, data) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
  .then(async (r) => ({ status: r.status, body: await r.json() }))

const bookingBody = (over = {}) => ({
  salonSlug: 'glow-studio',
  serviceIds: [String(demo.services.haircut._id)],
  staffId: 'any',
  start: at(nextMonday(), '10:00'),
  customer: { name: 'Priya Shah', phone: '+91 98765 43210' },
  paymentMode: 'at_salon',
  ...over,
})

describe('GET /api/salons/:slug', () => {
  it('returns salon, active services by category and staff names', async () => {
    const r = await get('/salons/glow-studio')
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toContain('max-age=60')
    expect(r.body.salon.name).toBe('Glow Studio')
    expect(r.body.categories.map((c) => c.name)).toEqual(['Hair', 'Grooming']) // Facial is hidden
    const cut = r.body.categories[0].services.find((s) => s.name === 'Haircut')
    expect(cut).toMatchObject({ durationMin: 45, pricePaise: 50000, staffNames: ['Shreya', 'Ravi'] })
    expect(r.body.staff.map((s) => s.name)).toEqual(['Shreya', 'Ravi'])
  })

  it('404 in the standard error shape for an unknown or not-live salon', async () => {
    const r = await get('/salons/nope')
    expect(r.status).toBe(404)
    expect(r.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Salon not found' } })
  })
})

describe('"Open now" on C2, on the clock of the salon', () => {
  const week = (days) => days.map((day) => ({ day, open: '10:00', close: '20:30' }))
  const say = (utc, over = {}) => openNow({ timezone: 'Asia/Kolkata', openingHours: week([1, 2, 3, 4, 5, 6]), closedDates: [], ...over }, new Date(utc))
  it.each([
    ['open, one minute before the end', '2026-12-14T14:59:00Z', {}, true, 'Open now · Closes 8:30 pm'],
    ['the closing minute', '2026-12-14T15:00:00Z', {}, false, 'Closed now · Opens tomorrow 10:00 am'],
    ['before opening', '2026-12-14T04:29:00Z', {}, false, 'Closed now · Opens today 10:00 am'],
    ['the opening minute', '2026-12-14T04:30:00Z', {}, true, 'Open now · Closes 8:30 pm'],
    ['Saturday night, Sunday off', '2026-12-19T16:00:00Z', {}, false, 'Closed now · Opens Mon 10:00 am'],
    ['a closed date in the way', '2026-12-14T15:00:00Z', { closedDates: ['2026-12-15'] }, false, 'Closed now · Opens Wed 10:00 am'],
    ['a closed date today', '2026-12-14T05:00:00Z', { closedDates: ['2026-12-14'] }, false, 'Closed now · Opens tomorrow 10:00 am'],
    ['only Mondays, and next Monday is a closed date', '2026-12-14T15:00:00Z', { openingHours: week([1]), closedDates: ['2026-12-21'] }, false, 'Closed now · Opens Mon 28, 10:00 am'],
    ['no hours at all', '2026-12-14T05:00:00Z', { openingHours: [] }, false, 'Closed now'],
  ])('%s', (_, utc, over, isOpen, label) => {
    expect(say(utc, over)).toEqual({ isOpen, label })
  })
})

describe('availability', () => {
  it('days: 14 days, Tuesdays closed', async () => {
    const r = await get(`/salons/glow-studio/availability/days?serviceIds=${demo.services.haircut._id}&staffId=any`)
    expect(r.status).toBe(200)
    expect(r.body.totalMin).toBe(45)
    expect(r.body.days).toHaveLength(14)
    for (const d of r.body.days) {
      if (weekdayOf(d.date) === 2) expect(d.status).toBe('closed')
    }
  })

  it('one day: grouped slots for Shreya, haircut + colour (105 min)', async () => {
    const ids = [demo.services.haircut._id, demo.services.colour._id].join(',')
    const date = nextMonday()
    const r = await get(`/salons/glow-studio/availability?serviceIds=${ids}&staffId=${demo.staff.shreya._id}&date=${date}`)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ totalMin: 105, totalPaise: 200000, status: 'open' })
    const all = r.body.groups.flatMap((g) => g.slots.map((s) => s.time))
    expect(all).toHaveLength(20)
    expect(all[0]).toBe('10:00')
    expect(r.body.fastest).toMatchObject({ time: '10:00', staffName: 'Shreya', start: at(date, '10:00') })
  })

  it('next: the first free time of "any" and of every stylist who can do it all, in one request', async () => {
    const next = async (...services) => (await get(`/salons/glow-studio/availability/next?serviceIds=${services.map((s) => s._id).join(',')}`)).body
    const { haircut, colour, beard } = demo.services
    const cut = await next(haircut)
    expect(cut).toMatchObject({ totalMin: 45, today: utcToZoned(new Date(), 'Asia/Kolkata').date })
    expect(cut.staff.map((s) => s.staffId)).toEqual([String(demo.staff.shreya._id), String(demo.staff.ravi._id)])
    // The same answer as the day view of that date.
    for (const [staffId, slot] of [['any', cut.any], ...cut.staff.map((s) => [s.staffId, s.next])]) {
      const day = await get(`/salons/glow-studio/availability?serviceIds=${haircut._id}&staffId=${staffId}&date=${slot.date}`)
      expect(slot).toEqual({ date: slot.date, ...day.body.fastest })
    }
    expect((await next(haircut, colour)).staff.map((s) => s.staffId)).toEqual([String(demo.staff.shreya._id)])
    expect(await next(colour, beard)).toMatchObject({ any: null, staff: [] }) // nobody does both
  })

  it('next: skips days without a free time; null when the whole booking window is full', async () => {
    const url = `/salons/glow-studio/availability/next?serviceIds=${demo.services.colour._id}`
    const first = (await get(url)).body.staff[0].next
    await Staff.updateOne({ _id: demo.staff.shreya._id }, { $set: { leaves: [{ date: first.date }] } })
    expect((await get(url)).body.any.date > first.date).toBe(true)
    await Staff.updateOne({ _id: demo.staff.shreya._id }, { $set: { weeklyHours: [] } })
    expect((await get(url)).body).toMatchObject({ any: null, staff: [{ staffId: String(demo.staff.shreya._id), next: null }] })
  })

  it('400 when a service is missing or hidden', async () => {
    expect((await get('/salons/glow-studio/availability?date=2026-12-14')).body.error.code).toBe('VALIDATION_ERROR')
    const hidden = await get(`/salons/glow-studio/availability?serviceIds=${demo.services.facial._id}&date=${nextMonday()}`)
    expect(hidden.status).toBe(400)
  })
})

describe('POST /api/bookings', () => {
  it('pay at salon: books, blocks 3 × 15 min, and the slot disappears', async () => {
    const r = await post('/bookings', bookingBody())
    expect(r.status).toBe(201)
    expect(r.body.booking).toMatchObject({ status: 'booked', staffName: 'Shreya', totalPaise: 50000 })
    expect(r.body.manageToken).toEqual(expect.any(String))
    expect(await TimeBlock.countDocuments({ bookingId: r.body.booking.id })).toBe(3)

    const day = await get(`/salons/glow-studio/availability?serviceIds=${demo.services.haircut._id}&staffId=${demo.staff.shreya._id}&date=${nextMonday()}`)
    const times = day.body.groups.flatMap((g) => g.slots.map((s) => s.time))
    expect(times).not.toContain('10:00')
    expect(times).not.toContain('10:30') // would overlap 10:00–10:45
    expect(times).toContain('10:45')
  })

  it('online payment: held for 10 minutes', async () => {
    const r = await post('/bookings', bookingBody({ paymentMode: 'full' }))
    expect(r.status).toBe(201)
    expect(r.body.booking.status).toBe('held')
    expect(r.body.holdMinutes).toBe(10)
    const block = await TimeBlock.findOne({ bookingId: r.body.booking.id })
    expect(block.expiresAt.getTime()).toBe(new Date(r.body.booking.holdExpiresAt).getTime())
  })

  it('second customer for the same stylist + time gets 409 SLOT_TAKEN with nearby times', async () => {
    const body = bookingBody({ staffId: String(demo.staff.shreya._id) })
    expect((await post('/bookings', body)).status).toBe(201)
    const r = await post('/bookings', { ...body, customer: { name: 'Aman', phone: '9876500000' } })
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
    expect(r.body.error.details.nearby.length).toBeGreaterThan(0)
    expect(r.body.error.details.nearby.length).toBeLessThanOrEqual(6)
    expect(await Booking.countDocuments()).toBe(1)
  })

  it('"any stylist" gives the second customer the other free stylist', async () => {
    const body = bookingBody({ start: at(nextMonday(), '12:00') })
    const a = await post('/bookings', body)
    const b = await post('/bookings', { ...body, customer: { name: 'Aman', phone: '9876500000' } })
    expect([a.status, b.status]).toEqual([201, 201])
    expect(new Set([a.body.booking.staffName, b.body.booking.staffName])).toEqual(new Set(['Shreya', 'Ravi']))
  })

  it('race: 5 parallel requests for one slot → exactly one wins, no stray blocks', async () => {
    const body = bookingBody({ staffId: String(demo.staff.shreya._id) })
    const results = await Promise.all([0, 1, 2, 3, 4].map((i) => post('/bookings', { ...body, customer: { name: `C${i}`, phone: `98765000${i}0` } })))
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toHaveLength(4)
    expect(await TimeBlock.countDocuments()).toBe(3)
    expect(await Booking.countDocuments()).toBe(1)
  })

  it('claimBlocks removes its own partial blocks when it hits a taken one (insertMany bug fix)', async () => {
    const start = new Date(at(nextMonday(), '10:00'))
    const other = new mongoose.Types.ObjectId()
    // Someone already holds 10:30; our 10:00–10:45 visit would insert 10:00, 10:15, then fail on 10:30.
    await TimeBlock.create({ staffId: demo.staff.shreya._id, start: new Date(start.getTime() + 30 * 60000), bookingId: other, expiresAt: new Date(Date.now() + 60000) })
    const fake = { _id: new mongoose.Types.ObjectId(), staffId: demo.staff.shreya._id, start, end: new Date(start.getTime() + 45 * 60000) }
    await expect(claimBlocks(fake, new Date(Date.now() + 60000))).rejects.toThrow()
    expect(await TimeBlock.countDocuments({ bookingId: fake._id })).toBe(0)
    expect(await TimeBlock.countDocuments({ bookingId: other })).toBe(1)
  })

  it('validation: lists the bad fields; price never comes from the client', async () => {
    const r = await post('/bookings', { salonSlug: 'glow-studio', paymentMode: 'cash', customer: { name: '' } })
    expect(r.status).toBe(400)
    expect(r.body.error.details.fields).toEqual(expect.arrayContaining(['start', 'customer.name', 'customer.phone', 'paymentMode']))
    const ok = await post('/bookings', bookingBody({ totalPaise: 1 }))
    expect(ok.body.booking.totalPaise).toBe(50000)
  })

  it('a time that is not a free start (break) → 409', async () => {
    const r = await post('/bookings', bookingBody({ staffId: String(demo.staff.shreya._id), start: at(nextMonday(), '13:00') }))
    expect(r.status).toBe(409)
  })
})

describe('GET /api/manage/:token', () => {
  it('shows the booking for a valid link, 404 for a bad or old one', async () => {
    const made = await post('/bookings', bookingBody({ customer: { name: 'Priya Shah', phone: '9876543210', email: 'priya@example.com' } }))
    const r = await get(`/manage/${made.body.manageToken}`)
    expect(r.status).toBe(200)
    expect(r.body.booking).toMatchObject({ id: made.body.booking.id, status: 'booked', customer: { name: 'Priya Shah' } })
    expect(r.body.booking.customer.phone).toBeUndefined() // no personal data beyond the name
    expect(r.body.salon.cancellationHours).toBe(2)

    expect((await get('/manage/not-a-token')).status).toBe(404)
    await Booking.updateOne({ _id: made.body.booking.id }, { $inc: { manageTokenVersion: 1 } })
    expect((await get(`/manage/${made.body.manageToken}`)).status).toBe(404)
  })
})
