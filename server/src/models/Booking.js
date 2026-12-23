import mongoose from 'mongoose'
import { paise } from './shared.js'

// One visit, online or walk-in (docs/06 §3.5). Used by C7–C10, O3–O6.

// docs/06 §4 lifecycle. `held` and `expired` are never shown to the owner.
export const BOOKING_STATUSES = [
  'held', 'expired', 'booked', 'waiting', 'in_chair', 'completed', 'cancelled', 'no_show',
]

// Snapshot of the service at booking time: later price changes don't touch it.
const itemSchema = new mongoose.Schema(
  {
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    name: { type: String, required: true },
    durationMin: { type: Number, required: true },
    pricePaise: { ...paise, required: true },
  },
  { _id: false },
)

const bookingSchema = new mongoose.Schema(
  {
    salonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Salon', required: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    source: { type: String, enum: ['online', 'walk_in'], required: true },
    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, trim: true }, // required online; optional for walk-ins (O5)
      email: { type: String, lowercase: true, trim: true },
    },
    items: {
      type: [itemSchema],
      validate: { validator: (list) => list.length > 0, message: 'Pick at least one service' },
    },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    totalPaise: { ...paise, required: true },
    payment: {
      mode: { type: String, enum: ['advance', 'full', 'at_salon'], required: true },
      paidPaise: { ...paise, default: 0 },
      dueAtSalonPaise: { ...paise, default: 0 },
    },
    cancellationHours: { type: Number, min: 0 }, // the salon's rule when it was booked: a later change does not touch it
    status: { type: String, enum: BOOKING_STATUSES, required: true },
    holdExpiresAt: Date, // only while status = "held"
    manageTokenVersion: { type: Number, default: 0 }, // bump = old manage links stop working
    reminderSentAt: Date, // exactly one reminder
    cancelledBy: { type: String, enum: ['customer', 'salon'] },
    cancelReason: String,
    // One per tap on "Pay" / "Confirm booking", made by the client: a retry finds the first booking again.
    // Whoever has it gets the manage link, so queries never return it.
    idempotencyKey: { type: String, select: false },
    history: [
      new mongoose.Schema(
        { status: String, at: { type: Date, default: Date.now }, by: String },
        { _id: false },
      ),
    ],
  },
  { timestamps: true },
)

// Online bookings need a phone so the salon can reach the customer.
bookingSchema.path('customer.phone').validate(function (phone) {
  return this.source !== 'online' || Boolean(phone)
}, 'Phone is required for online bookings')

bookingSchema.index({ salonId: 1, start: 1 }) // O3 Today, O6 by date
bookingSchema.index({ staffId: 1, start: 1 }) // stylist column, slot engine
bookingSchema.index({ salonId: 1, 'customer.phone': 1 }) // O6 search, "3rd visit"
bookingSchema.index({ status: 1, holdExpiresAt: 1 }) // release-holds job
bookingSchema.index({ status: 1, start: 1, reminderSentAt: 1 }) // reminder job
// Partial, not sparse: a compound sparse index also holds documents that have only the salonId,
// so the second booking without a key (every walk-in) would count as a duplicate.
bookingSchema.index({ salonId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } })

export const Booking = mongoose.model('Booking', bookingSchema)
