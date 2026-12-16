import { describe, expect, it, vi } from 'vitest'
import { Booking, TimeBlock } from '../models/index.js'
import { createBooking } from '../services/bookings.js'
import { releaseExpiredHolds } from '../services/holds.js'
import { MONDAY, at, call, setNow, useTestApp } from '../test/harness.js'

// Scheduled jobs (docs/08 §2.7). cron-job.org calls them with the X-Jobs-Secret header.
const t = useTestApp()
const job = (name, secret = 'jobs-secret-for-tests') =>
  call(`${t.origin}/jobs/${name}`, { method: 'POST', headers: secret === null ? {} : { 'x-jobs-secret': secret } })

// An online booking: "held" for 10 minutes from the fake "now".
const hold = (time, staff = t.demo.staff.shreya) => createBooking({
  salon: t.demo.salon, staffId: staff._id, services: [t.demo.services.haircut], start: at(time),
  customer: { name: 'Priya Shah', phone: '+919876543210' }, paymentMode: 'full', now: new Date(),
})
const freeTimes = async (staff = t.demo.staff.shreya) => {
  const r = await call(`${t.base}/salons/glow-studio/availability?date=${MONDAY}&serviceIds=${t.demo.services.haircut._id}&staffId=${staff._id}`)
  return r.body.groups.flatMap((g) => g.slots.map((s) => s.time))
}

describe('jobs secret', () => {
  it('403 FORBIDDEN without the header or with a wrong secret (same length too)', async () => {
    for (const secret of [null, '', 'wrong', 'jobs-secret-for-testX']) {
      const r = await job('release-holds', secret)
      expect(r.status).toBe(403)
      expect(r.body.error.code).toBe('FORBIDDEN')
    }
  })

  it('reminders and daily summary are not built yet: 501 (after the secret check)', async () => {
    expect((await job('send-reminders', null)).status).toBe(403)
    for (const name of ['send-reminders', 'daily-summary']) {
      const r = await job(name)
      expect(r.status).toBe(501)
      expect(r.body.error.code).toBe('NOT_IMPLEMENTED')
    }
  })
})

describe('POST /jobs/release-holds', () => {
  it('expires ended holds once (idempotent), frees their blocks, keeps running holds', async () => {
    const ended = await hold('11:00') // hold until 10:15
    setNow('10:08')
    const running = await hold('15:00', t.demo.staff.ravi) // hold until 10:18
    setNow('10:16')

    const first = await job('release-holds')
    expect(first.status).toBe(200)
    expect(first.body).toEqual({ released: 1 })

    const e = await Booking.findById(ended._id).lean()
    expect(e.status).toBe('expired')
    expect(e.history.at(-1)).toMatchObject({ status: 'expired', by: 'system' })
    expect(await TimeBlock.countDocuments({ bookingId: ended._id })).toBe(0)
    expect((await Booking.findById(running._id).lean()).status).toBe('held')
    expect(await TimeBlock.countDocuments({ bookingId: running._id })).toBe(3)

    const second = await job('release-holds')
    expect(second.body).toEqual({ released: 0 })
    expect((await Booking.findById(ended._id).lean()).history.filter((h) => h.status === 'expired')).toHaveLength(1)
  })

  it('after the job the slot is back in public availability', async () => {
    await hold('11:00')
    setNow('10:20')
    // Block the TTL path: blocks stay in the DB with a future expiry, so only the job can free them.
    await TimeBlock.updateMany({}, { $set: { expiresAt: at('23:00') } })
    expect(await freeTimes()).not.toContain('11:00')

    expect((await job('release-holds')).body).toEqual({ released: 1 })
    expect(await freeTimes()).toContain('11:00')
  })

  it('does not touch bookings that are not held (booked, already expired)', async () => {
    const b = await hold('11:00')
    await Booking.updateOne({ _id: b._id }, { $set: { status: 'booked' } })
    setNow('10:30')
    expect((await job('release-holds')).body).toEqual({ released: 0 })
    expect((await Booking.findById(b._id).lean()).status).toBe('booked')
    expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(3)
  })

  // Race: the job read the list, then "pay at salon" confirmed one booking before the job's update.
  it('race: a booking confirmed between the job\'s read and its update is left alone', async () => {
    const b = await hold('11:00')
    setNow('10:16')
    await Booking.updateOne({ _id: b._id }, { $set: { status: 'booked' } }) // confirmed meanwhile
    vi.spyOn(Booking, 'find').mockReturnValueOnce({ lean: async () => [{ _id: b._id }] }) // the stale list

    expect(await releaseExpiredHolds(new Date())).toBe(0)
    expect((await Booking.findById(b._id).lean()).status).toBe('booked')
    expect(await TimeBlock.countDocuments({ bookingId: b._id })).toBe(3)
  })
})
