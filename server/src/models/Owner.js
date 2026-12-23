import mongoose from 'mongoose'

// A salon owner's login (docs/06 §3.1). Used by O1.
const ownerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true }, // bcrypt hash, never the password
    phone: String,
    salonId: { type: mongoose.Schema.Types.ObjectId, ref: 'Salon' },
    tokenVersion: { type: Number, default: 0 }, // bump = log out every device
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date, // "After 5 tries, wait 10 minutes"
    isDemo: Boolean, // the shared login of the demo salon: no password, no "log out everywhere"
    resetTokenHash: String, // "Forgot password": SHA-256 of the token in the email, never the token
    resetExpiresAt: Date,
  },
  { timestamps: true },
)

ownerSchema.index({ resetTokenHash: 1 }, { sparse: true }) // only owners who asked for a link

export const Owner = mongoose.model('Owner', ownerSchema)
