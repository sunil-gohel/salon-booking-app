// Endpoint 12: POST /api/payments/razorpay/webhook (docs/08 §3.5).
// Mounted in app.js BEFORE express.json(), with express.raw: the signature is
// computed on the exact bytes Razorpay sent, and re-serialised JSON would not match.
import express, { Router } from 'express'
import { ApiError, badRequest } from '../lib/errors.js'
import { handleWebhook, validWebhookSignature } from '../services/payments.js'

export function webhookRouter() {
  const router = Router()
  router.post('/', express.raw({ type: 'application/json', limit: '100kb' }), async (req, res) => {
    if (!validWebhookSignature(req.body, req.get('x-razorpay-signature'))) {
      throw new ApiError(400, 'INVALID_SIGNATURE', 'Webhook signature does not match')
    }
    let event
    try {
      event = JSON.parse(req.body.toString('utf8'))
    } catch {
      throw badRequest('Body must be valid JSON')
    }
    await handleWebhook(event, new Date())
    res.json({ ok: true }) // 2xx quickly: Razorpay retries anything else
  })
  return router
}
