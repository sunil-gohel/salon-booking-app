// Customer "manage booking" link (docs/08 §2.2, §3.6): endpoints 6–9. No login:
// the signed manage token is the key, and it opens exactly one booking.
import { Router } from 'express'
import mongoose from 'mongoose'
import { Booking, Salon, Staff, TimeBlock } from '../models/index.js'
import { ApiError, badRequest, notFound } from '../lib/errors.js'
import { readManageToken } from '../lib/manageToken.js'
import { publicBooking } from '../services/bookings.js'
import { confirmHold } from '../services/holds.js'

const HOUR_MS = 3600 * 1000

// Bad signature, old version (link replaced), unknown booking: all the same 404,
// so a stranger learns nothing about which bookings exist.
async function loadManaged(req) {
  const t = readManageToken(req.params.token)
  const booking = t && mongoose.isValidObjectId(t.bookingId) ? await Booking.findById(t.bookingId) : null
  if (!booking || booking.manageTokenVersion !== t.version) throw notFound('This booking link is not valid')
  const salon = await Salon.findById(booking.salonId, { name: 1, slug: 1, phone: 1, address: 1, settings: 1 }).lean()
  return { booking, salon }
}

export const cancelCutoff = (booking, salon) => new Date(booking.start.getTime() - salon.settings.cancellationHours * HOUR_MS)
const holdRunning = (b, now) => b.status === 'held' && b.holdExpiresAt > now

// What the customer may do right now. The client only shows buttons from this
// (one primary action, as in the wireframes) and never decides on its own.
export function canDo(booking, salon, now) {
  return {
    payAtSalon: holdRunning(booking, now) && Boolean(salon.settings.payAtSalonAllowed),
    confirm: booking.status === 'booked' && booking.start > now,
    cancel: booking.status === 'booked' && now < cancelCutoff(booking, salon),
    rebook: false, // late payment flows: step 5b
    refund: false,
  }
}

async function view(booking, salon, now) {
  const staff = await Staff.findById(booking.staffId, { name: 1 }).lean()
  return {
    booking: publicBooking(booking, staff?.name),
    salon: { name: salon.name, slug: salon.slug, phone: salon.phone, address: salon.address, cancellationHours: salon.settings.cancellationHours },
    can: canDo(booking, salon, now),
    cancelCutoff: cancelCutoff(booking, salon),
  }
}

const invalidStatus = (message) => new ApiError(409, 'INVALID_STATUS', message)

export function manageRouter() {
  const router = Router()

  // 6. C8 polling, C9, C10
  router.get('/:token', async (req, res) => {
    const { booking, salon } = await loadManaged(req)
    res.json(await view(booking, salon, new Date()))
  })

  // 7. C8 failed / cancelled payment → "Pay at salon instead" while the hold runs
  router.post('/:token/pay-at-salon', async (req, res) => {
    const now = new Date()
    const { booking, salon } = await loadManaged(req)
    if (booking.status === 'expired' || (booking.status === 'held' && !holdRunning(booking, now))) {
      throw new ApiError(410, 'HOLD_EXPIRED', 'Your 10 minutes are over. Please pick the time again.')
    }
    if (booking.status !== 'held') throw invalidStatus('This booking is not waiting for payment')
    if (!salon.settings.payAtSalonAllowed) throw badRequest('This salon does not take pay at salon', ['paymentMode'])

    // Atomic on { status: 'held' }: if the payment webhook confirms it in the same moment, only one wins.
    const updated = await confirmHold(booking, { set: { 'payment.mode': 'at_salon' }, by: 'customer', now })
    if (!updated) {
      const fresh = await Booking.findById(booking._id).lean()
      if (fresh.status === 'booked') throw invalidStatus('This booking is already confirmed')
      throw new ApiError(410, 'HOLD_EXPIRED', 'Your 10 minutes are over. Please pick the time again.')
    }
    // TODO step 6: confirmation email + socket 'booking.created'
    res.json(await view(updated, salon, now))
  })

  // 8. C10 / reminder email "Yes, I'm coming". A second tap changes nothing but still answers 200.
  router.post('/:token/confirm', async (req, res) => {
    const now = new Date()
    const { booking, salon } = await loadManaged(req)
    if (booking.status !== 'booked' || booking.start <= now) throw invalidStatus('This booking cannot be confirmed now')
    // $ne inside the filter: two quick taps can never add two entries
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'booked', 'history.status': { $ne: 'confirmed_by_customer' } },
      { $push: { history: { status: 'confirmed_by_customer', at: now, by: 'customer' } } },
      { returnDocument: 'after' },
    )
    res.json(await view(updated ?? booking, salon, now))
  })

  // 9. C10 cancel, only before the cutoff (start − cancellationHours)
  router.post('/:token/cancel', async (req, res) => {
    const now = new Date()
    const { booking, salon } = await loadManaged(req)
    if (booking.status !== 'booked') throw invalidStatus('Only a booked visit can be cancelled')
    if (now >= cancelCutoff(booking, salon)) {
      throw new ApiError(409, 'CUTOFF_PASSED', `Cancelling is possible until ${salon.settings.cancellationHours} h before. Please call the salon.`)
    }
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'booked' },
      { $set: { status: 'cancelled', cancelledBy: 'customer' }, $push: { history: { status: 'cancelled', at: now, by: 'customer' } } },
      { returnDocument: 'after' },
    )
    if (!updated) throw invalidStatus('This booking changed meanwhile. Please refresh.')
    await TimeBlock.deleteMany({ bookingId: updated._id }) // bookable again at once

    const paid = updated.payment.paidPaise
    // TODO step 5b: start the Razorpay refund of the advance.
    // TODO step 6: email + socket 'booking.updated'
    res.json({ ...(await view(updated, salon, now)), ...(paid > 0 && { refund: { pending: true, amountPaise: paid } }) })
  })

  return router
}
