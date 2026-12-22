// Customer "manage booking" link (docs/08 §2.2, §3.6): endpoints 6–9. No login:
// the signed manage token is the key, and it opens exactly one booking.
import { Router } from 'express'
import mongoose from 'mongoose'
import { Booking, Salon, Staff, TimeBlock } from '../models/index.js'
import { ApiError, badRequest, notFound } from '../lib/errors.js'
import { linkWorks, manageTokenFor, readManageToken } from '../lib/manageToken.js'
import { addDays, utcToZoned } from '../lib/time.js'
import { SlotTakenError, claimBlocks, confirmedBlockExpiry, publicBooking } from '../services/bookings.js'
import { confirmHold } from '../services/holds.js'
import { claimLateChoice, lateOptions, latePaymentOf, moneyBack, refundPaidBooking, releaseLateChoice, startRefund } from '../services/payments.js'
import { loadStaff, loadTaken, slotTakenError } from '../services/availabilityData.js'
import { emailCancelled, emailConfirmed } from '../services/bookingEmails.js'
import { bookingConfirmed, bookingUpdated } from '../services/events.js'
import { dayAvailability } from '../slots/availability.js'

const HOUR_MS = 3600 * 1000

// Bad signature, old version (link replaced), too old, unknown booking: all the same 404,
// so a stranger learns nothing about which bookings exist.
async function loadManaged(req) {
  const t = readManageToken(req.params.token)
  const booking = t && mongoose.isValidObjectId(t.bookingId) ? await Booking.findById(t.bookingId) : null
  if (!booking || !linkWorks(t, booking)) throw notFound('This booking link is not valid')
  const salon = await Salon.findById(booking.salonId, { name: 1, slug: 1, phone: 1, address: 1, settings: 1, timezone: 1 }).lean()
  return { booking, salon }
}

export const cancelCutoff = (booking, salon) => new Date(booking.start.getTime() - salon.settings.cancellationHours * HOUR_MS)
const holdRunning = (b, now) => b.status === 'held' && b.holdExpiresAt > now

// What the customer may do right now. The client only shows buttons from this
// (one primary action, as in the wireframes) and never decides on its own.
// `late` = the payment captured after the hold ended (C8 · Paid after hold ended), if any.
export function canDo(booking, salon, now, late) {
  const lateCan = lateOptions(booking, late)
  return {
    payAtSalon: holdRunning(booking, now) && Boolean(salon.settings.payAtSalonAllowed),
    confirm: booking.status === 'booked' && booking.start > now,
    cancel: booking.status === 'booked' && now < cancelCutoff(booking, salon),
    rebook: lateCan.rebook,
    refund: lateCan.refund,
  }
}

async function view(booking, salon, now) {
  const [staff, { late, ...money }] = await Promise.all([
    Staff.findById(booking.staffId, { name: 1 }).lean(),
    moneyBack(booking),
  ])
  return {
    booking: publicBooking(booking, staff?.name),
    salon: { name: salon.name, slug: salon.slug, phone: salon.phone, address: salon.address, timezone: salon.timezone, cancellationHours: salon.settings.cancellationHours },
    can: canDo(booking, salon, now, late),
    cancelCutoff: cancelCutoff(booking, salon),
    confirmedByCustomer: booking.history.some((h) => h.status === 'confirmed_by_customer'),
    cancelledBy: booking.cancelledBy,
    ...money, // refund or latePayment, if there is one
    now, // the hold timer runs on this clock: the phone's may be wrong
  }
}

// Claims the customer's choice on the late payment (rebook OR refund, never both), else 409.
async function claimLate(booking, choice) {
  const late = booking.status === 'expired' ? await latePaymentOf(booking._id) : null
  const claimed = late && lateOptions(booking, late)[choice] ? await claimLateChoice(late, choice) : null
  if (!claimed) throw invalidStatus(`This payment cannot be used for a ${choice} now`)
  return claimed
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
    await bookingConfirmed(updated, salon)
    emailConfirmed(updated)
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
    await bookingUpdated(updated, salon) // before the refund: Razorpay can be slow

    // Paid advance goes back. If Razorpay refuses, the cancel still stands and the
    // payment is marked refundStatus "failed" so it can be retried.
    const refund = await refundPaidBooking(req.app.locals.razorpay, updated)
    emailCancelled(updated, refund)
    res.json({ ...(await view(updated, salon, now)), ...(refund && { refund }) })
  })

  // 10. C8 · Paid after hold ended → use the money for a new free start (same services, same price).
  router.post('/:token/rebook', async (req, res) => {
    const now = new Date()
    const body = req.body ?? {}
    const { booking, salon: shown } = await loadManaged(req)
    if (typeof body.start !== 'string' || Number.isNaN(Date.parse(body.start))) throw badRequest('Pick a new time', ['start'])
    const late = await claimLate(booking, 'rebook')
    try {
      res.json(await rebook({ body, booking, shown, late, now }))
    } catch (err) {
      await releaseLateChoice(late) // slot taken or bad input: refund stays possible
      throw err
    }
  })

  async function rebook({ body, booking, shown, late, now }) {
    // Same checks as a new booking (docs/07 rules 1–9, customer lead time and booking window).
    const salon = await Salon.findById(booking.salonId).lean()
    const staffList = await loadStaff(salon)
    const wanted = body.staffId && body.staffId !== 'any' ? String(body.staffId) : 'any'
    if (wanted !== 'any' && !staffList.some((s) => String(s._id) === wanted)) throw badRequest('Unknown stylist', ['staffId'])
    const serviceIds = booking.items.map((i) => String(i.serviceId))
    const totalMin = booking.items.reduce((t, i) => t + i.durationMin, 0)
    const start = new Date(body.start)
    const end = new Date(start.getTime() + totalMin * 60000)
    const local = utcToZoned(start, salon.timezone)
    const nowLocal = utcToZoned(now, salon.timezone)
    const lastDay = addDays(nowLocal.date, salon.settings.bookingWindowDays - 1)
    const check = async () => {
      if (local.date > lastDay) return { slots: [] }
      const takenFor = await loadTaken(salon, staffList, local.date, local.date, now)
      return dayAvailability({ salon, staffList, serviceIds, totalMin, date: local.date, now: nowLocal, taken: takenFor(local.date), staffId: wanted, lastStaffId: String(booking.staffId) })
    }
    const day = await check()
    const slot = day.slots.find((s) => s.minutes === local.minutes)
    if (!slot) throw slotTakenError(salon, staffList, local.date, day.slots, local.minutes)

    try {
      await claimBlocks({ _id: booking._id, staffId: slot.staffId, start, end }, confirmedBlockExpiry(end), now)
    } catch (err) {
      if (err instanceof SlotTakenError) throw slotTakenError(salon, staffList, local.date, (await check()).slots, local.minutes)
      throw err
    }
    // A refund tap cannot also win: lateChoice was claimed above. The { status: 'expired' }
    // filter still guards against any other change since we read the booking.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'expired' },
      {
        $set: {
          staffId: slot.staffId, start, end, status: 'booked',
          'payment.paidPaise': late.amountPaise, 'payment.dueAtSalonPaise': Math.max(booking.totalPaise - late.amountPaise, 0),
        },
        $push: { history: { status: 'booked', at: now, by: 'customer' } },
      },
      { returnDocument: 'after' },
    )
    if (!updated) {
      await TimeBlock.deleteMany({ bookingId: booking._id })
      throw invalidStatus('This booking changed meanwhile. Please refresh.')
    }
    await bookingConfirmed(updated, salon)
    emailConfirmed(updated)
    // The old link expired a day after the old visit: send one valid until a day after the new one.
    const manageToken = manageTokenFor(updated)
    return { ...(await view(updated, shown, now)), manageToken }
  }

  // 11. C8 · Paid after hold ended → one-tap full refund. Taps after the first change nothing.
  router.post('/:token/refund', async (req, res) => {
    const now = new Date()
    const { booking, salon } = await loadManaged(req)
    const late = booking.status === 'expired' ? await latePaymentOf(booking._id) : null
    if (!late) throw invalidStatus('There is no late payment to refund')
    // Already refunded or on its way: answer the same again, nothing new (idempotent).
    if (late.lateChoice === 'refund' && late.refundStatus !== 'failed') {
      return res.json({ ...(await view(booking, salon, now)), refund: { pending: true, amountPaise: late.amountPaise } })
    }
    const claimed = await claimLateChoice(late, 'refund')
    if (!claimed) throw invalidStatus('This payment was already used for a new booking')
    const refund = await startRefund(req.app.locals.razorpay, claimed) // its own claim: one Razorpay call
    res.json({ ...(await view(booking, salon, now)), refund })
  })

  return router
}
