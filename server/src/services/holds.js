// The 10-minute payment hold (CLAUDE.md product rule): ending it and confirming it.
import { Booking, TimeBlock, BLOCK_MS } from '../models/index.js'
import { confirmedBlockExpiry } from './bookings.js'

/**
 * Job "release-holds": every held booking whose hold has ended becomes "expired"
 * and its blocks are deleted, so the time is bookable again. One booking at a
 * time, each with an atomic update on { status: 'held' }: if the webhook or
 * "pay at salon" confirms it in the same moment, only one of them wins, and
 * blocks are deleted only for bookings this job really expired.
 * Running it twice does nothing extra (cron services retry).
 */
export async function releaseExpiredHolds(now = new Date()) {
  const due = await Booking.find({ status: 'held', holdExpiresAt: { $lte: now } }, { _id: 1 }).lean()
  let released = 0
  for (const { _id } of due) {
    const expired = await Booking.findOneAndUpdate(
      { _id, status: 'held', holdExpiresAt: { $lte: now } },
      { $set: { status: 'expired' }, $push: { history: { status: 'expired', at: now, by: 'system' } } },
    )
    if (!expired) continue
    await TimeBlock.deleteMany({ bookingId: _id })
    released += 1
  }
  return released
}

/**
 * Turns a RUNNING hold into "booked" (pay at salon, or the Razorpay webhook).
 * Order matters:
 * 1. First extend the hold's blocks to "visit end + 1 day", only those still
 *    valid (expiresAt > now). If not all of them are, the hold is over → null.
 * 2. Then flip the booking atomically on { status: 'held', holdExpiresAt > now }.
 * Doing 2 first would leave a tiny gap where the booking is "booked" but its
 * blocks still carry the hold's expiry, and claimBlocks would treat them as
 * leftovers and give the time away. If 2 loses (someone else confirmed it),
 * the extended blocks are still right; if the hold ended, the job deletes them.
 * @returns the updated booking, or null when the hold is not running any more
 *          or someone else changed the booking first.
 */
export async function confirmHold(booking, { set, by, now = new Date() }) {
  const expected = Math.ceil((booking.end - booking.start) / BLOCK_MS)
  const { matchedCount } = await TimeBlock.updateMany(
    { bookingId: booking._id, expiresAt: { $gt: now } },
    { $set: { expiresAt: confirmedBlockExpiry(booking.end) } },
  )
  if (matchedCount < expected) return null
  return Booking.findOneAndUpdate(
    { _id: booking._id, status: 'held', holdExpiresAt: { $gt: now } },
    { $set: { ...set, status: 'booked' }, $unset: { holdExpiresAt: 1 }, $push: { history: { status: 'booked', at: now, by } } },
    { returnDocument: 'after' },
  )
}
