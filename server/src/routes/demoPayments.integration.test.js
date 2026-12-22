// Demo payments (docs/08 §3.5b): no Razorpay account, but the same way through our code.
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.js'
import { Booking, Payment, TimeBlock } from '../models/index.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { outbox } from '../services/email.js'
import { at, call, setNow, useTestApp } from '../test/harness.js'

const t = useTestApp() // nothing injected: PAYMENT_PROVIDER is not set, so demo
const post = (path, body) => call(t.base + path, { method: 'POST', body })
const complete = (orderId, outcome = 'success', more = {}) => post('/payments/demo/complete', { orderId, outcome, ...more })
const book = async (paymentMode = 'advance', time = '11:00') => (await post('/bookings', {
  salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: String(t.demo.staff.shreya._id),
  start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210', email: 'priya@example.com' }, paymentMode,
})).body
const view = async (b) => (await call(`${t.base}/manage/${b.manageToken}`)).body
const cancel = (b) => post(`/manage/${b.manageToken}/cancel`, {})

/** Starts another app with these settings; `send` posts to it. */
async function withEnv(env, run) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  const server = createApp().listen(0)
  try {
    await new Promise((r) => server.once('listening', r))
    await run((path, body) => call(`http://localhost:${server.address().port}/api${path}`, body ? { method: 'POST', body } : {}))
  } finally {
    vi.unstubAllEnvs()
    server.close()
  }
}

describe('demo payment', () => {
  it('the client is told: in the salon answer and with the order', async () => {
    expect((await call(`${t.base}/salons/glow-studio`)).body.salon.paymentProvider).toBe('demo')
    const { razorpay } = await book()
    expect(razorpay).toEqual({ orderId: expect.stringMatching(/^order_demo_[0-9a-f]{24}$/), keyId: 'demo', amountPaise: 10000, demo: true })
  })

  it('success: booked, paid, one email; a second tap changes nothing', async () => {
    const b = await book()
    expect(await complete(b.razorpay.orderId)).toEqual({ status: 200, body: { ok: true } })
    await complete(b.razorpay.orderId)
    const { booking } = await view(b)
    expect(booking).toMatchObject({ status: 'booked', payment: { paidPaise: 10000, dueAtSalonPaise: 40000 } })
    expect(await Payment.findOne().lean()).toMatchObject({ status: 'captured', razorpayPaymentId: expect.stringMatching(/^pay_demo_/) })
    await vi.waitFor(() => expect(outbox.filter((m) => m.to === 'priya@example.com')).toHaveLength(1))
  })

  it('failure: the hold runs on, and the next try can succeed', async () => {
    const b = await book()
    expect((await complete(b.razorpay.orderId, 'failed')).status).toBe(200)
    const after = await view(b)
    expect(after.booking.status).toBe('held')
    expect(after.booking.holdExpiresAt).toBe(b.booking.holdExpiresAt)
    expect((await Payment.findOne().lean()).status).toBe('failed')
    await complete(b.razorpay.orderId)
    expect((await view(b)).booking.status).toBe('booked')
  })

  it('the amount is the one of the order, whatever the browser sends', async () => {
    const b = await book('full')
    await complete(b.razorpay.orderId, 'success', { amount: 1, amountPaise: 1, order: { amount: 1 } })
    expect((await view(b)).booking.payment).toMatchObject({ paidPaise: 50000, dueAtSalonPaise: 0 })
    expect((await Payment.findOne().lean()).amountMismatch).toBe(false)
  })

  it('after the hold: a late payment, as with real money', async () => {
    const b = await book()
    setNow('10:16')
    await releaseExpiredHolds(new Date())
    await book('at_salon') // somebody else takes the time
    await complete(b.razorpay.orderId)
    expect(await view(b)).toMatchObject({ booking: { status: 'expired' }, can: { rebook: true, refund: true } })
  })

  it('cancelled: the refund is done at once, there is no bank to wait for', async () => {
    const b = await book('advance', '15:00')
    await complete(b.razorpay.orderId)
    expect((await cancel(b)).status).toBe(200)
    expect(await Payment.findOne().lean()).toMatchObject({ status: 'refunded', refundStatus: 'processed', refundId: expect.stringMatching(/^rfnd_demo_/) })
  })

  it('unknown order 404; broken input 400, also an object instead of an id', async () => {
    const b = await book()
    expect((await complete('order_demo_000000000000000000000000')).status).toBe(404)
    for (const [id, outcome, field] of [[undefined, 'success', 'orderId'], [{ $ne: null }, 'success', 'orderId'], [b.razorpay.orderId, 'paid', 'outcome']]) {
      const r = await complete(id, outcome)
      expect([r.status, r.body.error.details.fields]).toEqual([400, [field]])
    }
    expect((await view(b)).booking.status).toBe('held')
  })

  it('no webhook secret: 502 before anything is held', async () => {
    await withEnv({ RAZORPAY_WEBHOOK_SECRET: '' }, async (send) => {
      const r = await send('/bookings', {
        salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: 'any', start: at('11:00').toISOString(),
        customer: { name: 'Priya', phone: '+919876543210' }, paymentMode: 'full',
      })
      expect(r.status).toBe(502)
    })
    expect([await Booking.countDocuments(), await TimeBlock.countDocuments()]).toEqual([0, 0])
  })
})

describe('PAYMENT_PROVIDER', () => {
  const KEYS = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'not-a-real-one' }

  it('razorpay: the demo endpoint does not exist, not even for a real order', async () => {
    const b = await book()
    await withEnv({ PAYMENT_PROVIDER: 'razorpay', ...KEYS }, async (send) => {
      const r = await send('/payments/demo/complete', { orderId: b.razorpay.orderId, outcome: 'success' })
      expect([r.status, r.body.error.code]).toEqual([404, 'NOT_FOUND'])
      expect((await send('/salons/glow-studio')).body.salon.paymentProvider).toBe('razorpay')
    })
    expect((await view(b)).booking.status).toBe('held')
  })

  it('razorpay without keys never turns into free demo payments', async () => {
    await withEnv({ PAYMENT_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' }, async (send) => {
      expect((await send('/payments/demo/complete', { orderId: 'x', outcome: 'success' })).status).toBe(404)
      expect((await send('/salons/glow-studio')).body.salon.paymentProvider).toBe('razorpay')
    })
  })

  it('keys alone do not switch it on; a typo stops the server', async () => {
    await withEnv(KEYS, async (send) => expect((await send('/salons/glow-studio')).body.salon.paymentProvider).toBe('demo'))
    await expect(withEnv({ PAYMENT_PROVIDER: 'razorpya' }, () => {})).rejects.toThrow('PAYMENT_PROVIDER')
  })
})
