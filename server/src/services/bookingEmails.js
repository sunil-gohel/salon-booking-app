// The three customer emails: confirmed, reminder, cancelled. At most one of each per booking
// (docs/05 §7), because each status change they belong to can happen only once.
import { Salon, Staff } from '../models/index.js'
import { clientUrl } from '../lib/clientUrl.js'
import { manageTokenFor } from '../lib/manageToken.js'
import { inBackground, sendEmail } from './email.js'
import * as templates from './emailTemplates.js'

// → true when sent. No email address (optional in C7, walk-ins) → nothing to do.
export async function sendBookingEmail(kind, booking, { refund } = {}) {
  if (!booking.customer.email) return false
  const [salon, staff] = await Promise.all([
    Salon.findById(booking.salonId).lean(),
    Staff.findById(booking.staffId, { name: 1 }).lean(),
  ])
  const message = templates[kind]({
    booking, salon, staffName: staff?.name, refund,
    manageLink: `${clientUrl()}/m/${manageTokenFor(booking)}`,
    bookLink: `${clientUrl()}/s/${salon.slug}`,
  })
  return sendEmail({ ...message, to: booking.customer.email, idempotencyKey: `${kind}/${booking._id}` })
}

export const emailConfirmed = (booking) => inBackground(sendBookingEmail('confirmed', booking))
export const emailCancelled = (booking, refund) => inBackground(sendBookingEmail('cancelled', booking, { refund }))
