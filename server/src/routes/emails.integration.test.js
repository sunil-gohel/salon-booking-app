import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Booking, Payment, Salon, TimeBlock } from '../models/index.js'
import { emailsSettled, outbox } from '../services/email.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { fakeRazorpay, signedWebhook } from '../test/fakeRazorpay.js'
import { at, call, ownerHeaders, setNow, useTestApp } from '../test/harness.js'

// Customer emails: confirmed, moved, cancelled, late payment (the reminder is in jobs). EMAIL_TRANSPORT=log keeps them in `outbox`.
const razorpay = fakeRazorpay()
const t = useTestApp(() => ({ razorpay }))
beforeEach(() => razorpay.reset())

const book = (paymentMode, { time = '15:00', email = 'priya@example.com', name = 'Priya Shah' } = {}) => call(`${t.base}/bookings`, {
  method: 'POST',
  body: {
    salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: String(t.demo.staff.shreya._id),
    start: at(time).toISOString(), customer: { name, phone: '+919876543210', ...(email && { email }) }, paymentMode,
  },
})
const manage = (r, action, body = {}) => call(`${t.base}/manage/${r.body.manageToken}/${action}`, { method: 'POST', body })
const captured = (r, id = 'pay_1') => call(`${t.base}/payments/razorpay/webhook`, {
  method: 'POST', ...signedWebhook('payment.captured', { payment: { entity: { id, order_id: r.body.razorpay.orderId, amount: r.body.razorpay.amountPaise } } }),
})
const owner = (method, path, body) => call(`${t.base}/owner${path}`, { method, body, headers: ownerHeaders(t.demo.salon) })
const mails = async () => { await emailsSettled(); return outbox.splice(0) }
const subjects = async () => (await mails()).map((m) => m.subject)

describe('confirmed', () => {
  it('pay at salon: one email with the visit, the price and a working manage link', async () => {
    await book('at_salon')
    const [m, ...rest] = await mails()
    expect(rest).toEqual([])
    expect(m.to).toBe('priya@example.com')
    expect(m.subject).toBe('Booked: Glow Studio, Mon 21 Dec, 3:00 pm')
    for (const body of [m.text, m.html]) {
      for (const part of ['Priya Shah', 'Haircut', 'Shreya', 'Mon 21 Dec, 3:00 pm', '₹500', '12 CG Road', '2 hours before']) expect(body).toContain(part)
    }
    const link = m.text.match(/http:\/\/localhost:5180\/m\/(\S+)/)
    expect(m.html).toContain(link[0])
    const view = await call(`${t.base}/manage/${link[1]}`)
    expect(view.status).toBe(200)
    expect(view.body.salon.timezone).toBe('Asia/Kolkata') // the client shows every time in it
    expect((await call(`${t.base}/salons/glow-studio`)).body.salon.timezone).toBe('Asia/Kolkata')
  })

  it('online: nothing while held; once after the webhook, nothing on a retry', async () => {
    const r = await book('advance')
    expect(await mails()).toEqual([])
    await captured(r)
    await captured(r)
    const got = await mails()
    expect(got).toHaveLength(1)
    expect(got[0].text).toContain('Paid: ₹100')
    expect(got[0].text).toContain('To pay at the salon: ₹400')
  })

  it('hold → pay at salon, late payment on the same time, and rebook each send one', async () => {
    const a = await book('full', { time: '11:00' })
    await manage(a, 'pay-at-salon')
    await captured(a, 'pay_a') // only recorded, no second email
    expect(await subjects()).toEqual(['Booked: Glow Studio, Mon 21 Dec, 11:00 am'])

    const same = await book('full', { time: '15:00' })
    const taken = await book('full', { time: '16:00' })
    setNow('10:20')
    await releaseExpiredHolds(new Date())
    await captured(same, 'pay_b')
    expect(await subjects()).toEqual(['Booked: Glow Studio, Mon 21 Dec, 3:00 pm'])
    await book('at_salon', { time: '16:00', email: null })
    await captured(taken, 'pay_c')
    expect(await subjects()).toEqual(['Payment received, but your slot was taken'])
    await manage(taken, 'rebook', { start: at('17:00').toISOString() })
    expect(await subjects()).toEqual(['Booked: Glow Studio, Mon 21 Dec, 5:00 pm'])
  })

  it('no email address: nothing is sent; walk-ins neither', async () => {
    expect((await book('at_salon', { email: null })).status).toBe(201)
    await owner('POST', '/walk-ins', { serviceIds: [String(t.demo.services.haircut._id)], start: 'now' })
    expect(await mails()).toEqual([])
  })

  it('names are escaped in the HTML', async () => {
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { name: 'Cut & <i>Go</i>' } })
    await book('at_salon', { name: '<img src=x onerror=alert(1)>' })
    const [m] = await mails()
    expect(m.html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(m.html).toContain('Cut &amp; &lt;i&gt;Go')
    expect(m.html).not.toMatch(/<img|<i>/)
    expect(m.text).toContain('<img src=x') // plain text stays as typed

    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { name: 'Cut\r\nBcc: x@y.z' } })
    await book('at_salon', { time: '16:00' })
    expect(await subjects()).toEqual(['Booked: Cut Bcc: x@y.z, Mon 21 Dec, 4:00 pm']) // one line, no extra header
  })
})

describe('late payment', () => {
  // Held at 10:05, hold over at 10:15, the time goes to someone else, then the money arrives.
  async function paidTooLate({ email } = {}) {
    const r = await book('advance', { email })
    setNow('10:20')
    await releaseExpiredHolds(new Date())
    await book('at_salon', { email: null })
    await captured(r)
    return r
  }

  it('says what was paid and links to rebook or refund; Razorpay retries send nothing more', async () => {
    const r = await paidTooLate()
    await Promise.all([captured(r), captured(r)])
    const [m, ...rest] = await mails()
    expect(rest).toEqual([])
    expect(m).toMatchObject({ to: 'priya@example.com', subject: 'Payment received, but your slot was taken' })
    for (const body of [m.text, m.html]) {
      for (const part of ['Priya Shah', '₹100', 'Glow Studio', 'Mon 21 Dec, 3:00 pm', 'full refund', 'new time']) expect(body).toContain(part)
    }
    const link = m.text.match(/http:\/\/localhost:5180\/m\/(\S+)/)
    expect(m.html).toContain(link[0])
    expect((await call(`${t.base}/manage/${link[1]}`)).body.can).toMatchObject({ rebook: true, refund: true })
  })

  it('no email address: nothing is sent, the payment is still kept as late', async () => {
    await paidTooLate({ email: null })
    expect(await mails()).toEqual([])
    expect(await Payment.countDocuments({ lateAfterHold: true })).toBe(1)
  })

  it('days late: does not claim the slot was taken, and the link still works', async () => {
    const r = await book('advance')
    setNow('12:00', '2026-12-24')
    await captured(r)
    const [m] = await mails()
    expect(m.subject).toBe('Payment received, but too late for your visit')
    expect(m.text).not.toContain('taken')
    const token = m.text.match(/\/m\/(\S+)/)[1]
    expect((await call(`${t.base}/manage/${token}`)).body.can).toMatchObject({ rebook: true, refund: true })
  })
})

describe('cancelled', () => {
  it('customer cancel with an advance: refund line; without a payment: no refund line', async () => {
    const paid = await book('advance')
    await captured(paid)
    const free = await book('at_salon', { time: '16:00' })
    await mails()
    await manage(paid, 'cancel')
    const [m] = await mails()
    expect(m.subject).toBe('Cancelled: Glow Studio, Mon 21 Dec, 3:00 pm')
    for (const body of [m.text, m.html]) {
      expect(body).toContain('You cancelled')
      expect(body).toMatch(/refund of ₹100/i)
      expect(body).toContain('http://localhost:5180/s/glow-studio') // book again
    }
    await manage(free, 'cancel')
    const [n] = await mails()
    expect(n.text).not.toMatch(/refund/i)
  })

  it('salon cancel says so; a refused cancel sends nothing', async () => {
    const r = await book('at_salon')
    await mails()
    await owner('POST', `/bookings/${r.body.booking.id}/cancel`, {})
    const [m] = await mails()
    expect(m.text).toContain('Glow Studio had to cancel')
    expect(m.text).not.toContain('Reason')
    expect((await owner('POST', `/bookings/${r.body.booking.id}/cancel`, {})).status).toBe(409)
    expect(await mails()).toEqual([])
  })

  it("the salon's reason is in the email, as text and never as HTML", async () => {
    const r = await book('at_salon')
    await mails()
    await owner('POST', `/bookings/${r.body.booking.id}/cancel`, { reason: ' Stylist unwell <b>today</b> ' })
    const [m] = await mails()
    expect(m.text).toContain('Reason: Stylist unwell <b>today</b>\n')
    expect(m.html).toContain('Reason: Stylist unwell &lt;b&gt;today&lt;/b&gt;')
  })
})

describe('moved', () => {
  const move = (r, start, staff) => owner('POST', `/bookings/${r.body.booking.id}/move`, { start: start.toISOString(), ...(staff && { staffId: String(staff._id) }) })
  async function booked(over) {
    const r = await book('at_salon', over)
    await mails() // the confirmation
    return r
  }

  it('says the old and the new time and the stylist, and the manage link shows the new time', async () => {
    const r = await booked()
    expect((await move(r, at('16:15'), t.demo.staff.ravi)).status).toBe(200)
    const [m, ...rest] = await mails()
    expect(rest).toEqual([])
    expect(m).toMatchObject({ to: 'priya@example.com', subject: 'Your booking moved to Mon 21 Dec · 4:15 pm' })
    for (const body of [m.text, m.html]) {
      for (const part of ['Priya Shah', 'New time: Mon 21 Dec, 4:15 pm', 'Old time: Mon 21 Dec, 3:00 pm', 'Stylist: Ravi (before: Shreya)', '+919800000000', '2 hours before']) expect(body).toContain(part)
    }
    const link = m.text.match(/http:\/\/localhost:5180\/m\/(\S+)/)
    expect(m.html).toContain(link[0])
    for (const token of [link[1], r.body.manageToken]) { // the link from the first email leads to the same page
      expect((await call(`${t.base}/manage/${token}`)).body.booking.start).toBe(at('16:15').toISOString())
    }
  })

  it('same stylist: no "before"; only another stylist: the time is not called new', async () => {
    const r = await booked()
    await move(r, at('16:00'))
    expect((await mails())[0].text).toMatch(/Stylist: Shreya\n/)
    await move(r, at('16:00'), t.demo.staff.ravi)
    const [m] = await mails()
    expect(m.text).toContain('Time: Mon 21 Dec, 4:00 pm (not changed)')
    expect(m.text).not.toContain('Old time')
  })

  it('one email per move: a repeated request changes nothing and sends nothing', async () => {
    const r = await booked()
    await move(r, at('16:00'))
    const again = await move(r, at('16:00'))
    expect(again).toMatchObject({ status: 200, body: { booking: { time: '16:00' } } })
    expect(await subjects()).toHaveLength(1)
    expect((await Booking.findById(r.body.booking.id)).history.filter((h) => h.status === 'moved')).toHaveLength(1)
    await move(r, at('17:00'))
    await move(r, at('16:00')) // back again is a move of its own
    expect(await subjects()).toEqual(['Your booking moved to Mon 21 Dec · 5:00 pm', 'Your booking moved to Mon 21 Dec · 4:00 pm'])
  })

  it('the same move twice at the same moment: one email, and the blocks are at the new time', async () => {
    const r = await booked()
    const answers = await Promise.all([move(r, at('16:00')), move(r, at('16:00')), move(r, at('16:00'))])
    expect(answers.filter((a) => a.status === 200).length).toBeGreaterThan(0)
    expect(await subjects()).toHaveLength(1)
    const booking = await Booking.findById(r.body.booking.id)
    expect(booking.start).toEqual(at('16:00'))
    expect((await TimeBlock.find({ bookingId: booking._id }).sort({ start: 1 })).map((b) => b.start)).toEqual([at('16:00'), at('16:15'), at('16:30')])
  })

  it('Resend gets another idempotency key for every move', async () => {
    const r = await booked()
    vi.stubEnv('EMAIL_TRANSPORT', 'resend')
    vi.stubEnv('RESEND_API_KEY', 'key-for-tests')
    const realFetch = globalThis.fetch
    const keys = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (!String(url).startsWith('https://api.resend.com')) return realFetch(url, init)
      keys.push(init.headers['idempotency-key'])
      return { ok: true }
    })
    try {
      await move(r, at('16:00'))
      await emailsSettled()
      await move(r, at('17:00'))
      await emailsSettled()
    } finally {
      vi.unstubAllEnvs()
    }
    const { id } = r.body.booking
    expect(keys).toEqual([`moved/${id}/1`, `moved/${id}/2`])
  })

  it('no email address, or a refused move: nothing is sent', async () => {
    const none = await booked({ email: null })
    expect((await move(none, at('16:00'))).status).toBe(200)
    const r = await booked({ time: '11:00' })
    expect((await move(r, at('16:00'))).status).toBe(409) // taken by the first one
    expect(await mails()).toEqual([])
  })
})

describe('email problems never reach the customer', () => {
  it('a failing or hanging email service: booking, webhook and cancel still work at once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('EMAIL_TRANSPORT', 'resend')
    vi.stubEnv('RESEND_API_KEY', 'key-for-tests')
    const realFetch = globalThis.fetch
    let finish
    const hanging = new Promise((resolve) => { finish = () => resolve({ ok: false, status: 500, json: async () => ({}) }) })
    let calls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (!String(url).startsWith('https://api.resend.com')) return realFetch(url, init)
      calls += 1
      return calls === 1 ? Promise.reject(new Error('offline')) : hanging
    })
    try {
      expect((await book('at_salon')).status).toBe(201) // offline
      const r = await book('full', { time: '16:00' })
      expect((await captured(r)).status).toBe(200) // hanging from here on
      expect((await manage(r, 'cancel')).status).toBe(200)
      expect(await Booking.countDocuments({ status: { $in: ['booked', 'cancelled'] } })).toBe(2)
      expect(await Payment.countDocuments({ refundStatus: 'pending' })).toBe(1)
    } finally {
      finish()
      await emailsSettled()
      vi.unstubAllEnvs()
    }
    expect(calls).toBe(3)
  })
})
