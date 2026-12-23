import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { NO_LIMITS, createOwners, listen, ownerHeaders, resetDb } from '../test/harness.js'
import { Booking, Payment, Staff, TimeBlock } from '../models/index.js'
import { seedDemoSalon } from '../seed/demoSalon.js'
import { manageTokenFor } from '../lib/manageToken.js'
import { zonedToUtc } from '../lib/time.js'
import { SlotTakenError, claimBlocks, createBooking } from '../services/bookings.js'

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
  server = await listen(createApp({ limits: NO_LIMITS }))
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
  await resetDb()
  demo = await seedDemoSalon()
  other = await seedDemoSalon({ slug: 'other-salon' })
  await createOwners(demo.salon, other.salon)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// A fresh access cookie per request: tests move the clock, and access tokens live 15 min.
const ownerOf = (salon) => {
  const send = (method) => async (path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...ownerHeaders(salon) },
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
    expect(stats).toEqual({ booked: 4, inChair: 1, waiting: 1, toCheckOut: 1, takenPaise: 60000, refundsNeedingAttention: 0 })
  })

  it('a waiting card says since when, in salon time; other cards do not', async () => {
    const id = await book({ time: '10:30' })
    await book({ staff: demo.staff.ravi, time: '12:00' })
    setNow('10:28')
    await owner().patch(`/owner/bookings/${id}/status`, { status: 'waiting' })
    setNow('10:40')
    const [shreya, ravi] = (await owner().get('/owner/today')).body.staff
    expect(shreya.role).toBe(demo.staff.shreya.role)
    expect(shreya.bookings[0].waitingSince).toBe('10:28')
    expect(ravi.bookings[0]).not.toHaveProperty('waitingSince')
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

  it('every row names its services; a cancelled one says what happened to the money', async () => {
    const paid = await book({ services: [demo.services.haircut, demo.services.colour], time: '11:00', paidPaise: 10000 })
    const free = await book({ time: '15:00' })
    for (const id of [paid, free]) await owner().post(`/owner/bookings/${id}/cancel`)
    await Payment.create({ salonId: demo.salon._id, bookingId: paid, amountPaise: 10000, status: 'refunded', refundStatus: 'processed', razorpayOrderId: 'order_list' })
    const { bookings } = (await owner().get('/owner/bookings')).body
    expect(bookings.map((b) => [b.services, b.refund])).toEqual([[['Haircut', 'Hair colour'], { status: 'processed', amountPaise: 10000 }], [['Haircut'], undefined]])
  })

  it('a phone number as people write it: with spaces, +91 or a 0 in front', async () => {
    await book({ time: '11:00', customer: { name: 'Priya Shah', phone: '+919876543210' } })
    for (const q of ['98765 43210', '+91 98765-43210', '098765 43210']) expect((await owner().get(`/owner/bookings?q=${encodeURIComponent(q)}`)).body.total, q).toBe(1)
    expect((await owner().get('/owner/bookings?q=0')).body.total).toBe(1) // "0" is still a digit of it
  })

  it('nothing found: says whether the salon has any booking at all; held ones and other salons do not count', async () => {
    const empty = async (query = '') => { const { total, hasAny } = (await owner().get(`/owner/bookings${query}`)).body; return [total, hasAny] }
    await book({ time: '15:00', paymentMode: 'full' }) // held
    expect(await empty()).toEqual([0, false])
    await book({ time: '11:00', date: SATURDAY })
    expect(await empty()).toEqual([0, true])
    expect(await empty(`?from=${SATURDAY}`)).toEqual([1, true])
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

// ---------- Part 2: move, cancel, free-now, walk-ins (30–31) ----------
const slotTimes = async (serviceId, staffId) => {
  const r = await publicGet(`/salons/glow-studio/availability?serviceIds=${serviceId}&staffId=${staffId}&date=${MONDAY}`)
  return r.body.groups.flatMap((g) => g.slots.map((s) => s.time))
}
const blockTimes = async (id) =>
  (await TimeBlock.find({ bookingId: id }).sort({ start: 1 }).lean()).map((b) => [String(b.staffId), b.start.toISOString()])
const onlineBooking = (time, services = [demo.services.haircut]) => fetch(`${base}/bookings`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    salonSlug: 'glow-studio', serviceIds: services.map((s) => String(s._id)), staffId: String(demo.staff.shreya._id),
    start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode: 'at_salon',
  }),
}).then(async (r) => ({ status: r.status, body: await r.json() }))

describe('POST /owner/bookings/:id/move', () => {
  it('moves to another stylist and time, moves the blocks and records it', async () => {
    const id = await book({ time: '11:00' })
    const r = await owner().post(`/owner/bookings/${id}/move`, { staffId: String(demo.staff.ravi._id), start: at('15:00').toISOString() })

    expect(r.status).toBe(200)
    expect(r.body.booking).toMatchObject({ time: '15:00', end: '15:45', staffName: 'Ravi' })
    expect((await blockTimes(id)).map(([staff]) => staff)).toEqual(Array(3).fill(String(demo.staff.ravi._id)))
    expect((await Booking.findById(id).lean()).history.at(-1)).toMatchObject({ status: 'moved', by: 'salon' })
  })

  it("may overlap the booking's own old time (its own blocks count as free)", async () => {
    const id = await book({ time: '11:00' })
    const r = await owner().post(`/owner/bookings/${id}/move`, { start: at('11:15').toISOString() })
    expect(r.status).toBe(200)
    expect(r.body.booking.time).toBe('11:15')
  })

  it('409 SLOT_TAKEN with nearby times when the new time is busy; nothing changes', async () => {
    const id = await book({ time: '11:00' })
    await book({ time: '12:00', customer: { name: 'Aman', phone: '+919811111111' } })
    const before = await blockTimes(id)

    const r = await owner().post(`/owner/bookings/${id}/move`, { start: at('12:15').toISOString() })
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
    expect(r.body.error.details.nearby.length).toBeGreaterThan(0)
    expect(await blockTimes(id)).toEqual(before)
    expect((await Booking.findById(id)).start.toISOString()).toBe(at('11:00').toISOString())
  })

  it('if the new blocks are taken in the meantime (E11000), the old blocks come back', async () => {
    const id = await book({ time: '11:00' })
    const before = await blockTimes(id)
    // Someone grabs the new time between our check and our insert.
    vi.spyOn(TimeBlock, 'insertMany').mockRejectedValueOnce(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }))

    const r = await owner().post(`/owner/bookings/${id}/move`, { start: at('15:00').toISOString() })
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
    expect(await blockTimes(id)).toEqual(before)
    expect((await Booking.findById(id)).start.toISOString()).toBe(at('11:00').toISOString())
  })

  it('only booked or waiting bookings move; the new stylist must do every service', async () => {
    const done = await book({ time: '10:00', status: 'completed' })
    expect((await owner().post(`/owner/bookings/${done}/move`, { start: at('15:00').toISOString() })).body.error.code).toBe('INVALID_STATUS')

    const colour = await book({ services: [demo.services.colour], time: '11:00' })
    const r = await owner().post(`/owner/bookings/${colour}/move`, { staffId: String(demo.staff.ravi._id), start: at('15:00').toISOString() })
    expect(r.status).toBe(400)
    expect(r.body.error.details.fields).toEqual(['staffId'])
  })
})

describe('moved to another day', () => {
  const NEXT_MONDAY = '2026-12-28'

  it("the customer's link stays the same and works until a day after the new time", async () => {
    const id = await book({ time: '11:00' })
    const link = `/manage/${manageTokenFor(await Booking.findById(id))}` // as in the email
    expect((await owner().post(`/owner/bookings/${id}/move`, { start: at('15:00', NEXT_MONDAY).toISOString() })).status).toBe(200)

    setNow('10:00', NEXT_MONDAY) // long after the date written into the link
    const r = await publicGet(link)
    expect(r.status).toBe(200)
    expect(r.body.booking.start).toBe(at('15:00', NEXT_MONDAY).toISOString())
    setNow('15:44', '2026-12-29')
    expect((await publicGet(link)).status).toBe(200)
    setNow('15:46', '2026-12-29')
    expect((await publicGet(link)).status).toBe(404)
  })

  it('who was waiting today is "booked" on the other day, but still waiting after a move within today', async () => {
    const id = await book({ time: '10:15', status: 'waiting' })
    expect((await owner().post(`/owner/bookings/${id}/move`, { start: at('11:15').toISOString() })).body.booking.status).toBe('waiting')
    const r = await owner().post(`/owner/bookings/${id}/move`, { start: at('11:15', NEXT_MONDAY).toISOString() })
    expect(r.body.booking).toMatchObject({ status: 'booked', date: NEXT_MONDAY, time: '11:15' })
  })

  it('waiting again on the new day: since the last check-in, not the first', async () => {
    const id = await book({ time: '10:15' })
    const wait = () => owner().patch(`/owner/bookings/${id}/status`, { status: 'waiting' })
    await wait()
    await owner().post(`/owner/bookings/${id}/move`, { start: at('11:15', NEXT_MONDAY).toISOString() })
    setNow('11:05', NEXT_MONDAY)
    expect((await wait()).body.booking.waitingSince).toBe('11:05')
  })
})

describe('GET /owner/bookings/:id/move-options', () => {
  const options = (id, query = '') => owner().get(`/owner/bookings/${id}/move-options${query}`)
  const times = (r) => r.body.slots.map((s) => s.time)

  it('without a question: the same stylist and day, every stylist, every day that can be booked', async () => {
    const id = await book({ time: '11:00' })
    const r = await options(id)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ staffId: String(demo.staff.shreya._id), date: MONDAY, totalMin: 45 })
    expect(r.body.staff).toEqual([
      { staffId: String(demo.staff.shreya._id), name: 'Shreya' }, { staffId: String(demo.staff.ravi._id), name: 'Ravi' },
    ])
    expect(r.body.days).toHaveLength(demo.salon.settings.bookingWindowDays)
    expect(r.body.days[0]).toEqual({ date: MONDAY, status: 'open', free: r.body.slots.length })
    expect(r.body.slots.find((s) => s.time === '12:15')).toEqual({ time: '12:15', start: at('12:15').toISOString() })
  })

  it("the next 15-minute mark counts (no 30 minutes lead), the booking's own time is free for a shift, but not offered as such", async () => {
    const id = await book({ time: '11:00' })
    const r = await options(id) // 10:05 now; Shreya's break is 13–14
    expect(times(r).slice(0, 6)).toEqual(['10:15', '10:30', '10:45', '11:15', '11:30', '11:45'])
    // The same time with somebody else is a move.
    expect(times(await options(id, `?staffId=${demo.staff.ravi._id}&date=2026-12-23`))).toContain('12:00')
    await book({ time: '12:15', staff: demo.staff.ravi, customer: { name: 'Aman', phone: '+919811111111' } })
    const ravi = await options(id, `?staffId=${demo.staff.ravi._id}`)
    expect(times(ravi)[0]).toBe('13:00')
  })

  it('what is offered can be booked, also right now', async () => {
    const id = await book({ time: '11:00' })
    const [first] = (await options(id)).body.slots
    const r = await owner().post(`/owner/bookings/${id}/move`, { staffId: String(demo.staff.shreya._id), start: first.start })
    expect([r.status, r.body.booking.time]).toEqual([200, '10:15'])
  })

  it('a stylist who cannot do it is listed with the reason; asking for them falls back to one who can', async () => {
    const id = await book({ services: [demo.services.haircut, demo.services.colour], time: '11:00' })
    const r = await options(id, `?staffId=${demo.staff.ravi._id}`)
    expect(r.body.staff[1]).toEqual({ staffId: String(demo.staff.ravi._id), name: 'Ravi', cannotDo: ['Hair colour'] })
    expect(r.body.staffId).toBe(String(demo.staff.shreya._id))
  })

  it('a stylist who has left is not offered; nobody can do it: empty lists', async () => {
    const id = await book({ services: [demo.services.colour], time: '11:00' })
    await Staff.updateOne({ _id: demo.staff.shreya._id }, { $set: { isActive: false } })
    const r = await options(id)
    expect(r.body).toMatchObject({ staffId: null, date: null, days: [], slots: [] })
    expect(r.body.staff.map((s) => s.name)).toEqual(['Ravi'])
  })

  it('a day that is not open (full, closed, over) → the first open one', async () => {
    const id = await book({ time: '11:00' })
    setNow('19:30')
    const r = await options(id, `?date=${MONDAY}`)
    expect(r.body.days[0]).toMatchObject({ date: MONDAY, status: 'full', free: 0 })
    expect(r.body.date).toBe(r.body.days.find((d) => d.status === 'open').date)
    expect(r.body.slots.length).toBeGreaterThan(0)
  })

  it('400 for a bad date or stylist, 409 once it cannot be moved', async () => {
    const id = await book({ time: '10:00', status: 'completed' })
    expect((await options(id)).body.error.code).toBe('INVALID_STATUS')
    const open = await book({ time: '11:00' })
    expect((await options(open, '?date=soon')).body.error.details.fields).toEqual(['date'])
    expect((await options(open, '?staffId=nobody')).status).toBe(404)
  })
})

describe('POST /owner/bookings/:id/cancel', () => {
  it('salon cancel frees the slot for customers again', async () => {
    const cut = demo.services.haircut._id
    const shreya = demo.staff.shreya._id
    const id = await book({ time: '11:00' })
    expect(await slotTimes(cut, shreya)).not.toContain('11:00')

    const r = await owner().post(`/owner/bookings/${id}/cancel`, { reason: 'Stylist unwell' })
    expect(r.status).toBe(200)
    expect(r.body.booking).toMatchObject({ status: 'cancelled', cancelledBy: 'salon', cancelReason: 'Stylist unwell' })
    expect(r.body.refund).toBeUndefined() // nothing was paid
    expect(await blocksOf(id)).toBe(0)
    expect(await slotTimes(cut, shreya)).toContain('11:00')

    expect((await owner().post(`/owner/bookings/${id}/cancel`)).body.error.code).toBe('INVALID_STATUS') // only once
  })

  it('a paid advance is marked for a full refund', async () => {
    const id = await book({ time: '11:00', paidPaise: 10000 })
    const r = await owner().post(`/owner/bookings/${id}/cancel`)
    expect(r.body.refund).toEqual({ pending: true, amountPaise: 10000 })
  })
})

describe('GET /owner/free-now', () => {
  it('free at the next 15-minute mark, or the next free time today', async () => {
    const id = await book({ time: '10:00', status: 'in_chair' }) // Shreya 10:00–10:45
    setNow('10:20')
    const cut = demo.services.haircut._id

    const busy = await owner().get(`/owner/free-now?serviceIds=${cut}`)
    expect(busy.status).toBe(200)
    expect(busy.body.time).toBe('10:30')
    expect(busy.body.staff).toEqual([
      { staffId: String(demo.staff.shreya._id), name: 'Shreya', free: false, nextTime: '10:45' },
      { staffId: String(demo.staff.ravi._id), name: 'Ravi', free: false, nextTime: '12:00' },
    ])

    // Shreya finishes early → her remaining blocks are freed → free now.
    await owner().patch(`/owner/bookings/${id}/status`, { status: 'completed' })
    const after = await owner().get(`/owner/free-now?serviceIds=${cut}`)
    expect(after.body.staff[0]).toEqual({ staffId: String(demo.staff.shreya._id), name: 'Shreya', free: true })
  })

  it('a stylist who cannot do every service is listed with what is missing; nextTime null when nothing fits today', async () => {
    setNow('18:40') // next mark 18:45: Shreya stops at 19:00, a 45-min haircut no longer fits
    const r = await owner().get(`/owner/free-now?serviceIds=${demo.services.haircut._id}`)
    expect(r.body.staff.map((s) => [s.name, s.free, s.nextTime])).toEqual([['Shreya', false, null], ['Ravi', true, undefined]])

    const beard = await owner().get(`/owner/free-now?serviceIds=${demo.services.beard._id}`)
    expect(beard.body.staff).toEqual([
      { staffId: String(demo.staff.shreya._id), name: 'Shreya', free: false, nextTime: null, cannotDo: ['Beard trim'] },
      { staffId: String(demo.staff.ravi._id), name: 'Ravi', free: true },
    ])
    const { colour, haircut, beard: trim } = demo.services
    const all = await owner().get(`/owner/free-now?serviceIds=${colour._id},${haircut._id},${trim._id}`)
    expect(all.body.staff.map((s) => s.cannotDo)).toEqual([['Beard trim'], ['Hair colour']])

    expect((await owner().get('/owner/free-now')).status).toBe(400)
  })
})

describe('POST /owner/walk-ins', () => {
  const walkIn = (over = {}) => owner().post('/owner/walk-ins', {
    serviceIds: [String(demo.services.haircut._id)], staffId: String(demo.staff.shreya._id), start: 'now', ...over,
  })

  it('"now" = next 15-minute mark, in chair, pay at salon, phone optional', async () => {
    const r = await walkIn()
    expect(r.status).toBe(201)
    expect(r.body.booking).toMatchObject({
      time: '10:15', end: '11:00', status: 'in_chair', source: 'walk_in', customer: { name: 'Walk-in' },
      payment: { mode: 'at_salon', paidPaise: 0, dueAtSalonPaise: 50000 }, visitCount: null,
    })
    expect((await Booking.findById(r.body.booking.id).lean()).history[0]).toMatchObject({ status: 'in_chair', by: 'salon' })
  })

  it('a walk-in "now" cannot take time an online booking already has', async () => {
    expect((await onlineBooking('11:00')).status).toBe(201) // Shreya 11:00–11:45

    const tooLong = await walkIn({ serviceIds: [String(demo.services.colour._id)] }) // 10:15–11:15
    expect(tooLong.status).toBe(409)
    expect(tooLong.body.error.code).toBe('SLOT_TAKEN')

    expect((await walkIn()).status).toBe(201) // 10:15–11:00 still fits
  })

  it('an online booking cannot take time a walk-in already has', async () => {
    expect((await walkIn({ serviceIds: [String(demo.services.colour._id)] })).status).toBe(201) // 10:15–11:15

    const r = await onlineBooking('11:00')
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
  })

  it('"HH:mm" books later today; past or bad times are refused', async () => {
    const later = await walkIn({ staffId: String(demo.staff.ravi._id), serviceIds: [String(demo.services.beard._id)], start: '15:30', customer: { name: 'Aman', phone: '+91 98111 11111' } })
    expect(later.status).toBe(201)
    expect(later.body.booking).toMatchObject({ time: '15:30', status: 'booked', customer: { name: 'Aman', phone: '+919811111111' } })

    expect((await walkIn({ start: '10:00' })).status).toBe(409) // already past
    expect((await walkIn({ start: '25:00' })).body.error.details.fields).toEqual(['start'])
    expect((await walkIn({ customer: { phone: 'call me' } })).body.error.details.fields).toEqual(['customer.phone'])
  })
})

describe('another salon', () => {
  it('gets 404 for every booking endpoint and sees none of these bookings', async () => {
    const id = await book({ time: '11:00' })
    const b = otherOwner()

    expect((await b.get(`/owner/bookings/${id}`)).status).toBe(404)
    expect((await b.patch(`/owner/bookings/${id}/status`, { status: 'waiting' })).status).toBe(404)
    expect((await b.post(`/owner/bookings/${id}/move`, { start: at('15:00').toISOString() })).status).toBe(404)
    expect((await b.get(`/owner/bookings/${id}/move-options`)).status).toBe(404)
    expect((await b.post(`/owner/bookings/${id}/cancel`)).status).toBe(404)
    expect((await b.get(`/owner/free-now?serviceIds=${demo.services.haircut._id}`)).status).toBe(404)
    expect((await b.post('/owner/walk-ins', { serviceIds: [String(other.services.haircut._id)], staffId: String(demo.staff.shreya._id), start: 'now' })).status).toBe(404)
    expect((await b.post('/owner/walk-ins', { serviceIds: [String(demo.services.haircut._id)], start: 'now' })).status).toBe(404)
    expect((await b.get('/owner/bookings/not-an-id')).status).toBe(404)
    expect((await b.get('/owner/bookings')).body.total).toBe(0)
    expect((await b.get('/owner/today')).body.staff.flatMap((s) => s.bookings)).toEqual([])
    expect((await Booking.findById(id)).status).toBe('booked')
  })
})

// A hold ended, but MongoDB's TTL cleaner (runs about once a minute) has not deleted its
// blocks yet. The engine already treats them as free (docs/07 rule 7); claimBlocks must too.
describe('expired hold blocks still in the database', () => {
  const leftover = (time, expiresAt) => TimeBlock.create({
    staffId: demo.staff.shreya._id, start: at(time), bookingId: new mongoose.Types.ObjectId(), expiresAt,
  })
  const oneMinuteAgo = () => new Date(Date.now() - 60_000)
  const inFiveMinutes = () => new Date(Date.now() + 5 * 60_000)
  const walkInNow = () => owner().post('/owner/walk-ins', {
    serviceIds: [String(demo.services.haircut._id)], staffId: String(demo.staff.shreya._id), start: 'now',
  })

  it('1. an online booking over an expired leftover block succeeds and takes its place', async () => {
    await leftover('11:15', oneMinuteAgo())

    const r = await onlineBooking('11:00') // Shreya 11:00–11:45 needs 11:15
    expect(r.status).toBe(201)
    const at1115 = await TimeBlock.find({ staffId: demo.staff.shreya._id, start: at('11:15') }).lean()
    expect(at1115.map((b) => String(b.bookingId))).toEqual([r.body.booking.id])
  })

  it('2. a hold that is still running keeps its blocks: 409', async () => {
    const live = await leftover('11:15', inFiveMinutes())

    const r = await onlineBooking('11:00')
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
    expect(await TimeBlock.exists({ _id: live._id })).not.toBeNull()
  })

  // Through the API the slot engine already refuses a running hold (test 2), so claimBlocks
  // is called directly here: this is the race where a hold appears after the engine check.
  it('2b. claimBlocks itself never removes a running hold, only expired leftovers', async () => {
    const live = await leftover('11:15', inFiveMinutes())
    const stale = await leftover('11:30', oneMinuteAgo())
    const visit = { _id: new mongoose.Types.ObjectId(), staffId: demo.staff.shreya._id, start: at('11:00'), end: at('11:45') }

    await expect(claimBlocks(visit, inFiveMinutes(), new Date())).rejects.toBeInstanceOf(SlotTakenError)
    expect(await TimeBlock.exists({ _id: live._id })).not.toBeNull() // running hold untouched
    expect(await TimeBlock.exists({ _id: stale._id })).toBeNull() // expired leftover cleared
    expect(await TimeBlock.countDocuments({ bookingId: visit._id })).toBe(0) // no partial claim left
  })

  it('3. walk-ins behave the same: expired leftover → 201, running hold → 409', async () => {
    await leftover('10:30', oneMinuteAgo()) // walk-in "now" = 10:15–11:00 needs 10:30
    expect((await walkInNow()).status).toBe(201)

    await Booking.deleteMany({})
    await TimeBlock.deleteMany({})
    await leftover('10:30', inFiveMinutes())
    const r = await walkInNow()
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('SLOT_TAKEN')
  })
})
