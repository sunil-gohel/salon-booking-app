import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Booking, Owner, Payment, Salon, Service, Staff, TimeBlock } from '../models/index.js'
import { createApp } from '../app.js'
import { signAccess, signRefresh } from '../lib/auth.js'
import { utcToZoned } from '../lib/time.js'
import { OWNER_ID, SALON_ID, SCENE, demoVisits } from '../seed/glowUnisex.js'
import { emailsSettled, outbox } from '../services/email.js'
import { sendDailySummaries, sendReminders } from '../services/emailJobs.js'
import { sendBookingEmail } from '../services/bookingEmails.js'
import { IST, MONDAY, NO_LIMITS, at, call, listen, ownerHeaders, setNow, useTestApp } from '../test/harness.js'

// The shared demo salon: POST /api/auth/demo, POST /jobs/reset-demo, and what its owner may not do.
const t = useTestApp(() => ({ demoLimit: { max: 1000, windowMs: 60_000 } }))
beforeEach(() => { vi.stubEnv('DEMO_MODE', 'true') })
afterEach(() => { vi.unstubAllEnvs() })

const SECRET = { 'x-jobs-secret': 'jobs-secret-for-tests' }
const reset = (headers = SECRET) => call(`${t.origin}/jobs/reset-demo`, { method: 'POST', headers })
async function demoLogin(base = t.base) {
  const res = await fetch(`${base}/auth/demo`, { method: 'POST' })
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return { status: res.status, body: await res.json(), headers: { cookie } }
}
const patchSalon = (headers, body) => call(`${t.base}/owner/salon`, { method: 'PATCH', headers, body })
/** Everything in the database that is not the demo salon. */
async function others() {
  const not = { salonId: { $ne: SALON_ID } }
  return JSON.stringify(await Promise.all([
    Salon.find({ _id: { $ne: SALON_ID } }).lean(), Owner.find(not).lean(), Staff.find(not).lean(), Service.find(not).lean(),
    Booking.find(not).lean(), Payment.find(not).lean(), TimeBlock.find({ staffId: { $in: [t.demo.staff.shreya._id, t.demo.staff.ravi._id] } }).lean(),
  ]))
}
const demoState = async () => JSON.stringify([
  await Salon.findById(SALON_ID, { createdAt: 0, updatedAt: 0 }).lean(), await Owner.findById(OWNER_ID, { createdAt: 0, updatedAt: 0 }).lean(),
  await Service.find({ salonId: SALON_ID }, { createdAt: 0, updatedAt: 0 }).sort('_id').lean(), await Staff.find({ salonId: SALON_ID }, { createdAt: 0, updatedAt: 0 }).sort('_id').lean(),
  await Booking.find({ salonId: SALON_ID }, { createdAt: 0, updatedAt: 0 }).sort('_id').lean(), await Payment.countDocuments({ salonId: SALON_ID }), await TimeBlock.countDocuments(),
])
const bookOnline = (over = {}) => call(`${t.base}/salons/glow-unisex`).then(({ body }) => {
  const service = body.categories[0].services.find((s) => s.name === 'Haircut')
  return call(`${t.base}/bookings`, { method: 'POST', body: { salonSlug: 'glow-unisex', serviceIds: [service.id], staffId: 'any', start: at('11:00', '2026-12-22'), customer: { name: 'Asha', phone: '9876543210', email: 'asha@example.com' }, paymentMode: 'at_salon', ...over } })
})

describe('without DEMO_MODE=true', () => {
  it.each(['', 'false', '1'])('DEMO_MODE=%j: both endpoints answer 404 and nothing is written', async (value) => {
    vi.stubEnv('DEMO_MODE', value)
    for (const r of [await demoLogin(), await reset(), await reset({})]) expect([r.status, r.body.error.code]).toEqual([404, 'NOT_FOUND'])
    expect(await Salon.exists({ _id: SALON_ID })).toBeNull()
  })
})

describe('POST /api/auth/demo', () => {
  it('logs in with one request and makes the salon if it is not there yet', async () => {
    const r = await demoLogin()
    expect(r.status).toBe(200)
    expect(r.body.salon).toMatchObject({ id: String(SALON_ID), name: 'Glow Unisex Salon', slug: 'glow-unisex', isLive: true, isDemo: true, area: 'Satellite', city: 'Ahmedabad' })
    const me = await call(`${t.base}/auth/me`, { headers: r.headers })
    expect(me.body.owner.id).toBe(String(OWNER_ID))
    expect((await call(`${t.base}/owner/salon`, { headers: r.headers })).body.setupGaps).toEqual([])
  })

  it('10 per 10 minutes and visitor, then 429', async () => {
    const server = await listen(createApp({ limits: NO_LIMITS }))
    const base = `http://127.0.0.1:${server.address().port}/api`
    const got = []
    for (let i = 0; i < 11; i++) got.push((await demoLogin(base)).status)
    server.close()
    expect(got).toEqual([...Array(10).fill(200), 429])
  })

  it('ten people at once: one salon, all logged in', async () => {
    const all = await Promise.all(Array.from({ length: 10 }, () => demoLogin()))
    expect(all.map((r) => r.status)).toEqual(Array(10).fill(200))
    expect(await Service.countDocuments({ salonId: SALON_ID })).toBe(7)
  })

  it('no password opens the account', async () => {
    await reset()
    const owner = await Owner.findById(OWNER_ID).lean()
    for (const password of ['!', owner.passwordHash, 'password', 'demo']) {
      const r = await call(`${t.base}/auth/login`, { method: 'POST', body: { email: owner.email, password } })
      expect([401, 423]).toContain(r.status)
    }
    expect((await demoLogin()).status).toBe(200) // and wrong passwords lock nobody out
  })

  it('keeps what visitors did today, but starts again when nobody can book any more', async () => {
    const { headers } = await demoLogin()
    expect((await bookOnline()).status).toBe(201)
    await demoLogin()
    expect(await Booking.exists({ salonId: SALON_ID, 'customer.name': 'Asha' })).toBeTruthy()

    await Staff.updateMany({ salonId: SALON_ID }, { $set: { isActive: false } })
    expect((await call(`${t.base}/owner/salon`, { headers })).body.setupGaps).toEqual(['staff'])
    const again = await demoLogin()
    expect((await call(`${t.base}/owner/salon`, { headers: again.headers })).body.setupGaps).toEqual([])
    expect(await Booking.exists({ salonId: SALON_ID, 'customer.name': 'Asha' })).toBeNull()
  })

  it('the nightly job did not run: the bookings are of today all the same', async () => {
    await demoLogin()
    setNow('09:00', '2026-12-24')
    const { headers } = await demoLogin()
    const { body } = await call(`${t.base}/owner/today`, { headers })
    expect(body.date).toBe('2026-12-24')
    expect(body.stats.booked).toBeGreaterThan(10)
  })
})

describe('a full dashboard at any time', () => {
  it('O3 looks like the design in the morning: waiting, in the chair, done, to come', async () => {
    setNow('10:40')
    const { headers } = await demoLogin()
    const { body } = await call(`${t.base}/owner/today`, { headers })
    const cards = Object.fromEntries(body.staff.flatMap((s) => s.bookings).map((b) => [b.customer, b]))
    expect(body.staff.map((s) => s.name)).toEqual(['Shreya', 'Ravi', 'Neha'])
    expect(cards['Priya Shah']).toMatchObject({ time: '10:30', end: '12:15', status: 'waiting', waitingSince: '10:28', paidPaise: 20000, dueAtSalonPaise: 141900 })
    expect(cards['Anjali M.']).toMatchObject({ status: 'in_chair', dueAtSalonPaise: 0 })
    expect(cards['Rahul D.']).toMatchObject({ status: 'completed', dueAtSalonPaise: 20000 })
    expect(cards['Walk-in']).toMatchObject({ status: 'in_chair', source: 'walk_in' })
    expect(cards['Tara J.'].status).toBe('no_show')
    expect(cards['Meera K.'].status).toBe('booked')
  })

  it('O6 has every status, and a refund', async () => {
    const { headers } = await demoLogin()
    const { body } = await call(`${t.base}/owner/bookings?from=2026-12-18&limit=50`, { headers })
    expect([...new Set(body.bookings.map((b) => b.status))].sort()).toEqual(['booked', 'cancelled', 'completed', 'in_chair', 'no_show', 'waiting'])
    expect(body.bookings.find((b) => b.status === 'cancelled').refund).toEqual({ status: 'processed', amountPaise: 15000 })
    const upcoming = await call(`${t.base}/owner/bookings`, { headers })
    expect(upcoming.body.total).toBeGreaterThan(20)
  })

  it('at every quarter of an hour, also at night, somebody is in a chair and somebody is still to come', () => {
    for (let minute = 0; minute < 24 * 60; minute += 15) {
      const statuses = demoVisits(MONDAY, minute).filter((v) => v.today).map((v) => v.booking.status)
      for (const s of ['in_chair', 'booked', 'completed', 'no_show']) expect([minute, statuses.includes(s) && s]).toEqual([minute, s])
    }
    for (const minute of SCENE) expect(demoVisits(MONDAY, minute).filter((v) => v.today).map((v) => v.booking.status)).toContain('waiting')
  })

  it('later in the day the visits have moved on, but not those a visitor has touched', async () => {
    setNow('10:40')
    const { headers } = await demoLogin()
    const find = (name) => Booking.findOne({ salonId: SALON_ID, 'customer.name': name, start: { $gte: at('00:00'), $lt: at('00:00', '2026-12-22') } }).lean()
    const vikram = await find('Vikram S.')
    await call(`${t.base}/owner/bookings/${vikram._id}/cancel`, { method: 'POST', headers, body: {} })
    setNow('15:10')
    await demoLogin()
    expect((await find('Priya Shah')).status).toBe('completed')
    expect((await find('Sana R.')).status).toBe('in_chair')
    expect((await find('Vikram S.')).status).toBe('cancelled')
  })

  it('no stylist has two visits at once, and all are inside the working hours, on any day of the week', async () => {
    for (const day of ['2026-12-20', '2026-12-21', '2026-12-26']) {
      setNow('00:15', day)
      await reset()
      const staff = await Staff.find({ salonId: SALON_ID }).lean()
      const { closedDates } = await Salon.findById(SALON_ID).lean()
      const busy = await Booking.find({ salonId: SALON_ID, status: { $nin: ['cancelled', 'no_show'] } }).sort('start').lean()
      for (const s of staff) {
        const mine = busy.filter((b) => String(b.staffId) === String(s._id))
        mine.forEach((b, i) => {
          const from = utcToZoned(b.start, IST), to = utcToZoned(b.end, IST)
          const min = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
          const [hours] = s.weeklyHours, [pause] = s.breaks
          const label = `${s.name} ${b.customer.name} ${from.date}`
          if (i) expect([label, b.start >= mine[i - 1].end]).toEqual([label, true])
          expect([label, from.minutes >= min(hours.start) && to.minutes <= min(hours.end)]).toEqual([label, true])
          expect([label, to.minutes <= min(pause.start) || from.minutes >= min(pause.end)]).toEqual([label, true])
          expect([label, closedDates.includes(from.date) || s.leaves.some((l) => l.date === from.date)]).toEqual([label, false])
          expect(b.items.every((x) => s.serviceIds.map(String).includes(String(x.serviceId)))).toBe(true)
        })
      }
    }
  })
})

describe('POST /jobs/reset-demo', () => {
  it('needs the jobs secret', async () => {
    expect((await reset({})).status).toBe(403)
    expect((await reset({ 'x-jobs-secret': 'wrong' })).status).toBe(403)
    expect(await Salon.exists({ _id: SALON_ID })).toBeNull()
  })

  it('removes what visitors did, keeps the ids and the logins, and touches no other salon', async () => {
    // Another salon with a booking and its blocks
    const other = await call(`${t.base}/bookings`, { method: 'POST', body: { salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: 'any', start: at('15:00'), customer: { name: 'Real', phone: '9876500000' }, paymentMode: 'full' } })
    expect(other.status).toBe(201)
    const before = await others()

    const { headers, body } = await demoLogin()
    await bookOnline()
    const { body: { services } } = await call(`${t.base}/owner/services`, { headers })
    await call(`${t.base}/owner/services/${services[0].id}`, { method: 'PATCH', headers, body: { name: 'Changed by a visitor' } })
    await call(`${t.base}/owner/staff`, { method: 'POST', headers, body: { name: 'New stylist', serviceIds: [], weeklyHours: [] } })
    await patchSalon(headers, { settings: { payAtSalonAllowed: false } })

    setNow('00:15', '2026-12-22')
    expect(await reset()).toEqual({ status: 200, body: { reset: true } })
    expect(await others()).toBe(before)

    expect(await Booking.exists({ 'customer.name': 'Asha' })).toBeNull()
    expect(await Service.exists({ name: 'Changed by a visitor' })).toBeNull()
    expect(await Staff.countDocuments({ salonId: SALON_ID })).toBe(3)
    const salon = await Salon.findOne({ slug: 'glow-unisex' }).lean()
    expect([String(salon._id), salon.isLive, salon.settings.payAtSalonAllowed]).toEqual([body.salon.id, true, true])
    // Whoever was logged in still is (a fresh token of the same version: access tokens live 15 minutes)
    const owner = await Owner.findOne({ salonId: SALON_ID }).lean()
    expect(String(owner._id)).toBe(body.owner.id)
    expect((await call(`${t.base}/owner/today`, { headers: { cookie: `access=${signAccess(owner)}` } })).body.date).toBe('2026-12-22')
  })

  it('twice, also at the same time: the same as once', async () => {
    setNow('00:15')
    await reset()
    const once = await demoState()
    await reset()
    expect(await demoState()).toBe(once)
    expect((await Promise.all([reset(), reset(), reset()])).map((r) => r.status)).toEqual([200, 200, 200])
    expect(await demoState()).toBe(once)
  })

  it('stopped half-way: not live, and the next login puts it right', async () => {
    await reset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Booking, 'insertMany').mockRejectedValueOnce(new Error('connection lost'))
    expect((await reset()).status).toBe(500)
    expect((await call(`${t.base}/salons/glow-unisex`)).status).toBe(404)
    expect((await demoLogin()).status).toBe(200)
    expect((await call(`${t.base}/salons/glow-unisex`)).status).toBe(200)
    expect(await Booking.countDocuments({ salonId: SALON_ID })).toBeGreaterThan(20)
  })

  it('its times are really taken: no double booking next to the demo visits', async () => {
    await reset()
    const { body } = await call(`${t.base}/salons/glow-unisex`)
    const shreya = body.staff.find((s) => s.name === 'Shreya').id
    const service = body.categories[0].services.find((s) => s.name === 'Hair spa').id
    const r = await call(`${t.base}/bookings`, { method: 'POST', body: { salonSlug: 'glow-unisex', serviceIds: [service], staffId: shreya, start: at('12:00', '2026-12-22'), customer: { name: 'Asha', phone: '9876543210' }, paymentMode: 'at_salon' } })
    expect(r.body.error.code).toBe('SLOT_TAKEN') // Ritu A.
  })
})

describe('what the demo owner may not do', () => {
  const LOCKED = { status: 403, body: { error: { code: 'DEMO_LOCKED', message: 'Everybody shares the demo salon, so this cannot be changed here.' } } }

  it('salon details, hours, closed dates and photos: 403, also next to an allowed change', async () => {
    const { headers } = await demoLogin()
    const before = await demoState()
    for (const body of [{ name: 'Mine' }, { phone: '9876543210' }, { address: { city: 'Surat' } }, { openingHours: [] }, { closedDates: ['2026-12-25'] }, { photos: ['https://example.com/a.webp'] }, { settings: { payAtSalonAllowed: false }, name: 'Mine' }]) {
      expect(await patchSalon(headers, body)).toEqual(LOCKED)
    }
    expect(await demoState()).toBe(before)
    expect((await patchSalon(headers, { settings: { payAtSalonAllowed: false } })).status).toBe(200) // the rules can be tried out
    expect((await patchSalon(ownerHeaders(t.demo.salon), { name: 'My salon' })).status).toBe(200) // a real owner may
  })

  it('"Log out everywhere": 403 and nobody is logged out; the plain log out works', async () => {
    const { headers } = await demoLogin()
    const { headers: colleague } = await demoLogin()
    expect(await call(`${t.base}/auth/logout?all=true`, { method: 'POST', headers })).toEqual(LOCKED)
    expect((await call(`${t.base}/auth/me`, { headers: colleague })).status).toBe(200)
    expect((await call(`${t.base}/auth/logout`, { method: 'POST', headers })).status).toBe(204)
    expect((await call(`${t.base}/auth/me`, { headers: colleague })).status).toBe(200)
    // A real owner may
    const real = { cookie: `refresh=${signRefresh({ _id: t.demo.salon._id, tokenVersion: 0 })}` }
    expect((await call(`${t.base}/auth/logout?all=true`, { method: 'POST', headers: real })).status).toBe(204)
  })

  it('password reset: the public answer is the same, but there is no email and no link', async () => {
    await reset()
    const { email } = await Owner.findById(OWNER_ID).lean()
    const r = await call(`${t.base}/auth/forgot-password`, { method: 'POST', body: { email } })
    expect(r).toEqual({ status: 200, body: { message: 'If this email has an account, we sent a link' } })
    await emailsSettled()
    expect(outbox).toEqual([])
    expect((await Owner.findById(OWNER_ID).lean()).resetTokenHash).toBeUndefined()
  })
})

describe('no email leaves the demo salon', () => {
  it('a customer writes an address: it is not even stored', async () => {
    await reset()
    expect((await bookOnline()).status).toBe(201)
    await emailsSettled()
    expect(outbox).toEqual([])
    expect((await Booking.findOne({ 'customer.name': 'Asha' }).lean()).customer.email).toBeUndefined()
  })

  it('booking emails of every kind, reminders and the daily summary', async () => {
    await reset()
    // As if an address had got in some other way
    await Booking.updateMany({ salonId: SALON_ID }, { $set: { 'customer.email': 'someone@example.com' } })
    const booking = await Booking.findOne({ salonId: SALON_ID, status: 'booked' }).lean()
    for (const kind of ['confirmed', 'reminder', 'moved', 'cancelled', 'latePayment']) expect(await sendBookingEmail(kind, booking)).toBe(false)
    expect(await sendReminders(new Date())).toBe(0)
    await Salon.updateMany({ _id: { $ne: SALON_ID } }, { $set: { isLive: false } })
    expect(await sendDailySummaries(new Date())).toBe(0)
    expect(outbox).toEqual([])
  })
})

it('the public page says that it is the demo; other salons do not have the field', async () => {
  await reset()
  expect((await call(`${t.base}/salons/glow-unisex`)).body.salon.isDemo).toBe(true)
  expect((await call(`${t.base}/salons/glow-studio`)).body.salon).not.toHaveProperty('isDemo')
})
