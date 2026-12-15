// Demo salon used by tests and `npm run seed` (docs/07 §4 worked example data).
// Glow Studio, Ahmedabad: open 10:00–20:00, closed Tuesday. Shreya works Mon 10–19 with lunch 13–14.
import { Salon, Service, Staff } from '../models/index.js'

const week = (fn) => [0, 1, 2, 3, 4, 5, 6].map(fn)

export async function seedDemoSalon({ slug = 'glow-studio' } = {}) {
  const salon = await Salon.create({
    name: 'Glow Studio',
    slug,
    address: { line: '12 CG Road', area: 'Navrangpura', city: 'Ahmedabad' },
    phone: '+919800000000',
    openingHours: week((day) => ({ day, open: '10:00', close: '20:00', closed: day === 2 })),
    settings: { cancellationHours: 2, bookingWindowDays: 14, advance: { enabled: true, amountPaise: 10000 }, payAtSalonAllowed: true },
    isLive: true,
  })
  const [haircut, colour, beard, facial] = await Service.create([
    { salonId: salon._id, name: 'Haircut', category: 'Hair', durationMin: 45, pricePaise: 50000, sortOrder: 1 },
    { salonId: salon._id, name: 'Hair colour', category: 'Hair', durationMin: 60, pricePaise: 150000, sortOrder: 2 },
    { salonId: salon._id, name: 'Beard trim', category: 'Grooming', durationMin: 15, pricePaise: 15000, sortOrder: 3 },
    { salonId: salon._id, name: 'Facial', category: 'Skin', durationMin: 60, pricePaise: 120000, sortOrder: 4, isActive: false },
  ])
  const workDays = [0, 1, 3, 4, 5, 6]
  const [shreya, ravi] = await Staff.create([
    {
      salonId: salon._id, name: 'Shreya', role: 'Senior stylist', sortOrder: 1,
      serviceIds: [haircut._id, colour._id],
      weeklyHours: workDays.map((day) => ({ day, start: '10:00', end: '19:00' })),
      breaks: workDays.map((day) => ({ day, start: '13:00', end: '14:00' })),
    },
    {
      salonId: salon._id, name: 'Ravi', role: 'Stylist', sortOrder: 2,
      serviceIds: [haircut._id, beard._id],
      weeklyHours: workDays.map((day) => ({ day, start: '12:00', end: '20:00' })),
    },
  ])
  return { salon, services: { haircut, colour, beard, facial }, staff: { shreya, ravi } }
}
