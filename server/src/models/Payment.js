import mongoose from 'mongoose'
import { paise } from './shared.js'

// One Razorpay order / payment / refund (docs/06 §3.7). Used by C7, C8, webhook.
const paymentSchema = new mongoose.Schema(
  {
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    salonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Salon', required: true },
    razorpayOrderId: { type: String, required: true, unique: true },
    // Unique + sparse: the same webhook arriving twice cannot create a second
    // payment, while orders without a payment yet (no field) are allowed.
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    amountPaise: { ...paise, required: true },
    status: {
      type: String,
      enum: ['created', 'captured', 'failed', 'refunded'],
      default: 'created',
    },
    refundId: String,
    // pending = asked Razorpay, processed = refund.processed webhook, failed = the retry-refunds job
    // tries (again), needs_attention = gave up after 5 tries, the owner sees it in O3
    refundStatus: { type: String, enum: ['pending', 'processed', 'failed', 'needs_attention'] },
    refundAttempts: { type: Number, default: 0 }, // calls to Razorpay so far, the first one included
    refundTriedAt: Date,
    lateAfterHold: { type: Boolean, default: false }, // C8 · Paid after hold ended
    // The customer's one choice for a late payment, claimed atomically so rebook and refund can't both win.
    lateChoice: { type: String, enum: ['rebook', 'refund'] },
    amountMismatch: { type: Boolean, default: false }, // captured amount ≠ order amount: a human must look
  },
  { timestamps: true },
)

paymentSchema.index({ refundStatus: 1, refundTriedAt: 1 }) // retry-refunds job, O3 count

export const Payment = mongoose.model('Payment', paymentSchema)
