// Books a time and, for an online payment, opens the checkout. Used by C7 and by "Hold … again" on C8.
import { api } from './api.js'
import { endAttempt, startAttempt } from './attempt.js'
import { loadCheckout } from './checkout.js'
import { rememberOwnTime } from './customer.js'

/** The same visit has the same key, so a lost answer is found again (attempt.js). */
export const visitKey = (slug, serviceIds, staffId, date, time) => [slug, serviceIds, staffId, date, time].join('|')

/**
 * @param {string} visit  from visitKey()
 * @param {{ start: string, staffId: string, time: string }} slot  from the availability API
 * @param {{ name: string, phone: string, email?: string }} customer
 * @param {'advance'|'full'|'at_salon'} mode
 * @param {boolean} demo  the server runs without Razorpay
 * @param {(order: object) => Promise<string>} openCheckout  from useCheckout()
 * @returns {Promise<{ token: string, state: object }>} where to go: /m/:token, with what C8 and C9 want to know
 */
export async function bookAndPay({ salon, visit, serviceIds, slot, date, customer, mode, demo, openCheckout }) {
  const online = mode !== 'at_salon'
  // First the popup's script: without it a booking would only block the time for 10 minutes.
  if (online && !demo) {
    await loadCheckout().catch(() => { throw Object.assign(new Error("Online payment isn't available right now."), { code: 'PAYMENT_UNAVAILABLE' }) })
  }
  const { key } = startAttempt(visit, slot)
  const { manageToken, razorpay, holdMinutes } = await api.post('/bookings', {
    salonSlug: salon.slug,
    serviceIds,
    staffId: slot.staffId, // the stylist the page names, also for "Any"
    start: slot.start,
    customer,
    paymentMode: mode,
  }, { headers: { 'Idempotency-Key': key } })
  rememberOwnTime(salon.slug, date, slot.time)
  // The hold exists now, so whatever happens to the popup, C8 is the right place.
  // The attempt stays open meanwhile: after a reload the next tap opens the same order again.
  // An order although it is "Pay at salon" = a lost online attempt: the time is held, C8 finishes it.
  const outcome = razorpay && online
    ? await openCheckout({ razorpay, salonName: salon.name, mode, customer, seconds: Math.floor(holdMinutes * 60) }).catch(() => 'cancelled')
    : undefined
  endAttempt()
  return { token: manageToken, state: { customer, ...(razorpay && { razorpay }), ...(outcome && { outcome }) } }
}
