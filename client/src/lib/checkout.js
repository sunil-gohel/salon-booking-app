// Razorpay's payment popup. Their script is loaded only by C7: customers who just look around never download it.
const SRC = 'https://checkout.razorpay.com/v1/checkout.js'
const GIVE_UP_MS = 20_000 // a script that never answers must not keep the Pay button busy for ever
let loading = null

export const checkoutReady = () => typeof window.Razorpay === 'function'

/** Resolves when window.Razorpay is there. After a failure the next call tries again. */
export function loadCheckout() {
  if (checkoutReady()) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const timer = setTimeout(() => script.onerror(), GIVE_UP_MS)
    script.src = SRC
    script.async = true
    script.onload = () => { clearTimeout(timer); loading = null; resolve() }
    script.onerror = () => { clearTimeout(timer); loading = null; script.remove(); reject(new Error('checkout.js did not load')) }
    document.head.append(script)
  })
  return loading
}

/**
 * Opens Razorpay's popup for an order of our server and waits until it is closed.
 * @param {{ orderId: string, keyId: string, amountPaise: number }} razorpay  from POST /bookings
 * @param {{ name: string, phone: string, email?: string }} [customer]  fills in Razorpay's own form
 * @param {number} [seconds]  closes the popup when the hold ends
 * @returns {Promise<'paid'|'failed'|'cancelled'>} Only a hint for the words on C8:
 *   the booking is confirmed by the signed webhook, never by the browser.
 */
export async function openCheckout({ razorpay, salonName, customer, seconds }) {
  await loadCheckout()
  return new Promise((resolve) => {
    let closed = 'cancelled'
    const popup = new window.Razorpay({
      key: razorpay.keyId,
      order_id: razorpay.orderId,
      amount: razorpay.amountPaise,
      currency: 'INR',
      name: salonName,
      prefill: customer && { name: customer.name, contact: customer.phone, email: customer.email },
      timeout: seconds,
      handler: () => resolve('paid'),
      modal: { ondismiss: () => resolve(closed) },
    })
    popup.on('payment.failed', () => { closed = 'failed' }) // the popup stays open for another try
    popup.open()
  })
}
