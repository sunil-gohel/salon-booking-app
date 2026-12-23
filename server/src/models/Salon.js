import mongoose from 'mongoose'
import { clockTime, localDate, paise, weekday } from './shared.js'

// One salon and its rules (docs/06 §3.2). Used by C2, O2, O9, O10.
const openingHoursSchema = new mongoose.Schema(
  { day: weekday, open: clockTime, close: clockTime, closed: { type: Boolean, default: false } },
  { _id: false },
)

const salonSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    address: { line: String, area: String, city: String },
    phone: String,
    timezone: { type: String, default: 'Asia/Kolkata' },
    openingHours: [openingHoursSchema],
    closedDates: [localDate],
    settings: {
      cancellationHours: { type: Number, default: 2, min: 0 },
      bookingWindowDays: { type: Number, default: 14, min: 1 },
      advance: {
        enabled: { type: Boolean, default: false },
        amountPaise: { ...paise, default: 0 },
      },
      payAtSalonAllowed: { type: Boolean, default: true },
      dailySummaryEmail: { type: Boolean, default: true },
    },
    photos: {
      type: [String],
      validate: { validator: (list) => list.length <= 3, message: 'Max 3 photos' },
    },
    lastSummaryDate: { ...localDate, required: false }, // salon-local day of the last summary email: one per day
    isDemo: Boolean, // the one salon everybody may try (services/demoSalon.js): no emails, some settings locked
    demoDate: { ...localDate, required: false }, // the day its bookings were written for
    isLive: { type: Boolean, default: false }, // link works only after onboarding
  },
  { timestamps: true },
)

export const Salon = mongoose.model('Salon', salonSchema)
