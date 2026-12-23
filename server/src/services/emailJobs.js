// The two scheduled emails (docs/08 §2.7). Both claim first, with an atomic update, and send
// after that: cron services sometimes call twice, and nobody should get the same email twice.
// If the email fails, the claim is given back, so the next run tries again.
import { Booking, Owner, Salon, Staff } from '../models/index.js'
import { clientUrl } from '../lib/clientUrl.js'
import { addDays, utcToZoned, zonedToUtc } from '../lib/time.js'
import { sendBookingEmail } from './bookingEmails.js'
import { DAY_STATUSES } from './bookingViews.js'
import { sendEmail } from './email.js'
import { dailySummary } from './emailTemplates.js'

const DAY_MS = 24 * 60 * 60 * 1000

const tryOrFalse = async (label, fn) => {
  try {
    return await fn()
  } catch (err) {
    console.error(`${label} failed: ${err.message}`)
    return false
  }
}

// When it became "booked" (a re-booked late payment counts from the rebook, not from the first try).
const bookedAt = (b) => b.history.filter((h) => h.status === 'booked').at(-1)?.at ?? b.createdAt

// Hourly: the ONE reminder, in the last 24 hours before the visit. Whoever booked less than
// 24 hours ahead has just had the confirmation, so no reminder for them.
export async function sendReminders(now = new Date()) {
  const due = await Booking.find({
    status: 'booked',
    start: { $gt: now, $lte: new Date(now.getTime() + DAY_MS) },
    reminderSentAt: null, // missing
    'customer.email': { $nin: [null, ''] },
  }).lean()

  let sent = 0
  for (const b of due) {
    if (b.start - bookedAt(b) < DAY_MS) continue
    // Same start too: the owner may have moved the visit since the list was read.
    const claimed = await Booking.findOneAndUpdate(
      { _id: b._id, status: 'booked', start: b.start, reminderSentAt: null },
      { $set: { reminderSentAt: now } },
      { returnDocument: 'after' },
    )
    if (!claimed) continue
    if (await tryOrFalse(`Reminder for booking ${b._id}`, () => sendBookingEmail('reminder', claimed))) sent += 1
    else await Booking.updateOne({ _id: b._id }, { $unset: { reminderSentAt: 1 } })
  }
  return sent
}

// 8 am IST: today's visits for the owner of every live salon that wants it (O9 toggle).
export async function sendDailySummaries(now = new Date()) {
  const salons = await Salon.find({ isLive: true, isDemo: { $ne: true }, 'settings.dailySummaryEmail': true }).lean()
  let sent = 0
  for (const salon of salons) {
    const today = utcToZoned(now, salon.timezone).date
    const owner = await Owner.findOne({ salonId: salon._id }, { email: 1, name: 1 }).lean()
    if (!owner) continue
    const claimed = await Salon.findOneAndUpdate({ _id: salon._id, lastSummaryDate: { $ne: today } }, { $set: { lastSummaryDate: today } })
    if (!claimed) continue
    const ok = await tryOrFalse(`Summary for salon ${salon._id}`, async () => {
      const [bookings, staff] = await Promise.all([
        Booking.find({
          salonId: salon._id,
          status: { $in: DAY_STATUSES },
          start: { $gte: zonedToUtc(today, 0, salon.timezone), $lt: zonedToUtc(addDays(today, 1), 0, salon.timezone) },
        }).sort({ start: 1, _id: 1 }).lean(),
        Staff.find({ salonId: salon._id }, { name: 1 }).lean(),
      ])
      const message = dailySummary({
        salon, owner, bookings, today,
        staffNames: new Map(staff.map((s) => [String(s._id), s.name])),
        todayLink: `${clientUrl()}/owner`,
      })
      return sendEmail({ ...message, to: owner.email, idempotencyKey: `summary/${salon._id}/${today}` })
    })
    if (ok) sent += 1
    else await Salon.updateOne({ _id: salon._id, lastSummaryDate: today }, { $unset: { lastSummaryDate: 1 } })
  }
  return sent
}
