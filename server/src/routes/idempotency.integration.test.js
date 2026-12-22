// POST /api/bookings with an Idempotency-Key (docs/08 §3.4): the answer got lost, the customer taps again.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Booking, Payment, Salon, TimeBlock } from '../models/index.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { outbox } from '../services/email.js'
import { fakeRazorpay } from '../test/fakeRazorpay.js'
import { at, call, setNow, useTestApp } from '../test/harness.js'

const razorpay = fakeRazorpay()
const t = useTestApp(() => ({ razorpay }))
beforeEach(() => razorpay.reset())

const KEY = '3f0b8c1e-6a0d-4a57-9a53-0c8d1f0e2b11'
const OTHER_KEY = 'c1d2e3f4-0000-4000-8000-123456789abc'
const book = (key, { salon = 'demo', time = '11:00', ...over } = {}) => call(`${t.base}/bookings`, {
  method: 'POST',
  headers: key ? { 'Idempotency-Key': key } : {},
  body: {
    salonSlug: t[salon].salon.slug, serviceIds: [String(t[salon].services.haircut._id)], staffId: String(t[salon].staff.shreya._id),
    start: at(time).toISOString(), customer: { name: 'Priya Shah', phone: '+919876543210', email: 'priya@example.com' }, paymentMode: 'at_salon', ...over,
  },
})
const counts = async () => [await Booking.countDocuments(), await TimeBlock.countDocuments(), await Payment.countDocuments()]
/** Razorpay answers only when `go()` is called. */
function slowRazorpay() {
  let go
  const gate = new Promise((resolve) => { go = resolve })
  const real = razorpay.createOrder
  const spy = vi.spyOn(razorpay, 'createOrder').mockImplementation(async (o) => { await gate; return real(o) })
  return { go, spy }
}

describe('the same key again', () => {
  it('pay at salon: 200 with the same booking and link; one booking, one email', async () => {
    const first = await book(KEY)
    const again = await book(KEY)
    expect([first.status, again.status]).toEqual([201, 200])
    expect(again.body).toEqual(first.body)
    expect(await counts()).toEqual([1, 3, 0])
    expect(outbox.filter((m) => m.to === 'priya@example.com')).toHaveLength(1)
    expect((await call(`${t.base}/manage/${again.body.manageToken}`)).body.booking.status).toBe('booked')
  })

  it('online: the same Razorpay order, and only the time that is left of the hold', async () => {
    const first = await book(KEY, { paymentMode: 'full' })
    setNow('10:09') // the tests start at 10:05
    const again = await book(KEY, { paymentMode: 'full' })
    expect(again.status).toBe(200)
    expect(again.body.razorpay).toEqual(first.body.razorpay)
    expect(again.body.booking).toEqual(first.body.booking)
    expect([first.body.holdMinutes, again.body.holdMinutes]).toEqual([10, 6])
    expect(razorpay.calls.createOrder).toHaveLength(1)
    expect(await counts()).toEqual([1, 3, 1])
  })

  it('the salon has changed its rules since: the booking stands', async () => {
    await book(KEY)
    await Salon.updateOne({ _id: t.demo.salon._id }, { 'settings.payAtSalonAllowed': false })
    expect((await book(KEY)).status).toBe(200)
    expect((await book(OTHER_KEY, { time: '15:00' })).status).toBe(400)
  })

  it('the hold is over, before and after the job: the old booking without an order to pay', async () => {
    await book(KEY, { paymentMode: 'full' })
    setNow('10:16')
    const over = await book(KEY, { paymentMode: 'full' })
    expect([over.status, over.body.razorpay]).toEqual([200, null])
    await releaseExpiredHolds(new Date())
    const expired = await book(KEY, { paymentMode: 'full' })
    expect([expired.status, expired.body.booking.status, expired.body.razorpay]).toEqual([200, 'expired', null])
  })

  it('four at the same moment: one booking, and nobody gets a 409', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => book(KEY)))
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 201])
    expect(new Set(all.map((r) => r.body.booking.id)).size).toBe(1)
    expect(await counts()).toEqual([1, 3, 0])
  })

  it('while the first one still waits for Razorpay: waits too, then gets its order', async () => {
    const { go, spy } = slowRazorpay()
    const first = book(KEY, { paymentMode: 'full' })
    await vi.waitFor(() => expect(spy).toHaveBeenCalled())
    let answered = false
    const again = book(KEY, { paymentMode: 'full' }).finally(() => { answered = true })
    await new Promise((r) => setTimeout(r, 300))
    expect(answered).toBe(false)
    go()
    expect((await again).body.razorpay).toEqual((await first).body.razorpay)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('the first one failed at Razorpay: the retry is a fresh try', async () => {
    razorpay.failNext('createOrder')
    expect((await book(KEY, { paymentMode: 'full' })).status).toBe(502)
    expect((await book(KEY, { paymentMode: 'full' })).status).toBe(201)
    expect(await counts()).toEqual([1, 3, 1])
  })
})

describe('other keys', () => {
  it('another key, or none, for the same time: 409', async () => {
    await book(KEY)
    for (const key of [OTHER_KEY, undefined]) {
      const r = await book(key)
      expect([r.status, r.body.error.code]).toEqual([409, 'SLOT_TAKEN'])
    }
    expect(await counts()).toEqual([1, 3, 0])
  })

  it('a key belongs to one salon: the same one elsewhere is a new booking', async () => {
    const here = await book(KEY)
    const there = await book(KEY, { salon: 'other' })
    expect(there.status).toBe(201)
    expect(there.body.booking.id).not.toBe(here.body.booking.id)
  })

  it('bookings without a key (walk-ins, old clients) do not block each other', async () => {
    expect((await book(undefined)).status).toBe(201)
    expect((await book(undefined, { time: '12:00' })).status).toBe(201)
  })

  it('not a UUID: 400, nothing booked', async () => {
    const r = await book('1')
    expect([r.status, r.body.error.details.fields]).toEqual([400, ['Idempotency-Key']])
    expect(await counts()).toEqual([0, 0, 0])
  })
})
