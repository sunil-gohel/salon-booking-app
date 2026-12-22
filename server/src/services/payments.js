// Razorpay webhook handling (docs/08 §3.5). The booking is confirmed ONLY from here
// (or "pay at salon"), never from the browser: the browser can be faked, a signed webhook cannot.
import crypto from 'node:crypto'
import { ApiError, badRequest } from '../lib/errors.js'
import { Booking, Payment, TimeBlock } from '../models/index.js'
import { SlotTakenError, claimBlocks, confirmedBlockExpiry } from './bookings.js'
import { emailConfirmed, emailLatePayment } from './bookingEmails.js'
import { bookingConfirmed, bookingUpdated } from './events.js'
import { confirmHold } from './holds.js'

// Razorpay signs the exact raw body: hex HMAC-SHA256 with the webhook secret.
export const signWebhook = (rawBody, secret = process.env.RAZORPAY_WEBHOOK_SECRET) => crypto.createHmac('sha256', secret).update(rawBody).digest('hex')

// Constant-time compare, and a length check first (timingSafeEqual needs equal lengths).
export function validWebhookSignature(rawBody, signature, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  if (!secret || typeof signature !== 'string' || !Buffer.isBuffer(rawBody)) return false
  const expected = Buffer.from(signWebhook(rawBody, secret))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

/** Every webhook comes in here: from Razorpay over HTTP, and in demo mode from services/demoPayments.js. */
export async function receiveWebhook(rawBody, signature, now = new Date()) {
  if (!validWebhookSignature(rawBody, signature)) throw new ApiError(400, 'INVALID_SIGNATURE', 'Webhook signature does not match')
  let event
  try {
    event = JSON.parse(rawBody.toString('utf8'))
  } catch {
    throw badRequest('Body must be valid JSON')
  }
  await handleWebhook(event, now)
}

export async function handleWebhook(event, now = new Date()) {
  const payment = event?.payload?.payment?.entity
  const refund = event?.payload?.refund?.entity
  switch (event?.event) {
    case 'payment.captured': return paymentCaptured(payment, now)
    case 'payment.failed':
      // The hold keeps running: C8 offers "try again" or "pay at salon".
      await Payment.updateOne({ razorpayOrderId: payment?.order_id, razorpayPaymentId: { $exists: false } }, { $set: { status: 'failed' } })
      return
    case 'refund.processed':
      await Payment.updateOne(
        { razorpayPaymentId: refund?.payment_id },
        { $set: { status: 'refunded', refundStatus: 'processed', refundId: refund?.id } },
      )
      return
    default: // other events are not subscribed; answering 200 stops Razorpay retrying
  }
}

async function paymentCaptured(entity, now) {
  if (!entity?.order_id || !entity?.id) return
  // 1. Record the payment id ONCE. The filter { razorpayPaymentId: missing } plus the unique
  //    index make a repeated webhook (Razorpay retries) a no-op.
  let payment
  try {
    payment = await Payment.findOneAndUpdate(
      { razorpayOrderId: entity.order_id, razorpayPaymentId: { $exists: false } },
      { $set: { razorpayPaymentId: entity.id, status: 'captured' } },
      { returnDocument: 'after' },
    )
  } catch (err) {
    if (err?.code !== 11000) throw err
  }
  if (!payment) return // duplicate, or an order we do not know

  // 2. Never trust the amount blindly.
  if (entity.amount !== payment.amountPaise) {
    await Payment.updateOne({ _id: payment._id }, { $set: { amountMismatch: true } })
    console.error(`Payment ${entity.id}: amount ${entity.amount} ≠ order ${payment.amountPaise}; booking ${payment.bookingId} not confirmed`)
    return
  }

  const booking = await Booking.findById(payment.bookingId)
  if (!booking) return
  const paid = { 'payment.paidPaise': entity.amount, 'payment.dueAtSalonPaise': Math.max(booking.totalPaise - entity.amount, 0) }

  // 3a. Hold still running → booked (same race-safe path as "pay at salon").
  if (booking.status === 'held' && booking.holdExpiresAt > now) {
    const confirmed = await confirmHold(booking, { set: paid, by: 'system', now })
    if (confirmed) {
      emailConfirmed(confirmed)
      return bookingConfirmed(confirmed)
    }
  }
  const fresh = await Booking.findById(booking._id)

  // 3b. "Pay at salon" won the race a moment ago: keep the money on the booking, nothing else changes.
  if (fresh.status === 'booked') {
    const credited = await Booking.findOneAndUpdate({ _id: fresh._id, 'payment.paidPaise': 0 }, { $set: paid }, { returnDocument: 'after' })
    if (credited) await bookingUpdated(credited) // so the salon does not ask for the money again
    return
  }
  // 3c. Late payment (slow UPI): hold over → try to take the same time again.
  if (fresh.status === 'held' || fresh.status === 'expired') return lateCapture(fresh, payment, paid, now)
  // 3d. "Pay at salon" won and the visit is cancelled by now: the money goes back with the next
  // retry-refunds run. Any later status (in the chair, completed): the salon has to look at it.
  await Payment.updateOne({ _id: payment._id }, { $set: { refundStatus: fresh.status === 'cancelled' ? 'failed' : 'needs_attention' } })
  console.error(`Payment ${entity.id} captured for booking ${fresh._id} in status ${fresh.status}`)
}

async function lateCapture(booking, payment, paid, now) {
  const markLate = async () => {
    // Claim: only the call that marks the payment as late sends the email, so one per payment.
    const marked = await Payment.findOneAndUpdate({ _id: payment._id, lateAfterHold: { $ne: true } }, { $set: { lateAfterHold: true } })
    await Booking.updateOne( // the job may not have run yet
      { _id: booking._id, status: 'held' },
      { $set: { status: 'expired' }, $push: { history: { status: 'expired', at: now, by: 'system' } } },
    )
    if (marked) emailLatePayment(booking, payment, now)
  }
  if (booking.start <= now) return markLate()
  try {
    // claimBlocks first clears expired leftovers on these starts (also this booking's own old hold blocks)
    await claimBlocks(booking, confirmedBlockExpiry(booking.end), now)
  } catch (err) {
    if (err instanceof SlotTakenError) return markLate()
    throw err
  }
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, status: { $in: ['held', 'expired'] } },
    { $set: { ...paid, status: 'booked' }, $unset: { holdExpiresAt: 1 }, $push: { history: { status: 'booked', at: now, by: 'system' } } },
    { returnDocument: 'after' },
  )
  if (!updated) {
    await TimeBlock.deleteMany({ bookingId: booking._id })
    return markLate()
  }
  emailConfirmed(updated)
  await bookingConfirmed(updated)
}

// The payment of a late capture (C8 · Paid after hold ended), refunded or not.
export const latePaymentOf = (bookingId) =>
  Payment.findOne({ bookingId, lateAfterHold: true, status: { $in: ['captured', 'refunded'] } })

// C8 · Paid after hold ended: what the customer may still choose.
// Rebook only while nothing is chosen; refund also again after a refund Razorpay refused.
export function lateOptions(booking, late) {
  const open = booking.status === 'expired' && Boolean(late) && late.status === 'captured'
  return {
    rebook: open && !late.lateChoice,
    refund: open && (!late.lateChoice || (late.lateChoice === 'refund' && late.refundStatus === 'failed')),
  }
}

/** The refund as the customer sees it. A refused one is tried again by the job, so it is still on its way. */
const refundView = ({ amountPaise, refundStatus }) => ({
  pending: refundStatus !== 'processed',
  amountPaise,
  ...(refundStatus === 'needs_attention' && { delayed: true }), // given up: the salon has to act
})

/** The money of a booking that did not take place: `refund`, or a `latePayment` nobody has used yet. */
export async function moneyBack(booking) {
  if (booking.status === 'cancelled') {
    const refunded = await Payment.findOne({ bookingId: booking._id, refundStatus: { $exists: true } }).lean()
    return refunded ? { refund: refundView(refunded) } : {}
  }
  const late = booking.status === 'expired' ? await latePaymentOf(booking._id).lean() : null
  if (!late) return {}
  return late.lateChoice === 'refund' ? { late, refund: refundView(late) } : { late, latePayment: { amountPaise: late.amountPaise } }
}

// Atomic claim of the choice: the first of rebook / refund wins, the other gets null.
// Refund may be claimed again (retry after a failed Razorpay call).
export const claimLateChoice = (payment, choice) => Payment.findOneAndUpdate(
  { _id: payment._id, status: 'captured', lateChoice: choice === 'refund' ? { $in: [null, 'refund'] } : { $exists: false } },
  { $set: { lateChoice: choice } },
  { returnDocument: 'after' },
)
export const releaseLateChoice = (payment) => Payment.updateOne({ _id: payment._id, lateChoice: 'rebook' }, { $unset: { lateChoice: 1 } })

export const MAX_REFUND_TRIES = 5
const RETRY_GAP_MS = 25 * 60 * 1000 // the job runs every 30 min; a double call must not burn a try
const RETRY_BATCH = 20 // a slow Razorpay must not keep the cron call open for minutes

/**
 * Starts a full refund through Razorpay, never twice for one payment.
 * The claim comes first: an atomic update to "pending" that only succeeds while no refund is
 * running, done or given up, so two taps (or a tap and the job) never create two refunds.
 * If Razorpay refuses, the booking change stays and refundStatus becomes "failed" for the
 * retry-refunds job, or "needs_attention" after MAX_REFUND_TRIES.
 * `retryBefore` (job only): claim only a failed refund whose last try is older than this;
 * returns null if there was nothing to claim.
 * `retry` (the owner's button): claim only a refund Razorpay refused, also one the job gave up on.
 * @returns {{ pending: true, amountPaise: number }} what the customer is told
 */
export async function startRefund(razorpay, payment, amountPaise = payment.amountPaise, { retryBefore, retry = false, now = new Date() } = {}) {
  const claimable = retry
    ? { refundStatus: { $in: ['failed', 'needs_attention'] } }
    : retryBefore
      ? { refundStatus: 'failed', refundTriedAt: { $not: { $gt: retryBefore } } } // $not: also "never tried"
      : { refundStatus: { $nin: ['pending', 'processed', 'needs_attention'] } }
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'captured', ...claimable },
    { $set: { refundStatus: 'pending', refundTriedAt: now }, $inc: { refundAttempts: 1 } },
    { returnDocument: 'after' },
  )
  if (!claimed) return retryBefore ? null : { pending: true, amountPaise } // already asked for
  try {
    const r = await razorpay.refund({ paymentId: claimed.razorpayPaymentId, amountPaise })
    await Payment.updateOne({ _id: claimed._id }, { $set: { refundId: r.id } })
  } catch (err) {
    // Only from "pending": after a timeout the refund.processed webhook may already be here.
    const refundStatus = claimed.refundAttempts >= MAX_REFUND_TRIES ? 'needs_attention' : 'failed'
    await Payment.updateOne({ _id: claimed._id, refundStatus: 'pending' }, { $set: { refundStatus } })
    console.error(`Refund of payment ${claimed.razorpayPaymentId} failed (try ${claimed.refundAttempts}): ${err.message}`)
  }
  return { pending: true, amountPaise }
}

// Job "retry-refunds", every 30 min → how many refunds were tried again.
export async function retryRefunds(razorpay, now = new Date()) {
  const retryBefore = new Date(now.getTime() - RETRY_GAP_MS)
  const due = await Payment.find({ status: 'captured', refundStatus: 'failed', refundTriedAt: { $not: { $gt: retryBefore } } })
    .sort({ refundTriedAt: 1 }).limit(RETRY_BATCH).lean()
  let retried = 0
  for (const p of due) if (await startRefund(razorpay, p, p.amountPaise, { retryBefore, now })) retried += 1
  return retried
}

// The owner's "Retry refund": what the refund looks like afterwards, or null if none was refused before.
// A tap that comes second (or while the job runs) claims nothing and just reads the result.
export async function retryRefundOf(razorpay, bookingId) {
  const payment = await Payment.findOne({ bookingId, refundStatus: { $exists: true } }).lean()
  if (!payment) return null
  await startRefund(razorpay, payment, payment.amountPaise, { retry: true })
  const { refundStatus: status, amountPaise } = await Payment.findById(payment._id).lean()
  return { status, amountPaise }
}

// Cancel (customer or salon): give back what was paid online.
export async function refundPaidBooking(razorpay, booking) {
  const amountPaise = booking.payment.paidPaise
  if (!(amountPaise > 0)) return null
  const payment = await Payment.findOne({ bookingId: booking._id, status: 'captured' })
  if (!payment) {
    console.error(`Booking ${booking._id} shows ${amountPaise} paise paid but has no captured payment`)
    return { pending: true, amountPaise }
  }
  return startRefund(razorpay, payment, amountPaise)
}
