import mongoose from 'mongoose'

// 15 minutes of one stylist's time that is taken (docs/06 §3.6).
// This collection is the double-booking guard.
export const BLOCK_MS = 15 * 60 * 1000

const timeBlockSchema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    start: {
      type: Date,
      required: true,
      // Must sit on :00 / :15 / :30 / :45. IST is UTC+5:30, so a 15-min
      // boundary in UTC is also one in salon time.
      validate: {
        validator: (date) => date.getTime() % BLOCK_MS === 0,
        message: 'Block start must be on a 15-minute boundary',
      },
    },
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    expiresAt: { type: Date, required: true }, // hold end, or visit end + 1 day once confirmed
  },
  { timestamps: false }, // tiny documents: no createdAt/updatedAt needed
)

// The guard: one stylist cannot have the same 15 minutes twice.
// A second insert fails with a duplicate-key error (code 11000) → API answers 409.
timeBlockSchema.index({ staffId: 1, start: 1 }, { unique: true })

// MongoDB deletes a block by itself once expiresAt has passed (checked about
// every 60 s), so abandoned holds free up even if the release job is late.
timeBlockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const TimeBlock = mongoose.model('TimeBlock', timeBlockSchema)
