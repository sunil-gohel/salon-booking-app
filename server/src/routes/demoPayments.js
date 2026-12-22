// Endpoint 12b: POST /api/payments/demo/complete (docs/08 §3.5b). Exists only while payments are a demo.
import { Router } from 'express'
import { badRequest, notFound } from '../lib/errors.js'
import { completeDemoOrder } from '../services/demoPayments.js'

export function demoPaymentsRouter() {
  const router = Router()
  router.post('/complete', async (req, res) => {
    if (!req.app.locals.razorpay.demo) throw notFound('No such endpoint')
    const { orderId, outcome } = req.body ?? {}
    // A string, not an object: { "$ne": null } would find somebody else's order.
    if (typeof orderId !== 'string') throw badRequest('Unknown order', ['orderId'])
    if (!['success', 'failed'].includes(outcome)) throw badRequest('Outcome must be success or failed', ['outcome'])
    if (!await completeDemoOrder(orderId, outcome)) throw notFound('Order not found')
    res.json({ ok: true }) // like Razorpay's popup: whether it is booked, C8 asks the manage endpoint
  })
  return router
}
