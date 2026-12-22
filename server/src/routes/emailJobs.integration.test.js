import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Booking, Owner, Salon } from '../models/index.js'
import { createBooking } from '../services/bookings.js'
import { emailsSettled, outbox } from '../services/email.js'
import { sendReminders } from '../services/emailJobs.js'
import { MONDAY, at, call, setNow, useTestApp } from '../test/harness.js'

// POST /jobs/send-reminders (hourly) and /jobs/daily-summary (8 am IST), docs/08 §2.7.
const t = useTestApp()
const SUNDAY = '2026-12-20'
const SATURDAY = '2026-12-19'
const job = (name) => call(`${t.origin}/jobs/${name}`, { method: 'POST', headers: { 'x-jobs-secret': 'jobs-secret-for-tests' } })
const book = (time, { date = MONDAY, demo = t.demo, email = 'priya@example.com', staff = demo.staff.shreya, name = 'Priya Shah', ...more } = {}) => createBooking({
  salon: demo.salon, staffId: staff._id, services: [demo.services.haircut], start: at(time, date),
  customer: { name, phone: '+919876543210', ...(email && { email }) }, paymentMode: 'at_salon', now: new Date(), ...more,
})
const mails = () => outbox.splice(0)
const failingResend = () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubEnv('EMAIL_TRANSPORT', 'resend') // no RESEND_API_KEY: every send fails without a network call
  vi.stubEnv('RESEND_API_KEY', '')
}

describe('POST /jobs/send-reminders', () => {
  it('one reminder in the last 24 hours, with a manage link; the second run sends 0', async () => {
    setNow('09:00', SATURDAY)
    const b = await book('15:00')
    setNow('14:59', SUNDAY) // 24 h 1 min before
    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
    setNow('15:00', SUNDAY)
    const r = await job('send-reminders')
    expect([r.status, r.body]).toEqual([200, { sent: 1 }])
    const [m] = mails()
    expect(m).toMatchObject({ to: 'priya@example.com', subject: 'Reminder: Glow Studio, Mon 21 Dec, 3:00 pm' })
    const token = m.text.match(/http:\/\/localhost:5180\/m\/(\S+)/)[1]
    expect((await call(`${t.base}/manage/${token}`)).body.can).toMatchObject({ confirm: true, cancel: true })
    expect((await Booking.findById(b._id).lean()).reminderSentAt).toEqual(at('15:00', SUNDAY))

    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
    setNow('09:00', MONDAY)
    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
    expect(mails()).toEqual([])
  })

  it('two runs at the same moment, or one with an old list, still send one email', async () => {
    setNow('09:00', SATURDAY)
    const b = await book('15:00')
    setNow('16:00', SUNDAY)
    const stale = await Booking.find({ _id: b._id }).lean()
    const both = await Promise.all([job('send-reminders'), job('send-reminders')])
    expect(both.map((r) => r.body.sent).sort()).toEqual([0, 1])
    vi.spyOn(Booking, 'find').mockReturnValueOnce({ lean: async () => stale })
    expect(await sendReminders(new Date())).toBe(0)
    expect(mails()).toHaveLength(1)
  })

  it('a booking cancelled after the list was read gets no reminder', async () => {
    setNow('09:00', SATURDAY)
    const b = await book('15:00')
    setNow('16:00', SUNDAY)
    const stale = await Booking.find({ _id: b._id }).lean()
    await Booking.updateOne({ _id: b._id }, { $set: { status: 'cancelled' } })
    vi.spyOn(Booking, 'find').mockReturnValueOnce({ lean: async () => stale })
    expect(await sendReminders(new Date())).toBe(0)
    expect(mails()).toEqual([])
  })

  it('booked less than 24 hours ahead: no reminder; exactly 24 hours: yes', async () => {
    setNow('15:00', SUNDAY)
    await book('14:45', { name: 'Late' })
    await book('16:00', { name: 'Early' })
    await book('15:30', { name: 'Exact', staff: t.demo.staff.ravi })
    await Booking.updateOne({ 'customer.name': 'Exact' }, { $set: { start: at('15:00') } })
    setNow('08:00', MONDAY)
    expect((await job('send-reminders')).body).toEqual({ sent: 2 })
    expect(mails().map((m) => m.text.match(/Hi (\w+)/)[1]).sort()).toEqual(['Early', 'Exact'])
  })

  it('counts from when it was BOOKED: created earlier but re-booked yesterday evening → no reminder', async () => {
    setNow('09:00', SATURDAY)
    const b = await book('15:00')
    await Booking.updateOne({ _id: b._id }, { $push: { history: { status: 'booked', at: at('20:00', SUNDAY), by: 'customer' } } })
    setNow('08:00', MONDAY)
    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
  })

  it('only booked visits still ahead, with an email address', async () => {
    setNow('09:00', SATURDAY)
    await book('10:00') // over when the job runs
    await book('15:00', { email: null })
    for (const [time, status] of [['11:00', 'cancelled'], ['12:00', 'waiting'], ['16:00', 'held'], ['17:00', 'completed']]) {
      const b = await book(time)
      await Booking.updateOne({ _id: b._id }, { $set: { status } })
    }
    setNow('10:30', MONDAY)
    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
    expect(mails()).toEqual([])
  })

  it('a failed email is not counted and goes out on the next run', async () => {
    setNow('09:00', SATURDAY)
    await book('15:00')
    setNow('16:00', SUNDAY)
    failingResend()
    expect((await job('send-reminders')).body).toEqual({ sent: 0 })
    vi.unstubAllEnvs()
    setNow('17:00', SUNDAY)
    expect((await job('send-reminders')).body).toEqual({ sent: 1 })
  })
})

describe('POST /jobs/daily-summary', () => {
  beforeEach(() => Owner.deleteMany({})) // each test brings its own owners

  const makeOwner = (demo, email) => Owner.create({ name: 'Asha', email, passwordHash: 'x', salonId: demo.salon._id })

  it("today's visits to the owner of each live salon that wants it, once per day", async () => {
    await makeOwner(t.demo, 'asha@glow.test')
    await makeOwner(t.other, 'other@salon.test')
    setNow('09:00', SATURDAY)
    await book('15:00', { name: 'Second <b>' })
    await book('10:00', { name: 'First' })
    const gone = await book('11:00', { name: 'Gone' })
    await Booking.updateOne({ _id: gone._id }, { $set: { status: 'cancelled' } })
    await book('11:00', { name: 'Tomorrow', date: '2026-12-23' })
    await book('12:00', { name: 'Elsewhere', demo: t.other })
    setNow('08:00', MONDAY)

    const r = await job('daily-summary')
    expect([r.status, r.body]).toEqual([200, { sent: 2 }])
    const all = mails()
    const mine = all.find((m) => m.to === 'asha@glow.test')
    expect(mine.subject).toBe('Glow Studio: 2 visits on Mon 21 Dec')
    expect(mine.text.indexOf('First')).toBeLessThan(mine.text.indexOf('Second')) // by time
    expect(mine.text).toContain('10:00 First, Haircut with Shreya, to pay ₹500')
    expect(mine.text).toMatch(/http:\/\/localhost:5180\/owner$/m) // the client's O3 route
    expect(mine.html).toContain('Second &lt;b&gt;')
    expect(mine.text).not.toMatch(/Gone|Tomorrow|Elsewhere/)
    expect(all.find((m) => m.to === 'other@salon.test').text).toContain('Elsewhere')

    expect((await job('daily-summary')).body).toEqual({ sent: 0 })
    setNow('20:00', MONDAY)
    expect((await job('daily-summary')).body).toEqual({ sent: 0 })
    setNow('08:00', '2026-12-22')
    expect((await job('daily-summary')).body).toEqual({ sent: 2 }) // a new day
  })

  it('not for salons that switched it off, are not live, or have no owner', async () => {
    await makeOwner(t.demo, 'asha@glow.test')
    setNow('08:00', MONDAY)
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { 'settings.dailySummaryEmail': false } })
    expect((await job('daily-summary')).body).toEqual({ sent: 0 }) // t.other has no owner
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { 'settings.dailySummaryEmail': true, isLive: false } })
    expect((await job('daily-summary')).body).toEqual({ sent: 0 })
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { isLive: true } })
    expect((await job('daily-summary')).body).toEqual({ sent: 1 })
    expect(mails()[0].text).toContain('No visits booked yet')
  })

  it('"today" is the salon\'s own date; two runs at once send one', async () => {
    await makeOwner(t.demo, 'asha@glow.test')
    await Salon.updateOne({ _id: t.demo.salon._id }, { $set: { timezone: 'America/New_York' } })
    setNow('08:00', MONDAY) // still Sunday evening in New York
    const both = await Promise.all([job('daily-summary'), job('daily-summary')])
    expect(both.map((r) => r.body.sent).sort()).toEqual([0, 1])
    expect((await Salon.findById(t.demo.salon._id).lean()).lastSummaryDate).toBe(SUNDAY)
    expect(mails()[0].subject).toContain('Sun 20 Dec')
  })

  it('a failed email is tried again on the next run', async () => {
    await makeOwner(t.demo, 'asha@glow.test')
    setNow('08:00', MONDAY)
    failingResend()
    expect((await job('daily-summary')).body).toEqual({ sent: 0 })
    vi.unstubAllEnvs()
    expect((await job('daily-summary')).body).toEqual({ sent: 1 })
    await emailsSettled()
  })
})
