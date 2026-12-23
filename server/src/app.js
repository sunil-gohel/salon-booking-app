import express from 'express'
import cookieParser from 'cookie-parser'
import { isDBConnected } from './db.js'
import { publicRouter } from './routes/public.js'
import { authRouter } from './routes/auth.js'
import { ownerRouter } from './routes/owner.js'
import { jobsRouter } from './routes/jobs.js'
import { manageRouter } from './routes/manage.js'
import { demoPaymentsRouter } from './routes/demoPayments.js'
import { webhookRouter } from './routes/webhook.js'
import { errorHandler, notFound } from './lib/errors.js'
import { applyRateLimits } from './lib/rateLimit.js'
import { createPaymentProvider } from './services/paymentProvider.js'

// Builds the Express app without starting it, so tests can import it
// without opening a port. `options.authLimit` lets tests raise the login rate limit;
// `options.limits` { booking, demoPay, manage, general } the other rate limits;
// `options.razorpay` lets tests inject a fake payment client (no network).
export function createApp(options = {}) {
  const app = express()
  app.locals.razorpay = options.razorpay ?? createPaymentProvider() // Razorpay or the demo, same methods
  app.set('trust proxy', 1) // measure before changing it: docs/09 §5
  // First of all, so that errors have it too. Vercel keeps answers of our API if they allow it, and most of
  // them belong to one person. Free times and today's bookings must be fresh anyway.
  app.use(['/api', '/jobs'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  // Before express.json(): the webhook needs the raw bytes to check the signature.
  app.use('/api/payments/razorpay/webhook', webhookRouter())
  // After the webhook (never limited: Razorpay retries) and before any parsing work. /jobs has its secret.
  applyRateLimits(app, options.limits)
  app.use(express.json({ limit: '20kb' }))
  app.use(cookieParser())

  // Lets the client (and cron-job.org) check that the API is awake.
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, db: isDBConnected() })
  })

  app.use('/api/auth', authRouter(options))
  app.use('/api/owner', ownerRouter())
  app.use('/api/manage', manageRouter())
  app.use('/api/payments/demo', demoPaymentsRouter())
  app.use('/api', publicRouter)

  // Jobs live outside /api: cron-job.org calls the Render URL directly (docs/08 §2.7).
  app.use('/jobs', jobsRouter())

  app.use(['/api', '/jobs'], () => { throw notFound('No such endpoint') })
  app.use(errorHandler)
  return app
}
