// PAYMENT_PROVIDER=demo: online payment without a Razorpay account and without money (docs/08 §3.5b).
// Same methods as services/razorpay.js. What Razorpay would tell us by webhook, this file signs
// itself and hands to the same receiver, so everything behind the signature is the real code.
import crypto from 'node:crypto'
import { Payment } from '../models/index.js'
import { receiveWebhook, signWebhook } from './payments.js'

const id = (kind) => `${kind}_demo_${crypto.randomBytes(12).toString('hex')}`

async function sendWebhook(event, payload) {
  const body = Buffer.from(JSON.stringify({ entity: 'event', event, contains: Object.keys(payload), payload }))
  await receiveWebhook(body, signWebhook(body), new Date())
}

export function createDemoPayments() {
  return {
    demo: true,
    keyId: () => 'demo',
    async createOrder({ amountPaise }) {
      // Better now than after the customer has "paid".
      if (!process.env.RAZORPAY_WEBHOOK_SECRET) throw new Error('RAZORPAY_WEBHOOK_SECRET is missing in server/.env (demo payments are signed with it)')
      return { id: id('order'), amountPaise }
    },
    async refund({ paymentId, amountPaise }) {
      const refundId = id('rfnd')
      await sendWebhook('refund.processed', { refund: { entity: { id: refundId, payment_id: paymentId, amount: amountPaise, status: 'processed' } } })
      return { id: refundId, status: 'processed' }
    },
  }
}

/**
 * The customer tapped a button in the demo checkout.
 * @returns {Promise<boolean>} false = we have no such order
 */
export async function completeDemoOrder(orderId, outcome) {
  const order = await Payment.findOne({ razorpayOrderId: orderId }).lean()
  if (!order) return false
  const captured = outcome === 'success'
  await sendWebhook(captured ? 'payment.captured' : 'payment.failed', {
    // The amount comes from our order, never from the browser.
    payment: { entity: { id: id('pay'), entity: 'payment', order_id: orderId, amount: order.amountPaise, currency: 'INR', status: captured ? 'captured' : 'failed' } },
  })
  return true
}
