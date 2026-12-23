// What the demo salon looks like: the data of the Figma screens, always written for "today".
// Only plain data and small functions here; services/demoSalon.js puts it into the database.
import mongoose from 'mongoose'
import { addDays, toMinutes, zonedToUtc } from '../lib/time.js'

const TZ = 'Asia/Kolkata'
const every = (fn) => [0, 1, 2, 3, 4, 5, 6].map(fn)

// Fixed ids, so links to the demo salon and running logins survive the nightly reset.
const id = (kind, n) => new mongoose.Types.ObjectId(`de${kind}${String(n).padStart(20, '0')}`)
export const SALON_ID = id('01', 1)
export const OWNER_ID = id('02', 1)

// Numbers that start with 5 belong to nobody in India: "Call" on the demo must not ring at a stranger's phone.
const phone = (n) => `+9155555${String(n).padStart(5, '0')}`

export const demoSalon = (today) => ({
  name: 'Glow Unisex Salon',
  slug: 'glow-unisex',
  address: { line: '12 Shivranjani Cross Road', area: 'Satellite', city: 'Ahmedabad' },
  phone: phone(12345),
  timezone: TZ,
  // Open every day: whoever looks at the demo on a Sunday should see a working salon too.
  openingHours: every((day) => ({ day, open: '09:00', close: '21:00', closed: false })),
  closedDates: [addDays(today, 9)],
  settings: { cancellationHours: 2, bookingWindowDays: 14, advance: { enabled: true, amountPaise: 20000 }, payAtSalonAllowed: true, dailySummaryEmail: true },
  photos: [],
})

export const demoOwner = {
  name: 'Demo owner',
  email: 'owner@demo.invalid', // .invalid can never receive an email
  passwordHash: '!', // not a bcrypt hash, so no password fits: the only way in is POST /api/auth/demo
}

const SERVICES = {
  haircutBlowDry: ['Haircut & blow dry', 'Hair', 45, 71900],
  hairSpa: ['Hair spa', 'Hair', 60, 90000],
  beard: ['Beard trim', 'Hair', 15, 15000],
  haircut: ['Haircut', 'Hair', 30, 20000],
  keratin: ['Keratin treatment', 'Hair', 180, 350000, false], // hidden online
  facial: ['Clean-up facial', 'Skin & massage', 40, 49900],
  massage: ['Head massage', 'Skin & massage', 20, 29900],
}
export const demoServices = () => Object.values(SERVICES).map(([name, category, durationMin, pricePaise, isActive = true], i) => (
  { _id: id('03', i + 1), salonId: SALON_ID, name, category, durationMin, pricePaise, isActive, sortOrder: i + 1 }
))
const serviceId = (key) => id('03', Object.keys(SERVICES).indexOf(key) + 1)

const STAFF = {
  shreya: { name: 'Shreya', role: 'Hair & colour', hours: ['10:00', '20:00'], pause: ['14:00', '15:00'], does: ['haircutBlowDry', 'hairSpa', 'haircut', 'keratin'] },
  ravi: { name: 'Ravi', role: 'Hair & beard', hours: ['09:00', '21:00'], pause: ['15:00', '16:00'], does: ['haircutBlowDry', 'beard', 'haircut'], leaveIn: 5 },
  neha: { name: 'Neha', role: 'Skin & nails', hours: ['10:00', '18:00'], pause: ['13:00', '14:00'], does: ['facial', 'massage'] },
}
const staffId = (key) => id('04', Object.keys(STAFF).indexOf(key) + 1)
export const demoStaff = (today) => Object.entries(STAFF).map(([key, { name, role, hours, pause, does, leaveIn }], i) => ({
  _id: staffId(key), salonId: SALON_ID, name, role, serviceIds: does.map(serviceId),
  weeklyHours: every((day) => ({ day, start: hours[0], end: hours[1] })),
  breaks: every((day) => ({ day, start: pause[0], end: pause[1] })),
  leaves: leaveIn ? [{ date: addDays(today, leaveIn), reason: 'Family function' }] : [],
  isActive: true, sortOrder: i + 1,
}))

// [day from today, start, stylist, customer, services, payment mode, more]
// `came` / `sat`: when the customer arrived / sat down, if not the usual 20 min before / 5 min after the start.
const VISITS = [
  [-3, '11:00', 'shreya', 'Priya Shah', ['haircutBlowDry'], 'advance'],
  [-2, '10:30', 'ravi', 'Rahul D.', ['haircut', 'beard'], 'at_salon'],
  [-2, '16:00', 'neha', 'Neel K.', ['facial'], 'full', { end: 'no_show' }],
  [-1, '12:00', 'ravi', 'Vikram S.', ['haircut'], 'at_salon'],
  [-1, '17:00', 'shreya', 'Meera K.', ['hairSpa'], 'full'],

  [0, '09:30', 'ravi', 'Rahul D.', ['haircut'], 'at_salon'],
  [0, '10:00', 'neha', 'Tara J.', ['facial'], 'at_salon', { end: 'no_show' }], // her time went to the walk-in
  [0, '10:00', 'ravi', 'Anjali M.', ['haircut', 'beard'], 'full'],
  [0, '10:15', 'neha', 'Walk-in', ['facial'], 'at_salon', { walkIn: true, came: '10:15', sat: '10:15' }],
  [0, '10:30', 'shreya', 'Priya Shah', ['haircutBlowDry', 'hairSpa'], 'advance', { came: '10:28', sat: '10:50' }],
  [0, '11:30', 'ravi', 'Vikram S.', ['haircut'], 'at_salon'],
  [0, '12:00', 'neha', 'Neel K.', ['massage', 'facial'], 'advance'],
  [0, '12:30', 'ravi', 'Arjun P.', ['haircutBlowDry'], 'advance'],
  [0, '13:00', 'shreya', 'Meera K.', ['hairSpa'], 'at_salon'],
  [0, '14:15', 'ravi', 'Dev T.', ['haircutBlowDry'], 'at_salon', { sat: '14:15' }],
  [0, '15:00', 'shreya', 'Sana R.', ['haircutBlowDry'], 'advance'],
  [0, '15:45', 'neha', 'Pooja S.', ['facial'], 'full'],
  [0, '16:30', 'ravi', 'Karan V.', ['haircut', 'beard'], 'full', { sat: '16:30' }],
  [0, '17:00', 'shreya', 'Isha D.', ['haircutBlowDry', 'hairSpa'], 'advance'],
  [0, '18:15', 'ravi', 'Nikhil B.', ['haircutBlowDry'], 'at_salon'],
  [0, '19:00', 'shreya', 'Kavya N.', ['hairSpa'], 'full'],
  [0, '19:30', 'ravi', 'Manav R.', ['haircut', 'beard'], 'advance'],
  [0, '20:15', 'ravi', 'Omar J.', ['haircut'], 'at_salon'],
  [0, '20:45', 'ravi', 'Yash P.', ['beard'], 'at_salon'],

  [1, '11:30', 'ravi', 'Vikram S.', ['haircutBlowDry'], 'at_salon'],
  [1, '12:00', 'shreya', 'Ritu A.', ['hairSpa'], 'advance'],
  [1, '16:15', 'neha', 'Tanvi G.', ['facial', 'massage'], 'full'],
  [1, '17:30', 'ravi', 'Rahul D.', ['beard'], 'full', { end: 'cancelled' }],
  [2, '10:30', 'shreya', 'Anjali M.', ['haircutBlowDry'], 'advance'],
  [2, '18:00', 'ravi', 'Dev T.', ['haircut'], 'at_salon'],
  [3, '11:00', 'neha', 'Pooja S.', ['facial'], 'at_salon'],
  [3, '16:00', 'shreya', 'Sana R.', ['haircutBlowDry', 'hairSpa'], 'full'],
  [4, '12:00', 'ravi', 'Arjun P.', ['haircut', 'beard'], 'advance'],
  [6, '15:30', 'shreya', 'Kavya N.', ['haircutBlowDry'], 'at_salon'],
]
const PEOPLE = [...new Set(VISITS.map((v) => v[3]))]

// Between these two somebody waits or sits in a chair all the time. Earlier and later the demo shows
// one of them, so the dashboard is never empty, also at night.
export const SCENE = [toMinutes('10:40'), toMinutes('19:55')]
export const sceneMinutes = (minutes) => Math.min(Math.max(minutes, SCENE[0]), SCENE[1])

/** The steps of one visit until this minute of the day: [status, minute]. The last one is its status. */
function stepsUntil(minute, { start, end, came = start - 20, sat = start + 5, finish }) {
  const all = finish === 'no_show' ? [['no_show', start + 10]]
    : [['waiting', came], ['in_chair', sat], ['completed', end + 5]].filter(([s]) => !(s === 'waiting' && came === sat))
  return all.filter(([, at]) => at <= minute)
}

/**
 * All bookings with their payments, as they stand at this minute of today.
 * @returns {{ booking: object, payment: object|null }[]}
 */
export function demoVisits(today, minutes) {
  const now = sceneMinutes(minutes)
  return VISITS.map(([dayOffset, clock, stylist, name, keys, mode, { end: finish, came, sat, walkIn = false } = {}], i) => {
    const date = addDays(today, dayOffset)
    const at = (minute) => zonedToUtc(date, minute, TZ)
    const items = keys.map((key) => ({ serviceId: serviceId(key), name: SERVICES[key][0], durationMin: SERVICES[key][2], pricePaise: SERVICES[key][3] }))
    const totalPaise = items.reduce((sum, x) => sum + x.pricePaise, 0)
    const start = toMinutes(clock)
    const end = start + items.reduce((sum, x) => sum + x.durationMin, 0)
    const cancelled = finish === 'cancelled'
    const paidPaise = mode === 'at_salon' ? 0 : mode === 'full' ? totalPaise : Math.min(20000, totalPaise)
    const until = dayOffset < 0 ? Infinity : dayOffset > 0 ? -Infinity : now
    const steps = cancelled ? [] : stepsUntil(until, { start, end, finish, came: came && toMinutes(came), sat: sat && toMinutes(sat) })
    const bookedAt = walkIn ? at(start) : zonedToUtc(addDays(date, -7), start, TZ)
    // by: 'system' = nobody has touched it yet (see services/demoSalon.js)
    const history = [{ status: 'booked', at: bookedAt, by: 'system' }, ...steps.map(([status, minute]) => ({ status, at: at(minute), by: 'system' }))]
    if (cancelled) history.push({ status: 'cancelled', at: zonedToUtc(addDays(today, -1), toMinutes('18:00'), TZ), by: 'system' })
    const booking = {
      _id: id('05', i + 1), salonId: SALON_ID, staffId: staffId(stylist), source: walkIn ? 'walk_in' : 'online',
      customer: { name, ...(!walkIn && { phone: phone(PEOPLE.indexOf(name) + 1) }) },
      items, start: at(start), end: at(end), totalPaise,
      payment: { mode, paidPaise, dueAtSalonPaise: totalPaise - paidPaise },
      cancellationHours: 2, status: history.at(-1).status, history,
      ...(cancelled && { cancelledBy: 'customer' }),
    }
    const payment = paidPaise ? {
      salonId: SALON_ID, bookingId: booking._id, amountPaise: paidPaise,
      razorpayOrderId: `order_demo_salon_${i + 1}`, razorpayPaymentId: `pay_demo_salon_${i + 1}`,
      status: cancelled ? 'refunded' : 'captured',
      ...(cancelled && { refundStatus: 'processed', refundAttempts: 1, refundId: `rfnd_demo_salon_${i + 1}` }),
    } : null
    return { booking, payment, today: dayOffset === 0 }
  })
}
