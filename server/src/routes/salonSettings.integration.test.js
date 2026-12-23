import { describe, expect, it } from 'vitest'
import { Booking, Payment, Salon, Staff } from '../models/index.js'
import { manageTokenFor } from '../lib/manageToken.js'
import { createBooking } from '../services/bookings.js'
import { outbox, emailsSettled } from '../services/email.js'
import { emailConfirmed } from '../services/bookingEmails.js'
import { MONDAY, at, call, ownerHeaders, setNow, useTestApp } from '../test/harness.js'

// O9: what a change of the salon does to visits that are already booked. Now: Mon 21 Dec, 10:05.
// Glow Studio: 10–20, Tue closed, Shreya 10–19 (break 13–14), Ravi 12–20, free cancellation until 2 h before.
const t = useTestApp()
const WEDNESDAY = '2026-12-23'

const make = (time, { date = MONDAY, staff = t.demo.staff.shreya, name = 'Priya Shah', email, salon = t.demo.salon } = {}) => createBooking({
  salon, staffId: staff._id, services: [t.demo.services.haircut], start: at(time, date),
  customer: { name, phone: '+919876543210', email }, paymentMode: 'at_salon',
})
const patch = (body) => call(`${t.base}/owner/salon`, { method: 'PATCH', body, headers: ownerHeaders(t.demo.salon) })
const hours = (open, close, closed = []) => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open, close, closed: closed.includes(day) }))
const found = (r) => r.body.error?.details.bookings?.map((b) => [b.customer, b.reason])
const saved = () => Salon.findById(t.demo.salon._id).lean()

describe('PATCH /owner/salon with bookings outside the new opening hours', () => {
  it('409 with the cards of all stylists by time and why; nothing is saved', async () => {
    await make('18:00', { date: WEDNESDAY, name: 'Late L.', staff: t.demo.staff.ravi })
    await make('11:00', { name: 'Monday M.' })
    await make('11:00', { date: WEDNESDAY, name: 'Fine F.' })
    const r = await patch({ name: 'New name', openingHours: hours('09:00', '18:00', [1]) })
    expect([r.status, r.body.error.code, r.body.error.message]).toEqual([409, 'BOOKINGS_NEED_ATTENTION', '2 bookings need your attention first'])
    expect(found(r)).toEqual([['Monday M.', 'salon_day'], ['Late L.', 'salon_hours']])
    expect(r.body.error.details.bookings[1]).toMatchObject({ date: WEDNESDAY, time: '18:00', staffId: String(t.demo.staff.ravi._id), staffName: 'Ravi', services: ['Haircut'], status: 'booked' })
    expect(await saved()).toMatchObject({ name: 'Glow Studio' })
  })

  it('a closed date; saved once exactly these are accepted; the visit stays as it is', async () => {
    const b = await make('11:00', { date: WEDNESDAY })
    await make('11:00')
    const r = await patch({ closedDates: [WEDNESDAY] })
    expect(found(r)).toEqual([['Priya Shah', 'closed_date']])
    expect((await patch({ closedDates: [WEDNESDAY], acceptBookings: 'all' })).status).toBe(400)
    const before = await Booking.findById(b._id).lean()
    expect((await patch({ closedDates: [WEDNESDAY], acceptBookings: [String(b._id)] })).body.salon.closedDates).toEqual([WEDNESDAY])
    expect(await Booking.findById(b._id).lean()).toEqual(before)
  })

  it('only what this change causes; a visit that was too late is news when the whole day closes', async () => {
    const b = await make('18:00', { date: WEDNESDAY })
    await patch({ openingHours: hours('10:00', '18:00'), acceptBookings: [String(b._id)] })
    expect((await patch({ openingHours: hours('10:00', '17:00') })).status).toBe(200)
    expect(found(await patch({ closedDates: [WEDNESDAY] }))).toEqual([['Priya Shah', 'closed_date']])
    await patch({ closedDates: [WEDNESDAY], acceptBookings: [String(b._id)] })
    expect((await patch({ closedDates: [WEDNESDAY, '2026-12-25'], phone: '+919800000001' })).status).toBe(200)
  })

  it('cancelled and over do not count, nor another salon; a stylist who has left still does', async () => {
    await Booking.updateOne({ _id: (await make('16:00'))._id }, { status: 'cancelled' })
    await make('10:15', { name: 'Over O.' })
    await make('17:00', { name: 'Left L.', staff: t.demo.staff.ravi })
    await createBooking({ salon: t.other.salon, staffId: t.other.staff.shreya._id, services: [t.other.services.haircut], start: at('15:00'), customer: { name: 'Other', phone: '+919876543210' }, paymentMode: 'at_salon' })
    await Staff.updateOne({ _id: t.demo.staff.ravi._id }, { isActive: false })
    setNow('12:00')
    expect(found(await patch({ closedDates: [MONDAY] }))).toEqual([['Left L.', 'closed_date']])
  })
})

describe('a new cancellation or advance rule is for new bookings', () => {
  const HOUR = 3_600_000
  const manage = async (b) => (await call(`${t.base}/manage/${manageTokenFor(b)}`)).body

  it('the old visit keeps its cutoff, on the page, for the cancel button and in the email', async () => {
    const old = await make('16:00', { email: 'priya@example.com' }) // free until 14:00
    expect((await patch({ settings: { cancellationHours: 24 } })).status).toBe(200)
    const fresh = await make('17:00', { name: 'New N.', salon: await saved() })
    await patch({ settings: { cancellationHours: 48 } }) // and a second change keeps both
    expect((await Booking.findById(fresh._id).lean()).cancellationHours).toBe(24)
    const seen = await manage(old)
    expect([seen.salon.cancellationHours, seen.can.cancel, seen.cancelCutoff]).toEqual([2, true, new Date(old.start - 2 * HOUR).toISOString()])
    expect((await manage(fresh)).can.cancel).toBe(false)
    emailConfirmed(old)
    await emailsSettled()
    expect(outbox.at(-1).text).toContain('until 2 hours before your visit')
    setNow('14:01')
    const late = await call(`${t.base}/manage/${manageTokenFor(old)}/cancel`, { method: 'POST' })
    expect(late.body.error).toMatchObject({ code: 'CUTOFF_PASSED', message: 'Cancelling is possible until 2 h before. Please call the salon.' })
  })

  it('every new booking stores the rule of its time', async () => {
    await patch({ settings: { cancellationHours: 6 } })
    const b = await make('16:00', { salon: await saved() })
    expect((await Booking.findById(b._id).lean()).cancellationHours).toBe(6)
  })

  it('a visit from before this field gets the old rule when the rule changes', async () => {
    const b = await make('16:00')
    await Booking.updateOne({ _id: b._id }, { $unset: { cancellationHours: 1 } })
    expect((await manage(b)).salon.cancellationHours).toBe(2)
    await patch({ settings: { cancellationHours: 24 } })
    expect((await manage(b)).salon.cancellationHours).toBe(2)
    expect((await Booking.findById(b._id).lean()).cancellationHours).toBe(2)
  })

  it('an advance that is being paid keeps its amount', async () => {
    const day = '2026-12-24'
    const made = await call(`${t.base}/bookings`, {
      method: 'POST', headers: { 'Idempotency-Key': '0b8f7f0e-6d0f-4c55-9a53-0d2b9f3f1a11' },
      body: { salonSlug: 'glow-studio', serviceIds: [String(t.demo.services.haircut._id)], staffId: 'any', start: at('11:00', day).toISOString(), customer: { name: 'Priya', phone: '9876543210' }, paymentMode: 'advance' },
    })
    expect(made.status).toBe(201)
    await patch({ settings: { advance: { enabled: true, amountPaise: 30000 } } })
    expect((await Payment.findOne({ bookingId: made.body.booking.id }).lean()).amountPaise).toBe(10000)
  })
})
