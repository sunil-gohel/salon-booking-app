import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { NO_LIMITS } from '../test/harness.js'
import { Salon, Service, Staff } from '../models/index.js'

// Owner salon setup, endpoints 19–25 (docs/08 §2.5), through the real app + in-memory MongoDB.
let mongod, server, base

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = 'access-secret'
  process.env.JWT_REFRESH_SECRET = 'refresh-secret'
  process.env.CLIENT_URL = 'http://localhost:5173/' // trailing slash on purpose
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  server = createApp({ limits: NO_LIMITS, authLimit: { max: 1000, windowMs: 60_000 } }).listen(0)
  base = `http://127.0.0.1:${server.address().port}/api`
}, 120_000)

afterAll(async () => {
  server?.close()
  await mongoose.disconnect()
  await mongod?.stop()
})

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase()
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()))
})

async function request(method, path, body, cookie) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, res }
}

// Signs up a new owner and returns helpers that send their access cookie.
async function newOwner(salonName = 'Glow Studio', email = 'meera@example.com') {
  const r = await request('POST', '/auth/signup', { name: 'Owner', email, password: 'salon-pass-123', salonName })
  expect(r.status).toBe(201)
  const access = r.res.headers.getSetCookie().find((c) => c.startsWith('access='))
  const cookie = access.split(';')[0]
  const as = (method) => (path, body) => request(method, path, body, cookie)
  return { salon: r.body.salon, get: as('GET'), post: as('POST'), patch: as('PATCH'), del: as('DELETE') }
}

const fields = (r) => r.body.error.details?.fields ?? []
const monToSat = [1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '20:00' }))
const haircut = { name: 'Haircut', category: 'Hair', durationMin: 45, pricePaise: 50000 }
const weekdays = (start = '10:00', end = '19:00') => [1, 2, 3, 4, 5].map((day) => ({ day, start, end }))

describe('auth guard', () => {
  it('401 without a cookie on every owner route', async () => {
    for (const [method, path] of [['GET', '/owner/salon'], ['PATCH', '/owner/salon'], ['POST', '/owner/salon/go-live'],
      ['GET', '/owner/services'], ['POST', '/owner/services'], ['GET', '/owner/staff'], ['POST', '/owner/staff']]) {
      const r = await request(method, path, method === 'GET' ? undefined : {}) // fetch refuses a GET body
      expect(r.status, `${method} ${path}`).toBe(401)
      expect(r.body.error.code).toBe('UNAUTHENTICATED')
    }
  })
})

describe('GET /owner/salon', () => {
  it('returns the full salon with a booking link (no double slash)', async () => {
    const a = await newOwner()
    const r = await a.get('/owner/salon')
    expect(r.status).toBe(200)
    expect(r.body.salon).toMatchObject({ name: 'Glow Studio', slug: 'glow-studio', isLive: false, timezone: 'Asia/Kolkata' })
    expect(r.body.salon.settings).toMatchObject({ cancellationHours: 2, bookingWindowDays: 14, payAtSalonAllowed: true })
    expect(r.body.bookingLink).toBe('http://localhost:5173/s/glow-studio')
  })

  it('setupGaps uses the same checks as go-live, also for a live salon ([] when all is set)', async () => {
    const a = await newOwner()
    expect((await a.get('/owner/salon')).body.setupGaps).toEqual(['openingHours', 'services', 'staff'])

    await a.patch('/owner/salon', { openingHours: monToSat })
    const cut = await a.post('/owner/services', haircut)
    await a.post('/owner/staff', { name: 'Shreya', serviceIds: [cut.body.service.id], weeklyHours: weekdays() })
    expect((await a.post('/owner/salon/go-live')).status).toBe(200)
    expect((await a.get('/owner/salon')).body.setupGaps).toEqual([])

    // Live salon, then the only service is hidden: the gap shows up again (O9 can warn).
    await a.patch(`/owner/services/${cut.body.service.id}`, { isActive: false })
    const after = await a.get('/owner/salon')
    expect(after.body.salon.isLive).toBe(true)
    expect(after.body.setupGaps).toEqual(['services', 'staff'])
  })
})

describe('PATCH /owner/salon', () => {
  it('merges settings key by key, so O9 can send only the changed toggle', async () => {
    const a = await newOwner()
    await a.patch('/owner/salon', { settings: { advance: { enabled: true, amountPaise: 20000 }, cancellationHours: 4 } })
    const r = await a.patch('/owner/salon', { settings: { payAtSalonAllowed: false } })

    expect(r.status).toBe(200)
    expect(r.body.salon.settings).toMatchObject({
      payAtSalonAllowed: false, // changed now
      cancellationHours: 4, // kept from the first PATCH
      bookingWindowDays: 14, // default kept
      advance: { enabled: true, amountPaise: 20000 },
    })
  })

  it('ignores slug and isLive: shared links and QR posters keep working', async () => {
    const a = await newOwner()
    const r = await a.patch('/owner/salon', { name: 'Glow Studio Navrangpura', slug: 'hacked', isLive: true })

    expect(r.status).toBe(200)
    expect(r.body.salon).toMatchObject({ name: 'Glow Studio Navrangpura', slug: 'glow-studio', isLive: false })
    expect(await Salon.exists({ slug: 'hacked' })).toBeNull()
  })

  it('400 when closing time is before opening time', async () => {
    const a = await newOwner()
    const r = await a.patch('/owner/salon', { openingHours: [{ day: 1, open: '10:00', close: '20:00' }, { day: 2, open: '20:00', close: '10:00' }] })

    expect(r.status).toBe(400)
    expect(r.body.error.code).toBe('VALIDATION_ERROR')
    expect(fields(r)).toEqual(['openingHours.1'])
  })

  it('400 when the same day comes twice', async () => {
    const a = await newOwner()
    const r = await a.patch('/owner/salon', { openingHours: [{ day: 1, open: '10:00', close: '20:00' }, { day: 1, open: '11:00', close: '19:00' }] })

    expect(r.status).toBe(400)
    expect(fields(r)).toEqual(['openingHours.1'])
  })

  it('a closed day may come without times; default 10:00–20:00 is stored so re-opening is one tap', async () => {
    const a = await newOwner()
    const r = await a.patch('/owner/salon', { openingHours: [{ day: 2, closed: true }, { day: 1, open: '09:30', close: '21:00' }] })

    expect(r.status).toBe(200)
    expect(r.body.salon.openingHours).toEqual([ // sorted by day
      { day: 1, open: '09:30', close: '21:00', closed: false },
      { day: 2, open: '10:00', close: '20:00', closed: true },
    ])
  })

  it('closedDates: duplicates removed and sorted; bad dates point at their index', async () => {
    const a = await newOwner()
    const ok = await a.patch('/owner/salon', { closedDates: ['2026-12-31', '2026-12-25', '2026-12-31'] })
    expect(ok.body.salon.closedDates).toEqual(['2026-12-25', '2026-12-31'])

    const bad = await a.patch('/owner/salon', { closedDates: ['2026-13-40', '2026-12-25', 'tomorrow'] })
    expect(bad.status).toBe(400)
    expect(fields(bad)).toEqual(['closedDates.0', 'closedDates.2'])
  })

  it('advance switched on needs an amount above zero', async () => {
    const a = await newOwner()
    const r = await a.patch('/owner/salon', { settings: { advance: { enabled: true } } })

    expect(r.status).toBe(400)
    expect(fields(r)).toEqual(['settings.advance.amountPaise'])
  })
})

describe('services', () => {
  it('new service goes to the end; list includes hidden ones; no hard delete', async () => {
    const a = await newOwner()
    const cut = await a.post('/owner/services', haircut)
    const trim = await a.post('/owner/services', { name: 'Beard trim', category: 'Grooming', durationMin: 15, pricePaise: 15000 })
    expect(cut.status).toBe(201)
    expect([cut.body.service.sortOrder, trim.body.service.sortOrder]).toEqual([1, 2])

    const hide = await a.patch(`/owner/services/${cut.body.service.id}`, { isActive: false })
    expect(hide.status).toBe(200)
    expect(hide.body.service.isActive).toBe(false)

    const list = await a.get('/owner/services')
    expect(list.body.services.map((s) => [s.name, s.isActive])).toEqual([['Haircut', false], ['Beard trim', true]])

    const del = await a.del(`/owner/services/${cut.body.service.id}`)
    expect(del.status).toBe(404)
    expect(await Service.countDocuments()).toBe(2)
  })

  it('a salonId in the body is ignored: the service always lands in the logged-in salon', async () => {
    const a = await newOwner()
    const b = await newOwner('Other Salon', 'ravi@example.com')
    const r = await a.post('/owner/services', { ...haircut, salonId: b.salon.id })

    expect(r.status).toBe(201)
    expect(String((await Service.findById(r.body.service.id)).salonId)).toBe(a.salon.id)
    expect((await b.get('/owner/services')).body.services).toEqual([])
  })

  it('400 for a duration outside 5–480 or price that is not whole paise', async () => {
    const a = await newOwner()
    const r = await a.post('/owner/services', { name: 'Odd', durationMin: 3, pricePaise: 199.5 })

    expect(r.status).toBe(400)
    expect(fields(r)).toEqual(['durationMin', 'pricePaise'])
  })

  it("another owner's PATCH gets 404 and the service does not change", async () => {
    const a = await newOwner()
    const b = await newOwner('Other Salon', 'ravi@example.com')
    const cut = await a.post('/owner/services', haircut)

    const r = await b.patch(`/owner/services/${cut.body.service.id}`, { pricePaise: 1 })
    expect(r.status).toBe(404)
    expect((await Service.findById(cut.body.service.id)).pricePaise).toBe(50000)

    expect((await b.patch('/owner/services/not-an-id', { pricePaise: 1 })).status).toBe(404)
  })
})

describe('staff', () => {
  it('400 when a skill is a service of another salon', async () => {
    const a = await newOwner()
    const b = await newOwner('Other Salon', 'ravi@example.com')
    const own = await a.post('/owner/services', haircut)
    const foreign = await b.post('/owner/services', haircut)

    const r = await a.post('/owner/staff', { name: 'Shreya', serviceIds: [own.body.service.id, foreign.body.service.id] })
    expect(r.status).toBe(400)
    expect(fields(r)).toEqual(['serviceIds.1'])
  })

  it('weeklyHours: one entry per day and start before end; breaks may repeat a day', async () => {
    const a = await newOwner()
    const twice = await a.post('/owner/staff', { name: 'Shreya', weeklyHours: [{ day: 1, start: '10:00', end: '19:00' }, { day: 1, start: '12:00', end: '18:00' }] })
    expect(twice.status).toBe(400)
    expect(fields(twice)).toEqual(['weeklyHours.1'])

    const backwards = await a.post('/owner/staff', { name: 'Shreya', weeklyHours: [{ day: 1, start: '19:00', end: '10:00' }] })
    expect(fields(backwards)).toEqual(['weeklyHours.0'])

    const ok = await a.post('/owner/staff', {
      name: 'Shreya',
      weeklyHours: weekdays(),
      breaks: [{ day: 1, start: '13:00', end: '13:30' }, { day: 1, start: '16:00', end: '16:15' }],
      leaves: [{ date: '2026-12-24', reason: 'Family function' }],
    })
    expect(ok.status).toBe(201)
    expect(ok.body.staff.breaks).toHaveLength(2)
  })

  it('400 for a leave date that is not YYYY-MM-DD', async () => {
    const a = await newOwner()
    const r = await a.post('/owner/staff', { name: 'Shreya', leaves: [{ date: '24/12/2026' }] })

    expect(r.status).toBe(400)
    expect(fields(r)).toEqual(['leaves.0'])
  })

  it("another owner's PATCH gets 404 and the stylist does not change", async () => {
    const a = await newOwner()
    const b = await newOwner('Other Salon', 'ravi@example.com')
    const shreya = await a.post('/owner/staff', { name: 'Shreya' })

    const r = await b.patch(`/owner/staff/${shreya.body.staff.id}`, { name: 'Hacked' })
    expect(r.status).toBe(404)
    expect((await Staff.findById(shreya.body.staff.id)).name).toBe('Shreya')

    const list = await b.get('/owner/staff')
    expect(list.body.staff).toEqual([])
  })
})

describe('POST /owner/salon/go-live', () => {
  it('lists what is missing, then goes live once all is set', async () => {
    const a = await newOwner()

    const empty = await a.post('/owner/salon/go-live')
    expect(empty.status).toBe(409)
    expect(empty.body.error.code).toBe('SETUP_INCOMPLETE')
    expect(empty.body.error.details.missing).toEqual(['openingHours', 'services', 'staff'])

    await a.patch('/owner/salon', { openingHours: monToSat })
    const cut = await a.post('/owner/services', haircut)
    const shreya = await a.post('/owner/staff', { name: 'Shreya', serviceIds: [cut.body.service.id] }) // no hours yet

    const noHours = await a.post('/owner/salon/go-live')
    expect(noHours.status).toBe(409)
    expect(noHours.body.error.details.missing).toEqual(['staff'])
    expect((await request('GET', '/salons/glow-studio')).status).toBe(404) // still hidden

    await a.patch(`/owner/staff/${shreya.body.staff.id}`, { weeklyHours: weekdays() })
    const live = await a.post('/owner/salon/go-live')
    expect(live.status).toBe(200)
    expect(live.body.salon.isLive).toBe(true)

    expect((await request('GET', '/salons/glow-studio')).status).toBe(200)
  })

  it('a stylist whose working days never meet an open day is not ready', async () => {
    const a = await newOwner()
    await a.patch('/owner/salon', { openingHours: [{ day: 0, open: '10:00', close: '20:00' }] }) // Sunday only
    const cut = await a.post('/owner/services', haircut)
    await a.post('/owner/staff', { name: 'Shreya', serviceIds: [cut.body.service.id], weeklyHours: [{ day: 1, start: '10:00', end: '19:00' }] }) // Monday only

    const r = await a.post('/owner/salon/go-live')
    expect(r.status).toBe(409)
    expect(r.body.error.details.missing).toEqual(['staff'])
  })

  it('same day but no overlapping hours is not ready either', async () => {
    const a = await newOwner()
    await a.patch('/owner/salon', { openingHours: [{ day: 1, open: '10:00', close: '14:00' }] })
    const cut = await a.post('/owner/services', haircut)
    await a.post('/owner/staff', { name: 'Shreya', serviceIds: [cut.body.service.id], weeklyHours: [{ day: 1, start: '14:00', end: '20:00' }] })

    expect((await a.post('/owner/salon/go-live')).body.error.details.missing).toEqual(['staff'])
  })

  it('a hidden service does not count', async () => {
    const a = await newOwner()
    await a.patch('/owner/salon', { openingHours: monToSat })
    const cut = await a.post('/owner/services', { ...haircut, isActive: false })
    await a.post('/owner/staff', { name: 'Shreya', serviceIds: [cut.body.service.id], weeklyHours: weekdays() })

    const r = await a.post('/owner/salon/go-live')
    expect(r.status).toBe(409)
    // No active service, and Shreya's only skill is hidden, so she cannot take bookings either.
    expect(r.body.error.details.missing).toEqual(['services', 'staff'])
  })
})
