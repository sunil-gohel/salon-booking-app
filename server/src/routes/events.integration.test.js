import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { io as connectClient } from 'socket.io-client'
import { signRefresh } from '../lib/auth.js'
import { Booking } from '../models/index.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { fakeRazorpay, signedWebhook } from '../test/fakeRazorpay.js'
import { MONDAY, TEST_ENV, at, call, listen, ownerHeaders, setNow, useTestApp } from '../test/harness.js'

// Live updates for the owner dashboard (docs/08 §4): real Socket.io server and client.
const razorpay = fakeRazorpay()
const t = useTestApp(() => ({ razorpay }))
const open = []
beforeEach(() => razorpay.reset())
afterEach(() => { for (const s of open.splice(0)) s.disconnect() })

// Resolves to { socket, events } once connected, or { error } when the server refuses.
const connect = (auth, extra = {}) => new Promise((resolve) => {
  const socket = connectClient(t.origin, { auth, transports: ['websocket'], reconnection: false, forceNew: true, ...extra })
  open.push(socket)
  const events = []
  socket.onAny((name, data) => events.push([name, data]))
  socket.on('connect', () => resolve({ socket, events }))
  socket.on('connect_error', (err) => resolve({ error: err.message }))
})
const owner = (salon, method, path, body) => call(`${t.base}/owner${path}`, { method, body, headers: ownerHeaders(salon) })
const socketToken = async (salon) => (await call(`${t.base}/auth/socket-token`, { headers: ownerHeaders(salon) })).body.token
const dashboard = async (salon = t.demo.salon) => connect({ token: await socketToken(salon) })
// Everything sent before the marker has arrived when the marker arrives: no sleeps, no guessing.
const received = async ({ socket, events }) => {
  const marker = new Promise((resolve) => { socket.once('marker', resolve) })
  t.io.emit('marker')
  await marker
  return events.splice(0).filter(([name]) => name !== 'marker')
}
const names = (list) => list.map(([name]) => name)

const bookOnline = (paymentMode, time = '15:00', demo = t.demo) => call(`${t.base}/bookings`, {
  method: 'POST',
  body: {
    salonSlug: demo.salon.slug, serviceIds: [String(demo.services.haircut._id)], staffId: String(demo.staff.shreya._id),
    start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode,
  },
})
const walkIn = (demo = t.demo) => owner(demo.salon, 'POST', '/walk-ins', { serviceIds: [String(demo.services.haircut._id)], staffId: String(demo.staff.shreya._id), start: 'now' })
const manage = (r, action, body = {}) => call(`${t.base}/manage/${r.body.manageToken}/${action}`, { method: 'POST', body })
const captured = (r, id = 'pay_1') => call(`${t.base}/payments/razorpay/webhook`, {
  method: 'POST', ...signedWebhook('payment.captured', { payment: { entity: { id, order_id: r.body.razorpay.orderId, amount: r.body.razorpay.amountPaise } } }),
})

describe('socket connection', () => {
  it('accepts the token from endpoint 18, for 60 seconds', async () => {
    const token = await socketToken(t.demo.salon)
    expect((await connect({ token })).error).toBeUndefined()
    vi.setSystemTime(new Date(at('10:05').getTime() + 61_000))
    expect((await connect({ token })).error).toBe('UNAUTHENTICATED')
  })

  it('"log out everywhere" closes the open connections of this owner, and a token from before is worth nothing', async () => {
    const mine = await dashboard()
    const theirs = await dashboard(t.other.salon)
    const token = await socketToken(t.demo.salon)
    const closed = new Promise((resolve) => { mine.socket.on('disconnect', resolve) })
    const { _id } = t.demo.salon
    const r = await call(`${t.base}/auth/logout?all=true`, { method: 'POST', headers: { cookie: `refresh=${signRefresh({ _id, tokenVersion: 0 })}` } })
    expect(r.status).toBe(204)
    expect(await closed).toBe('io server disconnect')
    expect((await connect({ token })).error).toBe('UNAUTHENTICATED')
    expect(theirs.socket.connected).toBe(true)
  })

  it('refuses no token, garbage, a token of another type and one signed with another secret', async () => {
    const payload = { sub: 'x', salonId: String(t.demo.salon._id) }
    const access = ownerHeaders(t.demo.salon).cookie.replace('access=', '') // typ: 'access', same secret
    const forged = jwt.sign({ ...payload, typ: 'socket' }, 'another-secret')
    const noSalon = jwt.sign({ sub: 'x', typ: 'socket' }, TEST_ENV.JWT_ACCESS_SECRET)
    for (const auth of [undefined, {}, { token: 'garbage' }, { token: { a: 1 } }, { token: access }, { token: forged }, { token: noSalon }]) {
      expect((await connect(auth)).error).toBe('UNAUTHENTICATED')
    }
  })

  it('CORS allows CLIENT_URL only, and nobody when it is not set', async () => {
    const allowed = async (origin) => {
      const r = await fetch(`${t.origin}/socket.io/?EIO=4&transport=polling`, { headers: { origin } })
      await r.text()
      return r.headers.get('access-control-allow-origin')
    }
    expect(await allowed('http://localhost:5180')).toBe('http://localhost:5180')
    expect(await allowed('https://evil.example')).not.toMatch(/evil|\*/)

    const { createServer } = await import('node:http')
    const { attachSocket } = await import('../socket.js')
    vi.stubEnv('CLIENT_URL', '')
    const http = await listen(createServer())
    const bare = attachSocket(http, { register: false })
    try {
      const r = await fetch(`http://127.0.0.1:${http.address().port}/socket.io/?EIO=4&transport=polling`, { headers: { origin: 'https://evil.example' } })
      await r.text()
      expect(r.headers.get('access-control-allow-origin')).toBeNull()
    } finally {
      vi.unstubAllEnvs()
      await bare.close()
    }
  })
})

describe('salon rooms', () => {
  it('each owner gets the events of their own salon only, whatever the client asks for', async () => {
    const a = await dashboard()
    const b = await connect({ token: await socketToken(t.other.salon), salonId: String(t.demo.salon._id) }, { query: { salonId: String(t.demo.salon._id) } })
    const mine = await walkIn(t.demo)
    const theirs = await walkIn(t.other)
    expect((await received(a)).map(([n, d]) => [n, d.id])).toEqual([['booking.created', mine.body.booking.id]])
    expect((await received(b)).map(([n, d]) => [n, d.id])).toEqual([['booking.created', theirs.body.booking.id]])
  })
})

describe('booking.created', () => {
  it('walk-in: the O3 card with its column and date', async () => {
    const d = await dashboard()
    const r = await walkIn()
    expect(await received(d)).toEqual([['booking.created', {
      id: r.body.booking.id, date: MONDAY, time: '10:15', end: '11:00', staffId: String(t.demo.staff.shreya._id),
      customer: 'Walk-in', serviceLabel: 'Haircut', status: 'in_chair', source: 'walk_in', paidPaise: 0, dueAtSalonPaise: 50000,
    }]])
  })

  it('pay at salon booking: created', async () => {
    const d = await dashboard()
    await bookOnline('at_salon')
    const got = await received(d)
    expect(names(got)).toEqual(['booking.created'])
    expect(got[0][1]).toMatchObject({ status: 'booked', time: '15:00', customer: 'Priya Shah' })
  })

  it('online payment: silent while held, created + updated once the webhook books it, nothing on a retry', async () => {
    const d = await dashboard()
    const r = await bookOnline('full')
    expect(await received(d)).toEqual([]) // held bookings are never shown to the owner
    await captured(r)
    const got = await received(d)
    expect(names(got)).toEqual(['booking.created', 'booking.updated'])
    expect(got[0][1]).toMatchObject({ status: 'booked', paidPaise: 50000, dueAtSalonPaise: 0 })
    await captured(r)
    expect(await received(d)).toEqual([])
  })

  it('hold switched to pay at salon: created + updated; the payment arriving after it: updated amounts', async () => {
    const d = await dashboard()
    const r = await bookOnline('full')
    await manage(r, 'pay-at-salon')
    expect(names(await received(d))).toEqual(['booking.created', 'booking.updated'])
    await captured(r)
    const got = await received(d)
    expect(names(got)).toEqual(['booking.updated'])
    expect(got[0][1]).toMatchObject({ paidPaise: 50000, dueAtSalonPaise: 0 }) // or the salon would ask for the money again
  })

  it('late payment: created + updated when re-booked on the same time, or later through rebook', async () => {
    const d = await dashboard()
    const same = await bookOnline('full', '15:00')
    const taken = await bookOnline('full', '16:00')
    setNow('10:20')
    await releaseExpiredHolds(new Date())
    expect(await received(d)).toEqual([]) // expired holds are not the owner's business either
    await captured(same, 'pay_same')
    expect(names(await received(d))).toEqual(['booking.created', 'booking.updated'])

    await bookOnline('at_salon', '16:00')
    await captured(taken, 'pay_taken') // time gone: stays expired
    expect(names(await received(d))).toEqual(['booking.created']) // only the other customer's booking
    expect((await manage(taken, 'rebook', { start: at('17:00').toISOString() })).status).toBe(200)
    const got = await received(d)
    expect(names(got)).toEqual(['booking.created', 'booking.updated'])
    expect(got[0][1].time).toBe('17:00')
  })
})

describe('booking.updated', () => {
  it('status change, move and salon cancel; a refused change sends nothing', async () => {
    const r = await bookOnline('at_salon')
    const { id } = r.body.booking
    const d = await dashboard()

    await owner(t.demo.salon, 'PATCH', `/bookings/${id}/status`, { status: 'waiting' })
    expect(await received(d)).toEqual([['booking.updated', {
      id, status: 'waiting', staffId: String(t.demo.staff.shreya._id), date: MONDAY, time: '15:00', end: '15:45', paidPaise: 0, dueAtSalonPaise: 50000,
    }]])

    expect((await owner(t.demo.salon, 'PATCH', `/bookings/${id}/status`, { status: 'completed' })).status).toBe(409)
    expect(await received(d)).toEqual([])

    await owner(t.demo.salon, 'POST', `/bookings/${id}/move`, { start: at('16:00', '2026-12-23').toISOString(), staffId: String(t.demo.staff.ravi._id) })
    const [[name, moved]] = await received(d)
    expect([name, moved.date, moved.time, moved.staffId]).toEqual(['booking.updated', '2026-12-23', '16:00', String(t.demo.staff.ravi._id)])

    await owner(t.demo.salon, 'POST', `/bookings/${id}/cancel`, {})
    expect((await received(d)).map(([n, x]) => [n, x.status])).toEqual([['booking.updated', 'cancelled']])
  })

  it('customer cancel', async () => {
    const r = await bookOnline('at_salon')
    const d = await dashboard()
    await manage(r, 'cancel')
    expect((await received(d)).map(([n, x]) => [n, x.status])).toEqual([['booking.updated', 'cancelled']])
  })
})

it('a broken socket server never breaks a booking', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(t.io, 'to').mockImplementation(() => { throw new Error('socket down') })
  expect((await bookOnline('at_salon')).status).toBe(201)
  expect(await Booking.countDocuments({ status: 'booked' })).toBe(1)
})
