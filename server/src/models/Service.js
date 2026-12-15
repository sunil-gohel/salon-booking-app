import mongoose from 'mongoose'
import { paise } from './shared.js'

// One service with price and duration (docs/06 §3.3). Used by C2, C3, O7.
const serviceSchema = new mongoose.Schema(
  {
    salonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Salon', required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, trim: true },
    durationMin: { type: Number, required: true, min: 5, max: 480 },
    pricePaise: { ...paise, required: true },
    isActive: { type: Boolean, default: true }, // O7 "shown online"
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
)

serviceSchema.index({ salonId: 1, isActive: 1, sortOrder: 1 })

export const Service = mongoose.model('Service', serviceSchema)
