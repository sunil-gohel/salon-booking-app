import mongoose from 'mongoose'
import { clockTime, localDate, weekday } from './shared.js'

// One stylist with working hours, breaks and leave (docs/06 §3.4).
// Used by C4, O8 and the slot engine.
const timeRangeSchema = new mongoose.Schema(
  { day: weekday, start: clockTime, end: clockTime },
  { _id: false },
)

const staffSchema = new mongoose.Schema(
  {
    salonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Salon', required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, trim: true },
    // Skills live on staff because the owner edits them per person (O8).
    serviceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
    weeklyHours: [timeRangeSchema],
    breaks: [timeRangeSchema],
    leaves: [new mongoose.Schema({ date: localDate, reason: String }, { _id: false })],
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 }, // last tie-break for "Any stylist"
  },
  { timestamps: true },
)

staffSchema.index({ salonId: 1, isActive: 1 })

export const Staff = mongoose.model('Staff', staffSchema, 'staff')
