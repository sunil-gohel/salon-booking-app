import { describe, expect, it, vi } from 'vitest'
import { Booking, Salon, TimeBlock } from '../models/index.js'
import { createBooking } from '../services/bookings.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { createManageToken } from '../lib/manageToken.js'
import { at, call, setNow, useTestApp } from '../test/harness.js'

// Customer manage actions through the signed link (docs/08 §2.2, §3.6): endpoints 6–9.
// Fake "now" = Monday 10:05 IST. Glow Studio: cancellationHours 2, pay at salon allowed.
const t = useTestApp()
const DAY_MS = 24 * 3600 * 1000

const book = (time, { paymentMode = 'at_salon', staff = t.demo.staff.shreya } = {}) => createBooking({
  salon: t.demo.salon, staffId: staff._id, services: [t.demo.services.haircut], start: at(time),
  customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode, now: new Date(),
})
const tokenFor = (b) => createManageToken({ bookingId: b._id, version: b.manageTokenVersion, expiresAt: new Date(b.end.getTime() + DAY_MS) })
const manage = (b, action, body) => call(`${t.base}/manage/${typeof b === 'string' ? b : tokenFor(b)}${action ? `/${action}` : ''}`,
  action ? { method: 'POST', body: body ?? {} } : {})
const plus = (hhmm, seconds) => vi.setSystemTime(new Date(at(hhmm).getTime() + seconds * 1000))
const NONE = { payAtSalon: false, confirm: false, cancel: false, rebook: false, refund: false }

describe('GET /api/manage/:token — can flags (server decides)', () => {
  it('held: payAtSalon only while the hold runs and the salon allows it', async () => {
    const b = await book('11:00', { paymentMode: 'full' }) // hold until 10:15
    let r = await manage(b)
    expect(r.status).toBe(200)
    expect(r.body.can).toEqual({ ...NONE, payAtSalon: true })

    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { 'settings.payAtSalonAllowed': false } })
    expect((await manage(b)).body.can).toEqual(NONE)

    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { 'settings.payAtSalonAllowed': true } })
    setNow('10:15') // hold over, job not run yet: still "held" in the DB
    expect((await manage(b)).body.can).toEqual(NONE)
  })

  it('booked: confirm until the start, cancel until the cutoff (start − 2 h)', async () => {
    const b = await book('12:30') // cutoff 10:30
    let r = await manage(b)
    expect(r.body.can).toEqual({ ...NONE, confirm: true, cancel: true })
    expect(r.body.cancelCutoff).toBe(at('10:30').toISOString())
    expect(Math.abs(Date.now() - Date.parse(r.body.now))).toBeLessThan(5000)

    setNow('10:30')
    expect((await manage(b)).body.can).toEqual({ ...NONE, confirm: true })
    setNow('12:30')
    expect((await manage(b)).body.can).toEqual(NONE)
  })

  it('cancelled or completed: nothing to do', async () => {
    const b = await book('12:30')
    for (const status of ['cancelled', 'completed', 'expired']) {
      await Booking.updateOne({ _id: b._id }, { $set: { status } })
      expect((await manage(b)).body.can).toEqual(NONE)
    }
  })
})

describe('GET /api/manage/:token — what C8 to C10 need besides the flags', () => {
  it('the services and the stylist, to look for other free times', async () => {
    const { booking } = (await manage(await book('12:30'))).body
    expect(booking.staffId).toBe(String(t.demo.staff.shreya._id))
    expect(booking.serviceIds).toEqual([String(t.demo.services.haircut._id)])
  })

  it('"Yes, I am coming" is remembered', async () => {
    const b = await book('12:30')
    expect((await manage(b)).body.confirmedByCustomer).toBe(false)
    expect((await manage(b, 'confirm')).body.confirmedByCustomer).toBe(true)
    expect((await manage(b)).body.confirmedByCustomer).toBe(true)
  })

  it('who cancelled; no refund line when nothing was paid', async () => {
    const b = await book('12:30')
    expect((await manage(b)).body.cancelledBy).toBeUndefined()
    await manage(b, 'cancel')
    const { body } = await manage(b)
    expect(body.cancelledBy).toBe('customer')
    expect(body).not.toHaveProperty('refund')
  })

  it('never the phone number or the email address: the link may be passed on', async () => {
    const b = await book('12:30')
    await Booking.updateOne({ _id: b._id }, { $set: { 'customer.email': 'priya@example.com' } })
    const text = JSON.stringify((await manage(b)).body)
    expect(text).not.toContain('9876543210')
    expect(text).not.toContain('priya@example.com')
  })
})

describe('POST /api/manage/:token/pay-at-salon (7)', () => {
  it('9 min 59 s into the hold: booked, pay at salon, blocks kept until a day after the visit', async () => {
    const b = await book('11:00', { paymentMode: 'full' }) // held at 10:05:00 → until 10:15:00
    plus('10:05', 599)

    const r = await manage(b, 'pay-at-salon')
    expect(r.status).toBe(200)
    expect(r.body.booking).toMatchObject({ status: 'booked', payment: { mode: 'at_salon', paidPaise: 0, dueAtSalonPaise: 50000 } })
    expect(r.body.booking.holdExpiresAt).toBeUndefined()
    expect(r.body.can).toEqual({ ...NONE, confirm: true }) // 11:00 is inside the 2 h cutoff already

    const db = await Booking.findById(b._id).lean()
    expect(db.history.at(-1)).toMatchObject({ status: 'booked', by: 'customer' })
    const blocks = await TimeBlock.find({ bookingId: b._id }).lean()
    expect(blocks).toHaveLength(3)
    for (const x of blocks) expect(x.expiresAt.getTime()).toBe(b.end.getTime() + DAY_MS)

    setNow('10:30') // the job must not expire it any more
    expect(await releaseExpiredHolds(new Date())).toBe(0)
  })

  it('10 min 1 s: 410 HOLD_EXPIRED (job not run yet, and after the job)', async () => {
    const b = await book('11:00', { paymentMode: 'full' })
    plus('10:05', 601)
    let r = await manage(b, 'pay-at-salon')
    expect(r.status).toBe(410)
    expect(r.body.error.code).toBe('HOLD_EXPIRED')
    expect((await Booking.findById(b._id).lean()).status).toBe('held')

    await releaseExpiredHolds(new Date())
    r = await manage(b, 'pay-at-salon')
    expect(r.status).toBe(410)
  })

  it('400 when the salon does not take pay at salon; 409 when not held', async () => {
    const held = await book('11:00', { paymentMode: 'full' })
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { 'settings.payAtSalonAllowed': false } })
    const r = await manage(held, 'pay-at-salon')
    expect(r.status).toBe(400)
    expect(r.body.error.details.fields).toEqual(['paymentMode'])
    expect((await Booking.findById(held._id).lean()).status).toBe('held')

    const booked = await book('15:00')
    const r2 = await manage(booked, 'pay-at-salon')
    expect(r2.status).toBe(409)
    expect(r2.body.error.code).toBe('INVALID_STATUS')
  })

  it('a hold whose blocks are already gone is not booked (blocks first, then status)', async () => {
    const b = await book('11:00', { paymentMode: 'full' })
    await TimeBlock.deleteOne({ bookingId: b._id, start: at('11:15') }) // e.g. given away after a clock skew
    const r = await manage(b, 'pay-at-salon')
    expect(r.status).toBe(410)
    expect((await Booking.findById(b._id).lean()).status).toBe('held')
  })
})

describe('POST /api/manage/:token/confirm (8)', () => {
  it('adds confirmed_by_customer once; a second tap is 200 without a second entry', async () => {
    const b = await book('12:30')
    const first = await manage(b, 'confirm')
    expect(first.status).toBe(200)
    expect(first.body.booking.status).toBe('booked')
    const again = await manage(b, 'confirm')
    expect(again.status).toBe(200)
    const h = (await Booking.findById(b._id).lean()).history
    expect(h.filter((x) => x.status === 'confirmed_by_customer')).toEqual([
      expect.objectContaining({ status: 'confirmed_by_customer', by: 'customer' }),
    ])
  })

  it('409 INVALID_STATUS once the start has passed, or when not booked', async () => {
    const b = await book('10:15')
    setNow('10:15')
    expect((await manage(b, 'confirm')).body.error.code).toBe('INVALID_STATUS')

    const held = await book('15:00', { paymentMode: 'full' })
    const r = await manage(held, 'confirm')
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('INVALID_STATUS')
  })
})

describe('POST /api/manage/:token/cancel (9)', () => {
  it('one minute before the cutoff: cancelled by customer, blocks freed', async () => {
    const b = await book('12:30') // cutoff 10:30
    setNow('10:29')
    const r = await manage(b, 'cancel')
    expect(r.status).toBe(200)
    expect(r.body.booking.status).toBe('cancelled')
    expect(r.body.refund).toBeUndefined() // nothing paid
    expect(r.body.can).toEqual(NONE)
    const db = await Booking.findById(b._id).lean()
    expect(db).toMatchObject({ status: 'cancelled', cancelledBy: 'customer' })
    expect(db.history.at(-1)).toMatchObject({ status: 'cancelled', by: 'customer' })
    expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(0)
  })

  it('one minute after the cutoff: 409 CUTOFF_PASSED, nothing changes', async () => {
    const b = await book('12:30')
    setNow('10:31')
    const r = await manage(b, 'cancel')
    expect(r.status).toBe(409)
    expect(r.body.error.code).toBe('CUTOFF_PASSED')
    expect((await Booking.findById(b._id).lean()).status).toBe('booked')
    expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(3)
  })

  it('paid advance → refund { pending: true, amountPaise }; cancelling twice → 409', async () => {
    const b = await book('15:00')
    await Booking.updateOne({ _id: b._id }, { $set: { 'payment.mode': 'advance', 'payment.paidPaise': 10000, 'payment.dueAtSalonPaise': 40000 } })
    const r = await manage(b, 'cancel')
    expect(r.status).toBe(200)
    expect(r.body.refund).toEqual({ pending: true, amountPaise: 10000 })
    const again = await manage(b, 'cancel')
    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('INVALID_STATUS')
  })
})

describe('links of other bookings', () => {
  it('404 on every endpoint for a bad, old or forged token; the other booking is untouched', async () => {
    const mine = await book('12:30')
    const theirs = await book('15:00', { paymentMode: 'full', staff: t.demo.staff.ravi })
    const [, mySig] = tokenFor(mine).split('.')
    const [theirPayload] = tokenFor(theirs).split('.')
    const old = tokenFor(mine)
    await Booking.updateOne({ _id: mine._id }, { $inc: { manageTokenVersion: 1 } }) // e.g. after a reschedule

    for (const token of ['not-a-token', `${theirPayload}.${mySig}`, old]) {
      expect((await manage(token)).status).toBe(404)
      for (const action of ['pay-at-salon', 'confirm', 'cancel', 'rebook', 'refund']) {
        const r = await manage(token, action)
        expect(r.status).toBe(404)
        expect(r.body.error.code).toBe('NOT_FOUND')
      }
    }
    expect((await Booking.findById(theirs._id).lean()).status).toBe('held')
    expect((await Booking.findById(mine._id).lean()).status).toBe('booked')
  })
})
