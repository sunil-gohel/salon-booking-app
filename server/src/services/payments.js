// Razorpay webhook handling (docs/08 §3.5). The booking is confirmed ONLY from here
// (or "pay at salon"), never from the browser: the browser can be faked, a signed webhook cannot.
import crypto from 'node:crypto'
import { Booking, Payment, TimeBlock } from '../models/index.js'
import { SlotTakenError, claimBlocks, confirmedBlockExpiry } from './bookings.js'
import { confirmHold } from './holds.js'

// Razorpay signs the exact raw body: hex HMAC-SHA256 with the webhook secret.
// Constant-time compare, and a length check first (timingSafeEqual needs equal lengths).
export function validWebhookSignature(rawBody, signature, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  if (!secret || typeof signature !== 'string' || !Buffer.isBuffer(rawBody)) return false
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(rawBody).digest('hex'))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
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
    if (await confirmHold(booking, { set: paid, by: 'system', now })) return
  }
  const fresh = await Booking.findById(booking._id)

  // 3b. "Pay at salon" won the race a moment ago: keep the money on the booking, nothing else changes.
  if (fresh.status === 'booked') {
    await Booking.updateOne({ _id: fresh._id, 'payment.paidPaise': 0 }, { $set: paid })
    return
  }
  // 3c. Late payment (slow UPI): hold over → try to take the same time again.
  if (fresh.status === 'held' || fresh.status === 'expired') return lateCapture(fresh, payment, paid, now)
  console.error(`Payment ${entity.id} captured for booking ${fresh._id} in status ${fresh.status}`) // TODO step 6: tell the owner
}

async function lateCapture(booking, payment, paid, now) {
  const markLate = async () => {
    await Payment.updateOne({ _id: payment._id }, { $set: { lateAfterHold: true } })
    await Booking.updateOne( // the job may not have run yet
      { _id: booking._id, status: 'held' },
      { $set: { status: 'expired' }, $push: { history: { status: 'expired', at: now, by: 'system' } } },
    )
    // TODO step 6: email with the link to C8 · Paid after hold ended (rebook / refund)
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
  )
  if (!updated) {
    await TimeBlock.deleteMany({ bookingId: booking._id })
    await markLate()
  }
}
