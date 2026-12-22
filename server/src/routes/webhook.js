// Endpoint 12: POST /api/payments/razorpay/webhook (docs/08 §3.5).
// Mounted in app.js BEFORE express.json(), with express.raw: the signature is
// computed on the exact bytes Razorpay sent, and re-serialised JSON would not match.
import express, { Router } from 'express'
import { receiveWebhook } from '../services/payments.js'

export function webhookRouter() {
  const router = Router()
  router.post('/', express.raw({ type: 'application/json', limit: '100kb' }), async (req, res) => {
    await receiveWebhook(req.body, req.get('x-razorpay-signature'), new Date())
    res.json({ ok: true }) // 2xx quickly: Razorpay retries anything else
  })
  return router
}
