// Every live event for the owner dashboard leaves from here (docs/08 §4).
// Routes call these functions and never touch Socket.io. Live updates are extra
// (O3 also polls), so a problem here is logged and never fails the request.
import { Salon } from '../models/index.js'
import { utcToZoned } from '../lib/time.js'
import { cardView } from './bookingViews.js'

let io = null // set once by attachSocket(); stays null in scripts and unit tests
export const setIo = (server) => { io = server }
export const salonRoom = (salonId) => `salon:${salonId}`
export const ownerRoom = (ownerId) => `owner:${ownerId}`

// "Log out everywhere": an open connection would otherwise keep getting events.
export const disconnectOwner = (ownerId) => { io?.in(ownerRoom(ownerId)).disconnectSockets(true) }

async function emit(event, booking, salon, payload) {
  if (!io) return
  try {
    const tz = salon?.timezone ?? (await Salon.findById(booking.salonId, { timezone: 1 }).lean()).timezone
    const place = { staffId: String(booking.staffId), date: utcToZoned(booking.start, tz).date } // which column, which day
    io.to(salonRoom(booking.salonId)).emit(event, { ...payload(booking, tz), ...place })
  } catch (err) {
    console.error(`Event ${event} for booking ${booking._id} not sent: ${err.message}`)
  }
}

// A booking the owner has not seen before: pay at salon, walk-in.
export const bookingCreated = (booking, salon) => emit('booking.created', booking, salon, cardView)

// Status change, move, cancel, or a payment recorded on a booked visit.
export const bookingUpdated = (booking, salon) => emit('booking.updated', booking, salon, (b, tz) => {
  const { id, status, time, end, paidPaise, dueAtSalonPaise } = cardView(b, tz)
  return { id, status, time, end, paidPaise, dueAtSalonPaise }
})

// A hold (or a late payment) became "booked". Holds are hidden from the owner, so this
// is a new card first, then the status change.
export async function bookingConfirmed(booking, salon) {
  await bookingCreated(booking, salon)
  await bookingUpdated(booking, salon)
}
