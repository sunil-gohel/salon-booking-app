import { beforeEach, describe, expect, it } from 'vitest'
import { Booking, Payment, TimeBlock } from '../models/index.js'
import { fakeRazorpay, signedWebhook } from '../test/fakeRazorpay.js'
import { at, call, ownerHeaders, setNow, useTestApp } from '../test/harness.js'
import { releaseExpiredHolds } from '../services/holds.js'

// Razorpay order on POST /bookings (docs/08 §3.4 step 5). A fake client is injected,
// so no test talks to the network.
const razorpay = fakeRazorpay()
const t = useTestApp(() => ({ razorpay }))
beforeEach(() => razorpay.reset())

const bookOnline = (paymentMode, time = '11:00') => call(`${t.base}/bookings`, {
  method: 'POST',
  body: {
    salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: String(t.demo.staff.shreya._id),
    start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode,
  },
})

describe('POST /api/bookings creates a Razorpay order for online modes', () => {
  it('full: order for the whole total, payments doc "created", held booking', async () => {
    const r = await bookOnline('full')
    expect(r.status).toBe(201)
    expect(r.body.booking.status).toBe('held')
    expect(r.body.razorpay).toEqual({ orderId: 'order_fake1', keyId: 'rzp_test_fake', amountPaise: 50000 })
    expect(razorpay.calls.createOrder).toEqual([{ amountPaise: 50000, receipt: r.body.booking.id }])
    const p = await Payment.findOne({ razorpayOrderId: 'order_fake1' }).lean()
    expect(p).toMatchObject({ amountPaise: 50000, status: 'created', lateAfterHold: false })
    expect(String(p.bookingId)).toBe(r.body.booking.id)
    expect(String(p.salonId)).toBe(String(t.demo.salon._id))
  })

  it('advance: order for settings.advance.amountPaise only', async () => {
    const r = await bookOnline('advance')
    expect(r.body.razorpay.amountPaise).toBe(10000)
    expect(razorpay.calls.createOrder[0].amountPaise).toBe(10000)
    expect(r.body.booking.payment).toEqual({ mode: 'advance', paidPaise: 0, dueAtSalonPaise: 50000 })
  })

  it('pay at salon: no order at all', async () => {
    const r = await bookOnline('at_salon')
    expect(r.status).toBe(201)
    expect(r.body.razorpay).toBeNull()
    expect(razorpay.calls.createOrder).toHaveLength(0)
    expect(await Payment.countDocuments()).toBe(0)
  })

  it('order fails → 502, no booking, no blocks, no payment; the time stays bookable', async () => {
    razorpay.failNext('createOrder')
    const r = await bookOnline('full')
    expect(r.status).toBe(502)
    expect(r.body.error.code).toBe('PAYMENT_UNAVAILABLE')
    expect(await Booking.countDocuments()).toBe(0)
    expect(await TimeBlock.countDocuments()).toBe(0)
    expect(await Payment.countDocuments()).toBe(0)

    expect((await bookOnline('full')).status).toBe(201) // same time, works now
  })
})

// ---- webhook (endpoint 12, docs/08 §3.5) ----
const DAY_MS = 24 * 3600 * 1000
const webhook = ({ body, headers }) => call(`${t.base}/payments/razorpay/webhook`, { method: 'POST', body, headers })
const captured = (orderId, { id = 'pay_1', amount }) => webhook(signedWebhook('payment.captured', {
  payment: { entity: { id, entity: 'payment', order_id: orderId, amount, currency: 'INR', status: 'captured' } },
}))
const bookingOf = (r) => Booking.findById(r.body.booking.id).lean()
const bookedEntries = (b) => b.history.filter((h) => h.status === 'booked').length
const manage = (r, action) => call(`${t.base}/manage/${r.body.manageToken}${action ? `/${action}` : ''}`, action ? { method: 'POST', body: {} } : {})

describe('webhook signature', () => {
  it('400 for a missing, wrong or other-secret signature; nothing changes', async () => {
    const r = await bookOnline('full')
    const good = signedWebhook('payment.captured', { payment: { entity: { id: 'pay_1', order_id: r.body.razorpay.orderId, amount: 50000 } } })
    const tries = [
      { body: good.body, headers: { 'content-type': 'application/json' } },
      { body: good.body, headers: { ...good.headers, 'x-razorpay-signature': 'f'.repeat(64) } },
      { body: good.body.replace('50000', '50001'), headers: good.headers }, // body changed after signing
      signedWebhook('payment.captured', JSON.parse(good.body).payload, 'some-other-secret'),
    ]
    for (const w of tries) {
      const res = await webhook(w)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('INVALID_SIGNATURE')
    }
    expect((await bookingOf(r)).status).toBe('held')
    expect((await Payment.findOne().lean()).status).toBe('created')
  })
})

describe('payment.captured', () => {
  it('during the hold: booked, paid in full, blocks kept until a day after the visit', async () => {
    const r = await bookOnline('full')
    setNow('10:14')
    const res = await captured(r.body.razorpay.orderId, { amount: 50000 })
    expect(res.status).toBe(200)

    const b = await bookingOf(r)
    expect(b).toMatchObject({ status: 'booked', payment: { mode: 'full', paidPaise: 50000, dueAtSalonPaise: 0 } })
    expect(b.holdExpiresAt).toBeUndefined()
    expect(b.history.at(-1)).toMatchObject({ status: 'booked', by: 'system' })
    for (const x of await TimeBlock.find({ bookingId: b._id }).lean()) expect(x.expiresAt.getTime()).toBe(b.end.getTime() + DAY_MS)
    expect(await Payment.findOne().lean()).toMatchObject({ status: 'captured', razorpayPaymentId: 'pay_1' })

    setNow('10:30')
    expect(await releaseExpiredHolds(new Date())).toBe(0)
  })

  it('advance: paid 100, rest due at the salon', async () => {
    const r = await bookOnline('advance')
    await captured(r.body.razorpay.orderId, { amount: 10000 })
    expect((await bookingOf(r)).payment).toEqual({ mode: 'advance', paidPaise: 10000, dueAtSalonPaise: 40000 })
  })

  it('the same webhook twice (Razorpay retries): 200 both times, booked only once', async () => {
    const r = await bookOnline('full')
    expect((await captured(r.body.razorpay.orderId, { amount: 50000 })).status).toBe(200)
    expect((await captured(r.body.razorpay.orderId, { amount: 50000 })).status).toBe(200)
    const b = await bookingOf(r)
    expect(bookedEntries(b)).toBe(1)
    expect(b.payment.paidPaise).toBe(50000)
    expect(await Payment.countDocuments()).toBe(1)
  })

  it('wrong amount: not booked, payment flagged for a human', async () => {
    const r = await bookOnline('full')
    expect((await captured(r.body.razorpay.orderId, { amount: 100 })).status).toBe(200)
    expect((await bookingOf(r)).status).toBe('held')
    expect(await Payment.findOne().lean()).toMatchObject({ status: 'captured', amountMismatch: true })
  })

  it('after the hold (job already ran), slot still free: booked again on the same blocks', async () => {
    const r = await bookOnline('full')
    setNow('10:20')
    await releaseExpiredHolds(new Date())
    expect((await bookingOf(r)).status).toBe('expired')

    await captured(r.body.razorpay.orderId, { amount: 50000 })
    const b = await bookingOf(r)
    expect(b).toMatchObject({ status: 'booked', payment: { paidPaise: 50000 } })
    expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(3)
    expect((await Payment.findOne().lean()).lateAfterHold).toBe(false)
  })

  it('after the hold (job not run yet, still "held" in the DB): booked as well', async () => {
    const r = await bookOnline('full')
    setNow('10:16')
    await captured(r.body.razorpay.orderId, { amount: 50000 })
    const b = await bookingOf(r)
    expect(b.status).toBe('booked')
    for (const x of await TimeBlock.find({ bookingId: b._id }).lean()) expect(x.expiresAt.getTime()).toBe(b.end.getTime() + DAY_MS)
  })

  it('after the hold, slot taken by someone else: lateAfterHold, booking stays expired', async () => {
    const r = await bookOnline('full')
    setNow('10:20')
    await releaseExpiredHolds(new Date())
    expect((await bookOnline('at_salon', '11:00')).status).toBe(201) // another customer takes 11:00

    expect((await captured(r.body.razorpay.orderId, { amount: 50000 })).status).toBe(200)
    expect((await bookingOf(r)).status).toBe('expired')
    expect(await TimeBlock.countDocuments({ bookingId: r.body.booking.id })).toBe(0)
    expect(await Payment.findOne({ razorpayOrderId: r.body.razorpay.orderId }).lean()).toMatchObject({ status: 'captured', lateAfterHold: true })
  })

  it('so late that the visit has started: lateAfterHold even though the slot is free', async () => {
    const r = await bookOnline('full', '10:45')
    setNow('10:50')
    await captured(r.body.razorpay.orderId, { amount: 50000 })
    expect((await bookingOf(r)).status).toBe('expired')
    expect((await Payment.findOne().lean()).lateAfterHold).toBe(true)
  })

  it('pay at salon first, payment arrives after: still one "booked", the money is recorded', async () => {
    const r = await bookOnline('full')
    expect((await manage(r, 'pay-at-salon')).status).toBe(200)
    await captured(r.body.razorpay.orderId, { amount: 50000 })
    const b = await bookingOf(r)
    expect(bookedEntries(b)).toBe(1)
    expect(b.payment).toEqual({ mode: 'at_salon', paidPaise: 50000, dueAtSalonPaise: 0 })
  })

  it('an old duplicate after the refund does not turn the payment back to "captured"', async () => {
    const r = await bookOnline('full')
    await captured(r.body.razorpay.orderId, { amount: 50000 })
    await webhook(signedWebhook('refund.processed', { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 50000 } } }))
    await captured(r.body.razorpay.orderId, { amount: 50000 }) // Razorpay retry arriving late
    expect((await Payment.findOne().lean()).status).toBe('refunded')
  })

  it('race with "pay at salon": only one of them books it', async () => {
    for (const time of ['11:00', '15:00', '16:00']) {
      const r = await bookOnline('full', time)
      const [w, p] = await Promise.all([captured(r.body.razorpay.orderId, { id: `pay_${time}`, amount: 50000 }), manage(r, 'pay-at-salon')])
      expect(w.status).toBe(200)
      expect([200, 409]).toContain(p.status)
      const b = await bookingOf(r)
      expect(b.status).toBe('booked')
      expect(bookedEntries(b)).toBe(1)
      expect(b.payment.paidPaise).toBe(50000) // the money is never lost, whoever won
      expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(3)
    }
  })
})

describe('payment.failed and refund.processed', () => {
  it('failed: payment "failed", the hold keeps running (C8 can still pay at salon)', async () => {
    const r = await bookOnline('full')
    const res = await webhook(signedWebhook('payment.failed', { payment: { entity: { id: 'pay_x', order_id: r.body.razorpay.orderId, amount: 50000, status: 'failed' } } }))
    expect(res.status).toBe(200)
    expect((await Payment.findOne().lean()).status).toBe('failed')
    expect((await bookingOf(r)).status).toBe('held')
    expect((await manage(r)).body.can.payAtSalon).toBe(true)

    await captured(r.body.razorpay.orderId, { id: 'pay_retry', amount: 50000 }) // a retry on the same order works
    expect((await bookingOf(r)).status).toBe('booked')
  })

  it('refund.processed: payment "refunded" with the refund id', async () => {
    const r = await bookOnline('full')
    await captured(r.body.razorpay.orderId, { amount: 50000 })
    await Payment.updateOne({}, { $set: { refundStatus: 'pending', refundId: 'rfnd_1' } })
    const res = await webhook(signedWebhook('refund.processed', { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 50000, status: 'processed' } } }))
    expect(res.status).toBe(200)
    expect(await Payment.findOne().lean()).toMatchObject({ status: 'refunded', refundStatus: 'processed', refundId: 'rfnd_1' })
  })

  it('unknown events and unknown orders: 200, nothing changes', async () => {
    expect((await webhook(signedWebhook('order.paid', { order: { entity: { id: 'order_x' } } }))).status).toBe(200)
    expect((await captured('order_unknown', { amount: 100 })).status).toBe(200)
  })
})

// ---- late payment (endpoints 10, 11) and real refunds ----
// Paid after the hold ended while someone else took the time: C8 · Paid after hold ended.
async function paidLate() {
  const r = await bookOnline('full')
  setNow('10:20')
  await releaseExpiredHolds(new Date())
  expect((await bookOnline('at_salon', '11:00')).status).toBe(201)
  await captured(r.body.razorpay.orderId, { amount: 50000 })
  expect((await Payment.findOne({ razorpayOrderId: r.body.razorpay.orderId }).lean()).lateAfterHold).toBe(true)
  return r
}
const act = (r, action, body = {}, token = r.body.manageToken) => call(`${t.base}/manage/${token}/${action}`, { method: 'POST', body })
const lateOf = (r) => Payment.findOne({ razorpayOrderId: r.body.razorpay.orderId }).lean()
const NONE = { payAtSalon: false, confirm: false, cancel: false, rebook: false, refund: false }
const ownerCancel = (bookingId) => call(`${t.base}/owner/bookings/${bookingId}/cancel`, {
  method: 'POST', body: {}, headers: ownerHeaders(t.demo.salon),
})

describe('late payment: can flags', () => {
  it('rebook and refund are offered only for an expired booking with a late payment', async () => {
    const r = await paidLate()
    expect((await manage(r)).body.can).toEqual({ ...NONE, rebook: true, refund: true })

    const normal = await bookOnline('full', '15:00') // held, not late
    expect((await manage(normal)).body.can).toEqual({ ...NONE, payAtSalon: true })
  })
})

describe('GET /api/manage/:token — the money', () => {
  it('late payment: how much there is to use; after the refund tap: the refund instead', async () => {
    const r = await paidLate()
    expect((await manage(r)).body).toMatchObject({ latePayment: { amountPaise: 50000 } })
    expect((await manage(r)).body).not.toHaveProperty('refund')

    razorpay.failNext('refund') // the retry-refunds job tries again: for the customer it is still on its way
    await act(r, 'refund')
    const { body } = await manage(r)
    expect(body.refund).toEqual({ pending: true, amountPaise: 50000 })
    expect(body).not.toHaveProperty('latePayment')
  })

  it('rebooked: no late payment and no refund any more', async () => {
    const r = await paidLate()
    const { body } = await act(r, 'rebook', { start: at('15:00').toISOString() })
    expect(body).not.toHaveProperty('latePayment')
    expect(body).not.toHaveProperty('refund')
  })

  it('cancelled after paying: pending, given up (the salon must act), arrived', async () => {
    const r = await bookOnline('advance', '15:00')
    await captured(r.body.razorpay.orderId, { amount: 10000 })
    expect((await manage(r)).body).not.toHaveProperty('refund')
    await act(r, 'cancel')
    const refund = async () => (await manage(r)).body.refund
    expect(await refund()).toEqual({ pending: true, amountPaise: 10000 })
    await Payment.updateOne({ bookingId: r.body.booking.id }, { $set: { refundStatus: 'needs_attention' } })
    expect(await refund()).toEqual({ pending: true, amountPaise: 10000, delayed: true })
    await webhook(signedWebhook('refund.processed', { refund: { entity: { id: 'rfnd_x', payment_id: 'pay_1', amount: 10000 } } }))
    expect(await refund()).toEqual({ pending: false, amountPaise: 10000 })
  })
})

describe('POST /api/manage/:token/rebook (10)', () => {
  it('a free start: booked there with the late money, new link returned', async () => {
    const r = await paidLate()
    const res = await act(r, 'rebook', { start: at('15:00').toISOString() })
    expect(res.status).toBe(200)
    expect(res.body.booking).toMatchObject({ status: 'booked', start: at('15:00').toISOString(), payment: { paidPaise: 50000, dueAtSalonPaise: 0 } })
    expect(res.body.can.rebook).toBe(false)
    expect(res.body.can.refund).toBe(false)
    const blocks = await TimeBlock.find({ bookingId: r.body.booking.id }).sort({ start: 1 }).lean()
    expect(blocks.map((b) => b.start.toISOString())).toEqual(['15:00', '15:15', '15:30'].map((x) => at(x).toISOString()))
    expect((await bookingOf(r)).history.at(-1)).toMatchObject({ status: 'booked', by: 'customer' })
    expect((await call(`${t.base}/manage/${res.body.manageToken}`)).status).toBe(200)
    expect((await act(r, 'rebook', { start: at('16:00').toISOString() })).status).toBe(409) // used once
  })

  it('a taken start: 409 SLOT_TAKEN with nearby times, booking still expired and refundable', async () => {
    const r = await paidLate()
    const res = await act(r, 'rebook', { start: at('11:00').toISOString(), staffId: String(t.demo.staff.shreya._id) })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('SLOT_TAKEN')
    expect(res.body.error.details.nearby.length).toBeGreaterThan(0)
    expect((await bookingOf(r)).status).toBe('expired')
    expect(await TimeBlock.countDocuments({ bookingId: r.body.booking.id })).toBe(0)
    expect((await manage(r)).body.can).toEqual({ ...NONE, rebook: true, refund: true })
  })

  it('400 for a bad start; 409 INVALID_STATUS without a late payment', async () => {
    const r = await paidLate()
    expect((await act(r, 'rebook', { start: 'soon' })).body.error.details.fields).toEqual(['start'])
    const normal = await bookOnline('at_salon', '16:00')
    const res = await act(normal, 'rebook', { start: at('17:00').toISOString() })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('INVALID_STATUS')
  })
})

describe('POST /api/manage/:token/refund (11)', () => {
  it('one tap: one full refund; more taps (also at the same time) create no second one', async () => {
    const r = await paidLate()
    const taps = await Promise.all([act(r, 'refund'), act(r, 'refund'), act(r, 'refund')])
    for (const x of taps) {
      expect(x.status).toBe(200)
      expect(x.body.refund).toEqual({ pending: true, amountPaise: 50000 })
    }
    expect(await act(r, 'refund')).toMatchObject({ status: 200 })
    expect(razorpay.calls.refund).toEqual([{ paymentId: 'pay_1', amountPaise: 50000 }])
    expect(await lateOf(r)).toMatchObject({ refundStatus: 'pending', refundId: expect.stringMatching(/^rfnd_/) })
    expect((await manage(r)).body.can).toEqual(NONE)

    await webhook(signedWebhook('refund.processed', { refund: { entity: { id: 'rfnd_x', payment_id: 'pay_1', amount: 50000 } } }))
    expect(await lateOf(r)).toMatchObject({ status: 'refunded', refundStatus: 'processed' })
    expect((await act(r, 'refund')).status).toBe(200)
    expect(razorpay.calls.refund).toHaveLength(1)
  })

  it('Razorpay refuses: refundStatus failed, the next tap tries again', async () => {
    const r = await paidLate()
    razorpay.failNext('refund')
    const first = await act(r, 'refund')
    expect(first.status).toBe(200)
    expect(first.body.refund).toEqual({ pending: true, amountPaise: 50000 })
    expect((await lateOf(r)).refundStatus).toBe('failed')

    await act(r, 'refund')
    expect(razorpay.calls.refund).toHaveLength(2)
    expect((await lateOf(r)).refundStatus).toBe('pending')
  })

  it('409 INVALID_STATUS when there is no late payment', async () => {
    const normal = await bookOnline('full', '15:00')
    const res = await act(normal, 'refund')
    expect(res.status).toBe(409)
    expect(razorpay.calls.refund).toHaveLength(0)
  })
})

describe('rebook vs refund', () => {
  it('tapped at the same time: exactly one wins (never booked AND refunded)', async () => {
    const r = await paidLate()
    const [rb, rf] = await Promise.all([act(r, 'rebook', { start: at('15:00').toISOString() }), act(r, 'refund')])
    const b = await bookingOf(r)
    const refunds = razorpay.calls.refund.length
    expect([rb.status, rf.status].sort()).toEqual([200, 409])
    if (b.status === 'booked') expect(refunds).toBe(0)
    else expect([b.status, refunds, await TimeBlock.countDocuments({ bookingId: b._id })]).toEqual(['expired', 1, 0])
  })

  it('refund first: rebook is refused; rebook first: refund is refused', async () => {
    const a = await paidLate()
    await act(a, 'refund')
    expect((await act(a, 'rebook', { start: at('15:00').toISOString() })).status).toBe(409)

    await Payment.deleteMany({}); await Booking.deleteMany({}); await TimeBlock.deleteMany({}); razorpay.reset()
    setNow('10:05')
    const b = await paidLate()
    expect((await act(b, 'rebook', { start: at('15:00').toISOString() })).status).toBe(200)
    expect((await act(b, 'refund')).status).toBe(409)
    expect(razorpay.calls.refund).toHaveLength(0)
  })

  it('a failed refund can still be retried, but no rebook after choosing refund', async () => {
    const r = await paidLate()
    razorpay.failNext('refund')
    await act(r, 'refund')
    expect((await manage(r)).body.can).toEqual({ ...NONE, refund: true })
    expect((await act(r, 'rebook', { start: at('15:00').toISOString() })).status).toBe(409)
  })

  it('a rebook that fails on a taken slot releases the choice: refund still works', async () => {
    const r = await paidLate()
    expect((await act(r, 'rebook', { start: at('11:00').toISOString(), staffId: String(t.demo.staff.shreya._id) })).status).toBe(409)
    expect((await act(r, 'refund')).status).toBe(200)
    expect(razorpay.calls.refund).toHaveLength(1)
  })
})

describe('real refunds on cancel', () => {
  const paidAdvance = async (time) => {
    const r = await bookOnline('advance', time)
    await captured(r.body.razorpay.orderId, { id: `pay_${time}`, amount: 10000 })
    return r
  }

  it('customer cancel (9): the advance goes back through Razorpay', async () => {
    const r = await paidAdvance('15:00')
    const res = await act(r, 'cancel')
    expect(res.status).toBe(200)
    expect(res.body.refund).toEqual({ pending: true, amountPaise: 10000 })
    expect(razorpay.calls.refund).toEqual([{ paymentId: 'pay_15:00', amountPaise: 10000 }])
    expect((await lateOf(r)).refundStatus).toBe('pending')
  })

  it('salon cancel (30): full refund of what was paid', async () => {
    const r = await paidAdvance('15:00')
    const res = await ownerCancel(r.body.booking.id)
    expect(res.status).toBe(200)
    expect(res.body.refund).toEqual({ pending: true, amountPaise: 10000 })
    expect(razorpay.calls.refund).toEqual([{ paymentId: 'pay_15:00', amountPaise: 10000 }])
  })

  it('refund call fails: the booking is still cancelled, refund pending, payment marked failed', async () => {
    for (const [time, cancel] of [['15:00', (r) => act(r, 'cancel')], ['16:00', (r) => ownerCancel(r.body.booking.id)]]) {
      const r = await paidAdvance(time)
      razorpay.failNext('refund')
      const res = await cancel(r)
      expect(res.status).toBe(200)
      expect(res.body.refund).toEqual({ pending: true, amountPaise: 10000 })
      expect((await bookingOf(r)).status).toBe('cancelled')
      expect(await TimeBlock.countDocuments({ bookingId: r.body.booking.id })).toBe(0)
      expect((await lateOf(r)).refundStatus).toBe('failed')
    }
  })
})
