import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { Booking, Staff, TimeBlock } from '../models/index.js'
import { seedDemoSalon } from '../seed/demoSalon.js'
import { signAccess } from '../lib/auth.js'
import { zonedToUtc } from '../lib/time.js'
import { createBooking } from '../services/bookings.js'

// Owner daily work, endpoints 26–31 (docs/08 §2.6). Real app + in-memory MongoDB.
// Only Date is faked (vi.setSystemTime), so "now" is fixed and time-based tests never flake,
// while fetch and the MongoDB driver keep their real timers.
const IST = 'Asia/Kolkata'
const MONDAY = '2026-12-21' // Glow Studio is open; Shreya works 10–19 (break 13–14), Ravi 12–20
const SATURDAY = '2026-12-19'
const at = (hhmm, date = MONDAY) => {
  const [h, m] = hhmm.split(':').map(Number)
  return zonedToUtc(date, h * 60 + m, IST)
}
const setNow = (hhmm, date = MONDAY) => vi.setSystemTime(at(hhmm, date))

let mongod, server, base, demo, other

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = 'access-secret'
  process.env.JWT_REFRESH_SECRET = 'refresh-secret'
  process.env.BOOKING_LINK_SECRET = 'link-secret'
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  server = createApp().listen(0)
  base = `http://127.0.0.1:${server.address().port}/api`
}, 120_000)

afterAll(async () => {
  server?.close()
  await mongoose.disconnect()
  await mongod?.stop()
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setNow('10:05')
  await mongoose.connection.db.dropDatabase()
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()))
  demo = await seedDemoSalon()
  other = await seedDemoSalon({ slug: 'other-salon' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// A fresh access cookie per request: tests move the clock, and access tokens live 15 min.
const ownerOf = (salon) => {
  const send = (method) => async (path, body) => {
    const cookie = `access=${signAccess({ _id: new mongoose.Types.ObjectId(), salonId: salon._id })}`
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body && JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  return { get: send('GET'), post: send('POST'), patch: send('PATCH') }
}
const owner = () => ownerOf(demo.salon)
const otherOwner = () => ownerOf(other.salon)
const publicGet = (path) => fetch(base + path).then(async (r) => ({ status: r.status, body: await r.json() }))

// Creates a booking straight through the service (no lead-time check), then sets a status if asked.
async function book({ staff = demo.staff.shreya, services = [demo.services.haircut], time = '11:00', date = MONDAY,
  customer = { name: 'Priya Shah', phone: '+919876543210' }, paymentMode = 'at_salon', status, paidPaise } = {}) {
  const source = customer.phone ? 'online' : 'walk_in' // online bookings must have a phone
  const b = await createBooking({ salon: demo.salon, staffId: staff._id, services, start: at(time, date), customer, paymentMode, source })
  const set = {}
  if (status) set.status = status
  if (paidPaise !== undefined) set['payment.paidPaise'] = paidPaise
  if (Object.keys(set).length) await Booking.updateOne({ _id: b._id }, { $set: set })
  return String(b._id)
}
const blocksOf = (id) => TimeBlock.countDocuments({ bookingId: id })

describe('GET /owner/today', () => {
  it('defaults to salon-local today and hides held, expired and cancelled bookings', async () => {
    await book({ time: '10:00', status: 'in_chair' })
    await book({ staff: demo.staff.ravi, services: [demo.services.beard], time: '12:00', customer: { name: 'Aman', phone: '+919811111111' } })
    await book({ time: '15:00', paymentMode: 'full' }) // held (online, unpaid)
    await book({ time: '16:00', status: 'cancelled' })
    await book({ time: '17:00', status: 'expired' })

    const r = await owner().get('/owner/today')
    expect(r.status).toBe(200)
    expect(r.body.date).toBe(MONDAY)
    expect(r.body.staff.map((s) => s.name)).toEqual(['Shreya', 'Ravi'])

    const [shreya, ravi] = r.body.staff
    expect(shreya.breaks).toEqual([{ start: '13:00', end: '14:00' }])
    expect(ravi.breaks).toEqual([])
    expect(shreya.bookings.map((b) => b.time)).toEqual(['10:00'])
    expect(shreya.bookings[0]).toMatchObject({
      time: '10:00', end: '10:45', customer: 'Priya Shah', serviceLabel: 'Haircut',
      status: 'in_chair', paidPaise: 0, dueAtSalonPaise: 50000,
    })
    expect(ravi.bookings.map((b) => b.time)).toEqual(['12:00'])
  })

  it('serviceLabel shows the first service + how many more; money stays in paise', async () => {
    await book({ services: [demo.services.haircut, demo.services.colour], time: '11:00', paidPaise: 10000 })
    const card = (await owner().get('/owner/today')).body.staff[0].bookings[0]
    expect(card).toMatchObject({ serviceLabel: 'Haircut + 1', end: '12:45', paidPaise: 10000 })
    expect(typeof card.dueAtSalonPaise).toBe('number')
  })

  it('stats: counts, toCheckOut = in chair past their end, takenPaise = completed totals + other advances', async () => {
    await book({ time: '10:00', status: 'completed' }) // 50000 counts in full
    await book({ staff: demo.staff.ravi, time: '12:00', status: 'in_chair' }) // ends 12:45
    await book({ staff: demo.staff.ravi, services: [demo.services.beard], time: '13:00', status: 'waiting' })
    await book({ time: '15:00', paidPaise: 10000 }) // booked with ₹100 advance
    await book({ time: '16:00', status: 'cancelled', paidPaise: 99999 }) // not shown, not counted

    setNow('12:50')
    const { stats } = (await owner().get('/owner/today')).body
    expect(stats).toEqual({ booked: 4, inChair: 1, waiting: 1, toCheckOut: 1, takenPaise: 60000 })
  })

  it('an inactive stylist still shows up on a day they have bookings; another date can be asked for', async () => {
    await book({ staff: demo.staff.ravi, time: '12:00' })
    await Staff.updateOne({ _id: demo.staff.ravi._id }, { isActive: false })

    const today = (await owner().get('/owner/today')).body
    expect(today.staff.map((s) => [s.name, s.isActive])).toEqual([['Shreya', true], ['Ravi', false]])

    const wednesday = (await owner().get('/owner/today?date=2026-12-23')).body
    expect(wednesday.date).toBe('2026-12-23')
    expect(wednesday.staff.map((s) => s.name)).toEqual(['Shreya']) // Ravi inactive, no bookings that day

    expect((await owner().get('/owner/today?date=23-12-2026')).status).toBe(400)
  })
})

describe('GET /owner/bookings', () => {
  it('defaults to today onwards, sorted by start, paged', async () => {
    await book({ time: '11:00', date: SATURDAY }) // past: hidden by default
    await book({ time: '15:00' })
    await book({ time: '11:00' })
    await book({ time: '11:00', date: '2026-12-23' })

    const r = await owner().get('/owner/bookings')
    expect(r.status).toBe(200)
    expect(r.body.total).toBe(3)
    expect(r.body.page).toBe(1)
    expect(r.body.bookings.map((b) => `${b.date} ${b.time}`)).toEqual([`${MONDAY} 11:00`, `${MONDAY} 15:00`, '2026-12-23 11:00'])

    const page2 = await owner().get('/owner/bookings?limit=2&page=2')
    expect(page2.body.bookings).toHaveLength(1)
    expect(page2.body.total).toBe(3)

    const withPast = await owner().get(`/owner/bookings?from=${SATURDAY}&to=${MONDAY}`)
    expect(withPast.body.total).toBe(3)
  })

  it('filters by name or phone (case-insensitive), stylist and status', async () => {
    await book({ time: '11:00', customer: { name: 'Priya Shah', phone: '+919876543210' } })
    await book({ staff: demo.staff.ravi, time: '12:00', customer: { name: 'Aman Verma', phone: '+919811111111' }, status: 'waiting' })

    expect((await owner().get('/owner/bookings?q=PRIYA')).body.bookings.map((b) => b.customer.name)).toEqual(['Priya Shah'])
    expect((await owner().get('/owner/bookings?q=98111')).body.bookings.map((b) => b.customer.name)).toEqual(['Aman Verma'])
    expect((await owner().get(`/owner/bookings?staffId=${demo.staff.ravi._id}`)).body.total).toBe(1)
    expect((await owner().get('/owner/bookings?status=waiting')).body.bookings.map((b) => b.customer.name)).toEqual(['Aman Verma'])
  })

  it('a search with regex characters does not crash and matches literally', async () => {
    await book({ time: '11:00', customer: { name: 'a+b( Salon friend', phone: '+919800000001' } })
    await book({ time: '12:00', customer: { name: 'aab', phone: '+919800000002' } })

    const r = await owner().get(`/owner/bookings?q=${encodeURIComponent('a+b(')}`)
    expect(r.status).toBe(200)
    expect(r.body.bookings.map((b) => b.customer.name)).toEqual(['a+b( Salon friend'])
  })

  it('400 for a bad filter value', async () => {
    expect((await owner().get('/owner/bookings?status=held')).status).toBe(400)
    expect((await owner().get('/owner/bookings?from=yesterday')).status).toBe(400)
  })
})

describe('GET /owner/bookings/:id', () => {
  it('visitCount = completed visits of this phone in this salon; allowedActions follow the status', async () => {
    await book({ time: '11:00', date: '2026-12-14', status: 'completed' })
    await book({ time: '11:00', date: SATURDAY, status: 'completed' })
    await book({ time: '12:00', date: SATURDAY, status: 'no_show' }) // not a visit
    const id = await book({ time: '11:00' })

    const r = await owner().get(`/owner/bookings/${id}`)
    expect(r.status).toBe(200)
    expect(r.body.booking).toMatchObject({ id, status: 'booked', staffName: 'Shreya', visitCount: 2 })
    // Not started yet, so no "No-show" button.
    expect(r.body.booking.allowedActions).toEqual(['waiting', 'in_chair', 'move', 'cancel'])
  })

  it('walk-in without a phone has visitCount null; held bookings are not visible to the owner', async () => {
    const walkIn = await book({ time: '11:00', customer: { name: 'Walk-in' } })
    expect((await owner().get(`/owner/bookings/${walkIn}`)).body.booking.visitCount).toBeNull()

    const held = await book({ time: '15:00', paymentMode: 'full' })
    expect((await owner().get(`/owner/bookings/${held}`)).status).toBe(404)
  })
})

describe('PATCH /owner/bookings/:id/status', () => {
  it('follows the allowed moves and records who changed it', async () => {
    const id = await book({ time: '10:00' })

    const wrong = await owner().patch(`/owner/bookings/${id}/status`, { status: 'completed' }) // booked → completed is not a move
    expect(wrong.status).toBe(409)
    expect(wrong.body.error.code).toBe('INVALID_STATUS')

    for (const status of ['waiting', 'in_chair', 'completed']) {
      const r = await owner().patch(`/owner/bookings/${id}/status`, { status })
      expect(r.status, status).toBe(200)
      expect(r.body.booking.status).toBe(status)
    }
    const saved = await Booking.findById(id).lean()
    expect(saved.history.slice(-3).map((h) => [h.status, h.by])).toEqual([['waiting', 'salon'], ['in_chair', 'salon'], ['completed', 'salon']])

    expect((await owner().patch(`/owner/bookings/${id}/status`, { status: 'waiting' })).status).toBe(409) // completed is final
    expect((await owner().patch(`/owner/bookings/${id}/status`, { status: 'paid' })).status).toBe(400)
  })

  it('no-show only after the start time has passed', async () => {
    const id = await book({ time: '11:00' })

    const early = await owner().patch(`/owner/bookings/${id}/status`, { status: 'no_show' })
    expect(early.status).toBe(409)
    expect(early.body.error.code).toBe('NO_SHOW_TOO_EARLY')

    setNow('11:10')
    const late = await owner().patch(`/owner/bookings/${id}/status`, { status: 'no_show' })
    expect(late.status).toBe(200)
    expect(late.body.booking.status).toBe('no_show')
  })

  it('completing early frees the blocks from the next 15-minute mark on', async () => {
    const id = await book({ services: [demo.services.colour], time: '10:00', status: 'in_chair' }) // 10:00–11:00, 4 blocks
    setNow('10:20') // next mark 10:30 → 10:30 and 10:45 are freed, 10:00 and 10:15 stay (already used)

    const r = await owner().patch(`/owner/bookings/${id}/status`, { status: 'completed' })
    expect(r.status).toBe(200)
    const left = await TimeBlock.find({ bookingId: id }).sort({ start: 1 }).lean()
    expect(left.map((b) => b.start.toISOString())).toEqual([at('10:00').toISOString(), at('10:15').toISOString()])
  })
})

describe('another salon', () => {
  it('gets 404 for every booking endpoint and sees none of these bookings', async () => {
    const id = await book({ time: '11:00' })
    const b = otherOwner()

    expect((await b.get(`/owner/bookings/${id}`)).status).toBe(404)
    expect((await b.patch(`/owner/bookings/${id}/status`, { status: 'waiting' })).status).toBe(404)
    expect((await b.get('/owner/bookings/not-an-id')).status).toBe(404)
    expect((await b.get('/owner/bookings')).body.total).toBe(0)
    expect((await b.get('/owner/today')).body.staff.flatMap((s) => s.bookings)).toEqual([])
    expect((await Booking.findById(id)).status).toBe('booked')
  })
})
