// Tiny in-memory rate limit per IP (docs/08 §1.3). No extra service; resets when Render restarts.
import { ApiError } from './errors.js'

export function rateLimit({ max, windowMs }) {
  const hits = new Map() // ip → { count, resetAt }
  return (req, res, next) => {
    const now = Date.now()
    const key = req.ip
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
