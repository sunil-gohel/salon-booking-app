import { createDemoPayments } from './demoPayments.js'
import { createRazorpay } from './razorpay.js'

/**
 * PAYMENT_PROVIDER=demo (default) | razorpay. Keys alone do not switch Razorpay on. And "razorpay"
 * without keys stays Razorpay (online payment answers 502): a forgotten key must never make
 * bookings free.
 */
export function createPaymentProvider(name = process.env.PAYMENT_PROVIDER || 'demo') {
  if (name === 'demo') return createDemoPayments()
  if (name !== 'razorpay') throw new Error(`PAYMENT_PROVIDER must be "demo" or "razorpay", not "${name}"`)
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) console.warn('PAYMENT_PROVIDER=razorpay, but the keys are missing: online payment will not work')
  return createRazorpay()
}
