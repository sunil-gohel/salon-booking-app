// Creating a booking and claiming its time blocks (docs/08 §3.4).
import { Booking, Payment, TimeBlock, BLOCK_MS } from '../models/index.js'
import { ApiError } from '../lib/errors.js'

export const HOLD_MS = 10 * 60 * 1000 // fixed 10-minute hold (CLAUDE.md product rule)
const DAY_MS = 24 * 60 * 60 * 1000

export class SlotTakenError extends Error {}

/**
 * Inserts one TimeBlock per 15 minutes of the visit. If any block is already
 * taken (E11000), removes the blocks THIS booking managed to insert before the
 * failure — insertMany stops at the first duplicate but does not roll back
 * (bug found in Phase 4 Step 2) — and throws SlotTakenError.
 *
 * First it deletes leftover blocks of an ended hold on exactly these starts:
 * MongoDB's TTL cleaner runs about once a minute, so for up to ~1 min the
 * unique index would refuse a time the slot engine already shows as free.
 * Only blocks with expiresAt <= now go; a hold that is still running is never
 * touched. The held booking's status is left alone (the release-holds job
 * turns it into "expired" in Step 5).
 */
export async function claimBlocks(booking, blockExpiresAt, now = new Date()) {
  const count = Math.ceil((booking.end - booking.start) / BLOCK_MS)
  const docs = Array.from({ length: count }, (_, i) => ({
    staffId: booking.staffId,
    start: new Date(booking.start.getTime() + i * BLOCK_MS),
    bookingId: booking._id,
    expiresAt: blockExpiresAt,
  }))
  await TimeBlock.deleteMany({
    staffId: booking.staffId,
    start: { $in: docs.map((d) => d.start) },
    expiresAt: { $lte: now },
  })
  try {
    await TimeBlock.insertMany(docs, { ordered: true })
  } catch (err) {
    await TimeBlock.deleteMany({ bookingId: booking._id })
    if (err?.code === 11000 || err?.writeErrors?.some?.((e) => e.code === 11000)) throw new SlotTakenError()
    throw err
  }
}

// Confirmed visits keep their blocks until a day after the end (then TTL cleans up).
export const confirmedBlockExpiry = (end) => new Date(end.getTime() + DAY_MS)

// Online payment → "held" for 10 min (blocks expire with the hold).
// Pay at salon → "booked" right away (blocks expire a day after the visit, storage stays small).
// Walk-ins (O5) pass source 'walk_in', their own status ('in_chair' for "now") and by 'salon'.
export async function createBooking({
  salon, staffId, services, start, customer, paymentMode, now = new Date(),
  source = 'online', status: wantedStatus, by = 'customer', idempotencyKey,
}) {
  const totalMin = services.reduce((t, s) => t + s.durationMin, 0)
  const totalPaise = services.reduce((t, s) => t + s.pricePaise, 0)
  const end = new Date(start.getTime() + totalMin * 60000)
  const online = paymentMode !== 'at_salon'
  const status = wantedStatus ?? (online ? 'held' : 'booked')
  const holdExpiresAt = status === 'held' ? new Date(now.getTime() + HOLD_MS) : undefined

  const booking = await Booking.create({
    salonId: salon._id,
    staffId,
    source,
    customer,
    items: services.map((s) => ({ serviceId: s._id, name: s.name, durationMin: s.durationMin, pricePaise: s.pricePaise })),
    start,
    end,
    totalPaise,
    payment: { mode: paymentMode, paidPaise: 0, dueAtSalonPaise: totalPaise },
    cancellationHours: salon.settings.cancellationHours,
    status,
    holdExpiresAt,
    idempotencyKey,
    history: [{ status, at: now, by }],
  })

  try {
    await claimBlocks(booking, holdExpiresAt ?? confirmedBlockExpiry(end), now)
  } catch (err) {
    await Booking.deleteOne({ _id: booking._id })
    throw err
  }
  return booking
}

const WAIT_MS = 200
const MAX_WAITS = 60 // 12 s: a little more than the 10 s Razorpay gets for creating an order

export const stillWorking = () => new ApiError(503, 'STILL_WORKING', 'Your booking is still being made. Please try again in a moment.')

/**
 * The booking an earlier request made with this key, or null. If that request is still running,
 * waits for it: until its blocks (and its Razorpay order) exist, it can still fail and be deleted.
 */
export async function bookingForKey(salonId, idempotencyKey) {
  for (let i = 0; i < MAX_WAITS; i += 1) {
    const booking = await Booking.findOne({ salonId, idempotencyKey })
    if (!booking || await isComplete(booking)) return booking
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS))
  }
  throw stillWorking()
}

async function isComplete(booking) {
  if (booking.status === 'held') return Boolean(await Payment.exists({ bookingId: booking._id }))
  if (booking.status !== 'booked') return true
  return await TimeBlock.countDocuments({ bookingId: booking._id }) >= Math.ceil((booking.end - booking.start) / BLOCK_MS)
}

export const isDuplicateKey = (err) => err?.code === 11000 && Boolean(err.keyPattern?.idempotencyKey)

// Done early or no-show: free the stylist from the next 15-minute mark on,
// so O3 / "Who's free now?" can give that time to a walk-in. Blocks already
// in use stay (10:20 → blocks from 10:30 are freed, 10:15 stays).
export async function releaseBlocksFrom(bookingId, now = new Date()) {
  const nextMark = new Date(Math.ceil(now.getTime() / BLOCK_MS) * BLOCK_MS)
  await TimeBlock.deleteMany({ bookingId, start: { $gte: nextMark } })
}

// What the customer is allowed to see (C7–C10). No internal fields.
export function publicBooking(b, staffName) {
  return {
    id: String(b._id),
    status: b.status,
    staffId: String(b.staffId),
    staffName,
    serviceIds: b.items.map((i) => String(i.serviceId)), // to look for other free times (C8, "Book again")
    customer: { name: b.customer.name },
    items: b.items.map(({ name, durationMin, pricePaise }) => ({ name, durationMin, pricePaise })),
    start: b.start,
    end: b.end,
    totalPaise: b.totalPaise,
    payment: b.payment,
    ...(b.holdExpiresAt && b.status === 'held' && { holdExpiresAt: b.holdExpiresAt }),
  }
}

export const assertAllowed = (cond, code, message, status = 400) => { if (!cond) throw new ApiError(status, code, message) }
