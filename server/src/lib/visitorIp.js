// Who is counted by the rate limits. The app sits behind Vercel and Render (docs/09 §5):
//   visitor → Vercel → Render → here     x-forwarded-for: visitor, Vercel, …
//   anybody → Render → here              x-forwarded-for: whatever they typed, anybody, …
// The first address is the visitor only if Vercel wrote it. Vercel proves that with x-origin-secret,
// which it sets itself, so a visitor cannot send their own. Everybody else gets req.ip as before.
// Without ORIGIN_SECRET (local work, tests) nothing changes.
import { isIP } from 'node:net'
import { secretMatches } from './secrets.js'

export function visitorIp(req) {
  if (!secretMatches(req.get('x-origin-secret'), process.env.ORIGIN_SECRET)) return req.ip
  const first = (req.get('x-forwarded-for') ?? '').split(',')[0].trim()
  return isIP(first) ? first : req.ip
}
