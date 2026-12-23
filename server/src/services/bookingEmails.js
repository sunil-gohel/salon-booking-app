// The customer emails: confirmed, reminder, moved, cancelled, and late payment (paid after the hold ended).
// At most one of each per booking (docs/05 §7), because what they belong to can happen only once;
// "moved" is one per move.
import { Salon, Staff } from '../models/index.js'
import { clientUrl } from '../lib/clientUrl.js'
import { manageTokenFor } from '../lib/manageToken.js'
import { inBackground, sendEmail } from './email.js'
import * as templates from './emailTemplates.js'

// → true when sent. No email address (optional in C7, walk-ins) → nothing to do.
export async function sendBookingEmail(kind, booking, { refund, payment, from, now } = {}) {
  if (!booking.customer.email) return false
  const otherStylist = from && String(from.staffId) !== String(booking.staffId)
  const [salon, staff, oldStaff] = await Promise.all([
    Salon.findById(booking.salonId).lean(),
    Staff.findById(booking.staffId, { name: 1 }).lean(),
    otherStylist ? Staff.findById(from.staffId, { name: 1 }).lean() : null,
  ])
  if (salon.isDemo) return false // strangers try it out: nobody gets an email because of that
  const message = templates[kind]({
    booking, salon, staffName: staff?.name, refund, payment, now,
    oldStart: from?.start, oldStaffName: oldStaff?.name,
    manageLink: `${clientUrl()}/m/${manageTokenFor(booking, now)}`,
    bookLink: `${clientUrl()}/s/${salon.slug}`,
  })
  // The number of the move, from the history: the same for a retry, another one for the next move.
  const moves = booking.history.filter((h) => h.status === 'moved').length
  const idempotencyKey = `${kind}/${payment?._id ?? booking._id}${kind === 'moved' ? `/${moves}` : ''}`
  return sendEmail({ ...message, to: booking.customer.email, idempotencyKey })
}

export const emailConfirmed = (booking) => inBackground(sendBookingEmail('confirmed', booking))
/** @param {{ start: Date, staffId: any }} from  where the visit was before */
export const emailMoved = (booking, from) => inBackground(sendBookingEmail('moved', booking, { from }))
export const emailCancelled = (booking, refund) => inBackground(sendBookingEmail('cancelled', booking, { refund }))
export const emailLatePayment = (booking, payment, now) => inBackground(sendBookingEmail('latePayment', booking, { payment, now }))
