// npm run seed — puts the demo salon into the database from MONGODB_URI (dev only).
import mongoose from 'mongoose'
import { connectDB } from '../src/db.js'
import { Salon, Service, Staff } from '../src/models/index.js'
import { seedDemoSalon } from '../src/seed/demoSalon.js'

await connectDB(process.env.MONGODB_URI)
const old = await Salon.findOne({ slug: 'glow-studio' })
if (old) {
  await Promise.all([Service.deleteMany({ salonId: old._id }), Staff.deleteMany({ salonId: old._id }), old.deleteOne()])
}
const { salon } = await seedDemoSalon()
console.log(`Seeded ${salon.name} → /api/salons/${salon.slug}`)
await mongoose.disconnect()
