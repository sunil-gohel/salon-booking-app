// Scheduled jobs (docs/08 §2.7). Render free instances sleep, so node-cron is unreliable:
// cron-job.org calls these URLs with the X-Jobs-Secret header instead (CLAUDE.md gotcha).
import crypto from 'node:crypto'
import { Router } from 'express'
import { ApiError } from '../lib/errors.js'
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

  router.use((req, res, next) => {
    if (!secretMatches(req.get('x-jobs-secret'), process.env.JOBS_SECRET)) throw new ApiError(403, 'FORBIDDEN', 'Not allowed')
    next()
  })

  // every 5 min: held → expired when the 10 minutes are over (the TTL index is only the first safety net)
  router.post('/release-holds', async (req, res) => {
    res.json({ released: await releaseExpiredHolds(new Date()) })
  })

  // TODO step 6: the one 24 h reminder (Resend) and the owner's 8 am summary email
  for (const name of ['send-reminders', 'daily-summary']) {
    router.post(`/${name}`, () => { throw new ApiError(501, 'NOT_IMPLEMENTED', 'Coming in step 6') })
  }
  return router
}
