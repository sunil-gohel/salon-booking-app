// Tiny in-memory rate limit, per IP or another key (docs/08 §1.3). No extra service; resets when Render restarts.
import { ApiError } from './errors.js'
import { visitorIp } from './visitorIp.js'

/** @param {(req) => string} [keyOf]  what is counted */
export function rateLimit({ max, windowMs }, keyOf = visitorIp) {
  const hits = new Map() // key → { count, resetAt }
  return (req, res, next) => {
    const now = Date.now()
    const key = keyOf(req)
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs }
      hits.set(key, entry)
    }
    entry.count += 1
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k) // keep memory small
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      throw new ApiError(429, 'RATE_LIMITED', 'Too many tries. Please wait a few minutes.')
    }
    next()
  }
}

const TEN_MIN = 10 * 60 * 1000
export const DEFAULT_LIMITS = {
  booking: { max: 10, windowMs: TEN_MIN }, // POST /api/bookings
  demoPay: { max: 30, windowMs: TEN_MIN }, // POST /api/payments/demo/complete
  manageRead: { max: 120, windowMs: TEN_MIN }, // GET /api/manage/:token, polled every 2 s after paying
  manage: { max: 30, windowMs: TEN_MIN }, // actions: every other method on /api/manage/*
  general: { max: 300, windowMs: TEN_MIN }, // every other /api route
}

// Mounts the limits on the app. Express matches the paths itself, so "/api/Bookings/" cannot
// slip past. A request counts in one counter only: its own, or the general one.
export function applyRateLimits(app, limits = {}) {
  const own = (limit) => {
    const check = rateLimit(limit)
    return (req, res, next) => { req.hasOwnLimit = true; check(req, res, next) }
  }
  const general = rateLimit(limits.general ?? DEFAULT_LIMITS.general)
  app.post('/api/bookings', own(limits.booking ?? DEFAULT_LIMITS.booking))
  app.post('/api/payments/demo/complete', own(limits.demoPay ?? DEFAULT_LIMITS.demoPay))
  const manageRead = own(limits.manageRead ?? DEFAULT_LIMITS.manageRead)
  const manageAction = own(limits.manage ?? DEFAULT_LIMITS.manage)
  app.use('/api/manage', (req, res, next) => (['GET', 'HEAD'].includes(req.method) ? manageRead : manageAction)(req, res, next))
  app.use('/api', (req, res, next) => (req.hasOwnLimit ? next() : general(req, res, next)))
}
