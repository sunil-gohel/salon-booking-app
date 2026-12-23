// Scheduled jobs (docs/08 §2.7). Render free instances sleep, so node-cron is unreliable:
// cron-job.org calls these URLs with the X-Jobs-Secret header instead (CLAUDE.md gotcha).
import crypto from 'node:crypto'
import { Router } from 'express'
import { ApiError, notFound } from '../lib/errors.js'
import { isDemoMode, resetDemo } from '../services/demoSalon.js'
import { sendDailySummaries, sendReminders } from '../services/emailJobs.js'
import { retryRefunds } from '../services/payments.js'
import { releaseExpiredHolds } from '../services/holds.js'

// Constant-time compare: hashing both first gives two buffers of equal length,
// so timingSafeEqual works and the time taken never hints how many characters matched.
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest()
export function secretMatches(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false
  return crypto.timingSafeEqual(sha256(given), sha256(expected))
}

export function jobsRouter() {
  const router = Router()

  // Without the demo there is no such job, with or without the secret.
  router.use('/reset-demo', (req, res, next) => next(isDemoMode() ? undefined : notFound('No such endpoint')))

  router.use((req, res, next) => {
    if (!secretMatches(req.get('x-jobs-secret'), process.env.JOBS_SECRET)) throw new ApiError(403, 'FORBIDDEN', 'Not allowed')
    next()
  })

  // every 5 min: held → expired when the 10 minutes are over (the TTL index is only the first safety net)
  router.post('/release-holds', async (req, res) => {
    res.json({ released: await releaseExpiredHolds(new Date()) })
  })

  // hourly: the one reminder, in the last 24 h before the visit
  router.post('/send-reminders', async (req, res) => {
    res.json({ sent: await sendReminders(new Date()) })
  })

  // 8 am IST: today's visits for each owner, one email per salon and day
  router.post('/daily-summary', async (req, res) => {
    res.json({ sent: await sendDailySummaries(new Date()) })
  })

  // every 30 min: refunds Razorpay refused, at most 5 tries in all
  router.post('/retry-refunds', async (req, res) => {
    res.json({ retried: await retryRefunds(req.app.locals.razorpay, new Date()) })
  })

  // 0:15 IST, every night: the demo salon as new, with bookings around the new day
  router.post('/reset-demo', async (req, res) => {
    await resetDemo(new Date())
    res.json({ reset: true })
  })

  return router
}
