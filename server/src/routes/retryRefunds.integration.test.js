import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Payment } from '../models/index.js'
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
