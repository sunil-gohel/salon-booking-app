// Free cancellation: until so many hours before the visit. The rule of the day it was booked counts, not today's (O9).
const HOUR_MS = 3600 * 1000

/** Bookings from before this field have none: PATCH /owner/salon gives them the old rule before it saves a new one. */
export const cancellationHoursOf = (booking, salon) => booking.cancellationHours ?? salon.settings.cancellationHours
export const cancelCutoff = (booking, salon) => new Date(booking.start.getTime() - cancellationHoursOf(booking, salon) * HOUR_MS)
