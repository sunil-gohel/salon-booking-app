// npm run seed — puts the demo salon into the database from MONGODB_URI (dev only).
import mongoose from 'mongoose'
import { connectDB } from '../src/db.js'
import { Booking, Payment, Salon, Service, Staff, TimeBlock } from '../src/models/index.js'
import { seedDemoSalon } from '../src/seed/demoSalon.js'

await connectDB(process.env.MONGODB_URI)
const old = await Salon.findOne({ slug: 'glow-studio' })
if (old) {
  // Remove everything that belonged to the old demo salon, so no orphan bookings stay behind.
  const bookingIds = await Booking.find({ salonId: old._id }).distinct('_id')
  await Promise.all([
    TimeBlock.deleteMany({ bookingId: { $in: bookingIds } }),
    Payment.deleteMany({ bookingId: { $in: bookingIds } }),
  ])
  await Promise.all([
    Booking.deleteMany({ salonId: old._id }),
    Service.deleteMany({ salonId: old._id }),
    Staff.deleteMany({ salonId: old._id }),
    old.deleteOne(),
  ])
}
const { salon } = await seedDemoSalon()
console.log(`Seeded ${salon.name} → /api/salons/${salon.slug}`)
await mongoose.disconnect()
