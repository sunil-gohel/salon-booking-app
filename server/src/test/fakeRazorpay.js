// A stand-in for services/razorpay.js in tests: same methods, no network.
// It records every call and can be told to fail the next one.
import crypto from 'node:crypto'

export function fakeRazorpay() {
  let n = 0
  const fake = {
    calls: { createOrder: [], refund: [] },
    failing: new Set(),
    keyId: () => 'rzp_test_fake',
    async createOrder({ amountPaise, receipt }) {
      fake.calls.createOrder.push({ amountPaise, receipt })
      if (fake.failing.delete('createOrder')) throw new Error('Razorpay /orders failed: 500')
      n += 1
      return { id: `order_fake${n}`, amountPaise }
    },
    async refund({ paymentId, amountPaise }) {
      fake.calls.refund.push({ paymentId, amountPaise })
      if (fake.failing.delete('refund')) throw new Error('Razorpay refund failed: 500')
      n += 1
      return { id: `rfnd_fake${n}`, status: 'pending' }
    },
    failNext(method) { fake.failing.add(method) },
    reset() { fake.calls = { createOrder: [], refund: [] }; fake.failing.clear() },
  }
  return fake
}

// A webhook exactly as Razorpay sends it: JSON body + hex HMAC-SHA256 of the raw bytes.
export function signedWebhook(event, entities, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  const body = JSON.stringify({ entity: 'event', event, contains: Object.keys(entities), payload: entities, created_at: Math.floor(Date.now() / 1000) })
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex')
  return { body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature } }
}
