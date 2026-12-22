import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Booking, Payment } from '../models/index.js'
import { retryRefunds, startRefund } from '../services/payments.js'
import { fakeRazorpay, signedWebhook } from '../test/fakeRazorpay.js'
import { at, call, ownerHeaders, useTestApp } from '../test/harness.js'

// POST /jobs/retry-refunds (every 30 min), docs/08 §2.7: refunds Razorpay refused are tried again.
const razorpay = fakeRazorpay()
const t = useTestApp(() => ({ razorpay }))
beforeEach(() => {
  razorpay.reset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
const job = () => call(`${t.origin}/jobs/retry-refunds`, { method: 'POST', headers: { 'x-jobs-secret': 'jobs-secret-for-tests' } })
const minutes = (n) => vi.setSystemTime(new Date(at('10:05').getTime() + n * 60_000))
const webhook = (event, entities) => call(`${t.base}/payments/razorpay/webhook`, { method: 'POST', ...signedWebhook(event, entities) })
const captured = (r, id = 'pay_1') => webhook('payment.captured', { payment: { entity: { id, order_id: r.body.razorpay.orderId, amount: r.body.razorpay.amountPaise } } })
const payment = (id = 'pay_1') => Payment.findOne({ razorpayPaymentId: id }).lean()
const attention = async (salon) => (await call(`${t.base}/owner/today`, { headers: ownerHeaders(salon) })).body.stats.refundsNeedingAttention

const bookOnline = (time = '16:00') => call(`${t.base}/bookings`, {
  method: 'POST',
  body: {
    salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: String(t.demo.staff.shreya._id),
    start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode: 'advance',
  },
})
const manage = (r, action) => call(`${t.base}/manage/${r.body.manageToken}/${action}`, { method: 'POST', body: {} })
// Paid, cancelled, and Razorpay refused the refund: try number 1, at 10:05.
async function failedRefund(time, id = 'pay_1') {
  const r = await bookOnline(time)
  await captured(r, id)
  razorpay.failNext('refund')
  await manage(r, 'cancel')
  expect(await payment(id)).toMatchObject({ refundStatus: 'failed', refundAttempts: 1 })
  return r
}

describe('POST /jobs/retry-refunds', () => {
  it('tries a failed refund again; the second run finds nothing', async () => {
    await failedRefund()
    minutes(30)
    const r = await job()
    expect([r.status, r.body]).toEqual([200, { retried: 1 }])
    expect(await payment()).toMatchObject({ refundStatus: 'pending', refundAttempts: 2, refundId: expect.stringMatching(/^rfnd_/) })
    expect(razorpay.calls.refund.at(-1)).toEqual({ paymentId: 'pay_1', amountPaise: 10000 })
    expect((await job()).body).toEqual({ retried: 0 })
    expect(razorpay.calls.refund).toHaveLength(2)
  })

  it('a cron that fires twice does not burn tries, even when Razorpay refuses again', async () => {
    await failedRefund()
    minutes(30)
    razorpay.failNext('refund')
    expect((await job()).body).toEqual({ retried: 1 })
    expect((await job()).body).toEqual({ retried: 0 })
    expect(await payment()).toMatchObject({ refundStatus: 'failed', refundAttempts: 2 })
  })

  it('two runs at the same moment, or one with an old list: one Razorpay call', async () => {
    await failedRefund()
    const stale = [await payment()]
    minutes(30)
    razorpay.failNext('refund')
    const both = await Promise.all([job(), job()])
    expect(both.map((r) => r.body.retried).sort()).toEqual([0, 1])
    vi.spyOn(Payment, 'find').mockReturnValueOnce({ sort: () => ({ limit: () => ({ lean: async () => stale }) }) })
    expect(await retryRefunds(razorpay, new Date())).toBe(0)
    expect(razorpay.calls.refund).toHaveLength(2)
  })

  it('after 5 tries: needs_attention, no more calls, and the owner of that salon sees it in O3', async () => {
    const r = await failedRefund()
    for (let i = 1; i <= 4; i++) {
      expect(await attention(t.demo.salon)).toBe(0)
      minutes(30 * i)
      razorpay.failNext('refund')
      expect((await job()).body).toEqual({ retried: 1 })
    }
    expect(await payment()).toMatchObject({ refundStatus: 'needs_attention', refundAttempts: 5 })
    expect(await attention(t.demo.salon)).toBe(1)
    expect(await attention(t.other.salon)).toBe(0)

    minutes(200)
    expect((await job()).body).toEqual({ retried: 0 })
    await startRefund(razorpay, await payment())
    expect(razorpay.calls.refund).toHaveLength(5)

    // Refunded by hand in the Razorpay dashboard: the webhook clears it.
    await webhook('refund.processed', { refund: { entity: { id: 'rfnd_hand', payment_id: 'pay_1', amount: 10000 } } })
    expect(await attention(t.demo.salon)).toBe(0)
    expect((await manage(r, 'refund')).status).toBe(409)
  })

  it('leaves refunds that are pending or processed, and payments without a refund, alone', async () => {
    const pending = await bookOnline('15:00')
    await captured(pending, 'pay_pending')
    await manage(pending, 'cancel')
    const normal = await bookOnline('16:00')
    await captured(normal, 'pay_normal')
    minutes(60)
    expect((await job()).body).toEqual({ retried: 0 })
    expect((await payment('pay_normal')).refundStatus).toBeUndefined()
    expect(razorpay.calls.refund).toHaveLength(1)
  })

  it('refund.processed arriving during a call that times out is not overwritten with "failed"', async () => {
    const r = await bookOnline()
    await captured(r)
    vi.spyOn(razorpay, 'refund').mockImplementationOnce(async () => {
      await webhook('refund.processed', { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 10000 } } })
      throw new Error('timeout')
    })
    await manage(r, 'cancel')
    expect(await payment()).toMatchObject({ status: 'refunded', refundStatus: 'processed' })
  })

  it('money that arrives after the visit was cancelled is sent back by the next run', async () => {
    const r = await bookOnline()
    await manage(r, 'pay-at-salon')
    await manage(r, 'cancel')
    await captured(r)
    expect((await payment()).refundStatus).toBe('failed') // waiting for the job
    expect((await job()).body).toEqual({ retried: 1 })
    expect(razorpay.calls.refund).toEqual([{ paymentId: 'pay_1', amountPaise: 10000 }])
  })
})

// The owner's button for refunds the job gave up on (O3 "needs attention", O4).
describe('POST /api/owner/bookings/:id/retry-refund', () => {
  const retry = (id, salon = t.demo.salon) => call(`${t.base}/owner/bookings/${id}/retry-refund`, { method: 'POST', body: {}, headers: ownerHeaders(salon) })
  const idOf = async () => String((await payment()).bookingId)
  const giveUp = () => Payment.updateOne({}, { $set: { refundStatus: 'needs_attention', refundAttempts: 5 } })

  it.each(['failed', 'needs_attention'])('%s: one full refund, and O3 stops counting it', async (refundStatus) => {
    await failedRefund()
    if (refundStatus === 'needs_attention') await giveUp()
    const r = await retry(await idOf())
    expect([r.status, r.body]).toEqual([200, { refund: { status: 'pending', amountPaise: 10000 } }])
    expect(razorpay.calls.refund).toHaveLength(2)
    expect(razorpay.calls.refund.at(-1)).toEqual({ paymentId: 'pay_1', amountPaise: 10000 })
    expect(await payment()).toMatchObject({ refundStatus: 'pending', refundId: expect.stringMatching(/^rfnd_/) })
    expect(await attention(t.demo.salon)).toBe(0)
  })

  it('taps at the same moment and later taps: the same answer, one Razorpay call', async () => {
    await failedRefund()
    await giveUp()
    const id = await idOf()
    const taps = await Promise.all([retry(id), retry(id), retry(id)])
    expect(taps.map((r) => r.status)).toEqual([200, 200, 200])
    expect((await retry(id)).body.refund.status).toBe('pending')
    expect(razorpay.calls.refund).toHaveLength(2) // the refused one + one retry
    await webhook('refund.processed', { refund: { entity: { id: 'rfnd_2', payment_id: 'pay_1', amount: 10000 } } })
    expect((await retry(id)).body.refund.status).toBe('processed')
    expect(razorpay.calls.refund).toHaveLength(2)
  })

  it('a tap while the job runs: one Razorpay call', async () => {
    await failedRefund()
    minutes(30)
    await Promise.all([job(), retry(await idOf())])
    expect(razorpay.calls.refund).toHaveLength(2)
  })

  it('Razorpay refuses again: the owner is told, and may tap again', async () => {
    await failedRefund()
    await giveUp()
    razorpay.failNext('refund')
    expect((await retry(await idOf())).body.refund.status).toBe('needs_attention')
    expect(await attention(t.demo.salon)).toBe(1)
    expect((await retry(await idOf())).body.refund.status).toBe('pending')
  })

  it('works for a late payment, whose expired booking is not in the owner list', async () => {
    await failedRefund()
    await Booking.updateOne({}, { $set: { status: 'expired' } })
    expect((await retry(await idOf())).status).toBe(200)
  })

  it('409 when no refund was ever refused: this button never starts a refund by itself', async () => {
    const paid = await bookOnline()
    await captured(paid)
    const r = await retry(paid.body.booking.id)
    expect([r.status, r.body.error.code]).toEqual([409, 'INVALID_STATUS'])
    expect(razorpay.calls.refund).toHaveLength(0)
    expect((await payment()).refundStatus).toBeUndefined()
  })

  it('404 for another salon, an unknown id and a malformed id; 401 without a login', async () => {
    await failedRefund()
    const id = await idOf()
    for (const [bad, salon] of [[id, t.other.salon], ['64b000000000000000000000', t.demo.salon], ['x', t.demo.salon]]) {
      const r = await retry(bad, salon)
      expect([r.status, r.body.error.code]).toEqual([404, 'NOT_FOUND'])
    }
    expect((await call(`${t.base}/owner/bookings/${id}/retry-refund`, { method: 'POST', body: {} })).status).toBe(401)
    expect(razorpay.calls.refund).toHaveLength(1)
  })
})

// How the owner gets from the O3 banner to the booking.
describe('refunds that need the owner: GET /owner/today and /owner/bookings/:id', () => {
  const get = (path, salon = t.demo.salon) => call(`${t.base}/owner${path}`, { headers: ownerHeaders(salon) })
  const giveUp = (id) => Payment.updateOne({ razorpayPaymentId: id }, { $set: { refundStatus: 'needs_attention', refundAttempts: 5 } })

  it('/today names each one: booking, customer, amount, tries. Only this salon, only "needs attention"', async () => {
    await failedRefund('15:00', 'pay_1')
    expect((await get('/today')).body.refunds).toEqual([]) // the job is still trying
    await failedRefund('16:00', 'pay_2')
    await giveUp('pay_2')
    const bookingId = String((await payment('pay_2')).bookingId)
    expect((await get('/today')).body.refunds).toEqual([{ bookingId, customer: 'Priya Shah', amountPaise: 10000, tries: 5 }])
    expect((await get('/today', t.other.salon)).body.refunds).toEqual([])
  })

  it('the booking says how its refund is doing; no refund, no field', async () => {
    await failedRefund()
    await giveUp('pay_1')
    const id = String((await payment()).bookingId)
    expect((await get(`/bookings/${id}`)).body.booking.refund).toEqual({ status: 'needs_attention', amountPaise: 10000, tries: 5 })
    const paid = await bookOnline('12:00')
    await captured(paid, 'pay_2')
    expect((await get(`/bookings/${paid.body.booking.id}`)).body.booking).not.toHaveProperty('refund')
  })

  it('an expired booking opens only if it has a refund, and has no actions', async () => {
    await failedRefund()
    await giveUp('pay_1')
    const id = String((await payment()).bookingId)
    await Booking.updateOne({ _id: id }, { $set: { status: 'expired' } })
    expect((await get(`/bookings/${id}`)).body.booking).toMatchObject({ status: 'expired', allowedActions: [], refund: { status: 'needs_attention' } })
    expect((await get(`/bookings/${id}`, t.other.salon)).status).toBe(404)
    await Payment.updateOne({}, { $unset: { refundStatus: 1 } })
    expect((await get(`/bookings/${id}`)).status).toBe(404)
  })
})
