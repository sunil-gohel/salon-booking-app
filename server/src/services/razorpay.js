// Tiny Razorpay REST client (test mode keys). Node's own fetch + Basic auth,
// so no SDK package is needed. Docs: https://razorpay.com/docs/api/
// createApp({ razorpay }) can inject a fake with the same methods (tests).
const API = 'https://api.razorpay.com/v1'

export function createRazorpay({ keyId, keySecret, fetchImpl = fetch } = {}) {
  // Read at call time: tests and `node --env-file` set env after this module loads.
  const id = () => keyId ?? process.env.RAZORPAY_KEY_ID
  const secret = () => keySecret ?? process.env.RAZORPAY_KEY_SECRET

  async function post(path, body) {
    if (!id() || !secret()) throw new Error('Razorpay keys are missing in server/.env')
    const res = await fetchImpl(API + path, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${id()}:${secret()}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000), // a slow provider must not hang the customer's request
    })
    const data = await res.json().catch(() => ({}))
    // Only the status and Razorpay's own description: never the keys.
    if (!res.ok) throw new Error(`Razorpay ${path} failed: ${res.status} ${data?.error?.description ?? ''}`.trim())
    return data
  }

  return {
    keyId: id, // public key id, the checkout popup needs it
    async createOrder({ amountPaise, receipt }) {
      const order = await post('/orders', { amount: amountPaise, currency: 'INR', receipt })
      return { id: order.id, amountPaise: order.amount }
    },
    async refund({ paymentId, amountPaise }) {
      const r = await post(`/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise })
      return { id: r.id, status: r.status }
    },
  }
}
