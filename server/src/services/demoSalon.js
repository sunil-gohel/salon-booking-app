// The demo salon that everybody shares (DEMO_MODE=true). Only documents of this one salon are ever
// written or deleted here. What it contains: seed/glowUnisex.js.
import { Booking, Owner, Payment, Salon, Service, Staff, TimeBlock, BLOCK_MS } from '../models/index.js'
import { ApiError } from '../lib/errors.js'
import { utcToZoned } from '../lib/time.js'
import { OWNER_ID, SALON_ID, demoOwner, demoSalon, demoServices, demoStaff, demoVisits } from '../seed/glowUnisex.js'
import { confirmedBlockExpiry } from './bookings.js'
import { setupGaps } from './setup.js'

export const isDemoMode = () => process.env.DEMO_MODE === 'true'

/** For everything that would change the demo for all the others who look at it. */
export const demoLocked = () => new ApiError(403, 'DEMO_LOCKED', 'Everybody shares the demo salon, so this cannot be changed here.')

const inSalon = (now) => utcToZoned(now, 'Asia/Kolkata')

async function writeAll(now) {
  const { date, minutes } = inSalon(now)
  // Not live while it is rebuilt: nobody books a time that is about to be filled. If this stops half-way,
  // the missing demoDate makes the next login start again.
  await Salon.updateOne({ _id: SALON_ID }, { $set: { isLive: false }, $unset: { demoDate: 1 } })
  const staffIds = await Staff.distinct('_id', { salonId: SALON_ID })
  await TimeBlock.deleteMany({ staffId: { $in: staffIds } })
  await Promise.all([Booking, Payment, Service, Staff].map((Model) => Model.deleteMany({ salonId: SALON_ID })))

  const visits = demoVisits(date, minutes)
  const blocks = visits
    .filter(({ booking }) => booking.end > now && !['cancelled', 'no_show', 'completed'].includes(booking.status))
    .flatMap(({ booking: b }) => Array.from({ length: Math.ceil((b.end - b.start) / BLOCK_MS) }, (_, i) => (
      { staffId: b.staffId, bookingId: b._id, start: new Date(b.start.getTime() + i * BLOCK_MS), expiresAt: confirmedBlockExpiry(b.end) }
    )))
  await Promise.all([
    Service.insertMany(demoServices()),
    Staff.insertMany(demoStaff(date)),
    Booking.insertMany(visits.map((v) => v.booking)),
    Payment.insertMany(visits.map((v) => v.payment).filter(Boolean)),
    TimeBlock.insertMany(blocks),
  ])
  // tokenVersion stays, so whoever is looking around at night stays logged in.
  await Owner.updateOne(
    { _id: OWNER_ID },
    { $set: { ...demoOwner, salonId: SALON_ID, isDemo: true, failedLogins: 0 }, $unset: { lockedUntil: 1, resetTokenHash: 1, resetExpiresAt: 1, phone: 1 } },
    { upsert: true },
  )
  await Salon.replaceOne({ _id: SALON_ID }, { ...demoSalon(date), isDemo: true, demoDate: date, isLive: true }, { upsert: true })
}

// Two at once would delete each other's work. One free server = one process, so a variable is enough.
let running = null
/** The demo salon as new. The ids of the salon, its owner, services and stylists stay. */
export function resetDemo(now = new Date()) {
  running ??= writeAll(now).finally(() => { running = null })
  return running
}

/** Moves today's visits on to this time of the day: arrived, in the chair, done. Not those a visitor has touched. */
async function moveOn(now) {
  const { date, minutes } = inSalon(now)
  await Booking.bulkWrite(demoVisits(date, minutes).filter((v) => v.today).map(({ booking: b }) => ({
    updateOne: {
      filter: { _id: b._id, salonId: SALON_ID, 'history.by': { $nin: ['salon', 'customer'] } },
      update: { $set: { status: b.status, history: b.history } },
    },
  })))
}

/** Before a demo login and when the server starts: there, of today, and able to take bookings. */
export async function readyDemo(now = new Date()) {
  await running?.catch(() => {}) // it failed: the check below starts it again
  const salon = await Salon.findById(SALON_ID).lean()
  const good = salon?.isLive && salon.demoDate === inSalon(now).date && !(await setupGaps(salon)).length
  await (good ? moveOn(now) : resetDemo(now))
  return { owner: await Owner.findById(OWNER_ID).lean(), salon: await Salon.findById(SALON_ID).lean() }
}
