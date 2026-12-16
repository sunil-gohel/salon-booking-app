import { beforeEach, describe, expect, it } from 'vitest'
import { Booking, Payment, TimeBlock } from '../models/index.js'
import { fakeRazorpay } from '../test/fakeRazorpay.js'
import { at, call, useTestApp } from '../test/harness.js'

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
