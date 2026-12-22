import crypto from 'node:crypto'

// "Manage booking" link token (docs/08 §1.2): bookingId + version + expiry,
// signed with BOOKING_LINK_SECRET. No database lookup needed to reject a fake one.
const b64url = (buf) => Buffer.from(buf).toString('base64url')

function secret() {
  const s = process.env.BOOKING_LINK_SECRET
  if (!s) throw new Error('BOOKING_LINK_SECRET is missing in server/.env')
  return s
}

const sign = (data) => b64url(crypto.createHmac('sha256', secret()).update(data).digest())

export function createManageToken({ bookingId, version, expiresAt }) {
  const payload = b64url(JSON.stringify({ b: String(bookingId), v: version, e: Math.floor(expiresAt.getTime() / 1000) }))
  return `${payload}.${sign(payload)}`
}

// The link for one booking, valid until a day after the visit. `usableFrom`: a payment can arrive
// days late, and its rebook / refund link must still work then.
export const manageTokenFor = (booking, usableFrom = booking.end) => createManageToken({
  bookingId: booking._id, version: booking.manageTokenVersion, expiresAt: new Date(Math.max(booking.end.getTime(), usableFrom.getTime()) + 24 * 3600 * 1000),
})

// Returns { bookingId, version } or null (bad signature, broken, or expired).
export function readManageToken(token, now = new Date()) {
  if (typeof token !== 'string' || !token.includes('.')) return null
  const [payload, sig] = token.split('.')
  const expected = sign(payload)
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  try {
    const { b, v, e } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (e * 1000 < now.getTime()) return null
    return { bookingId: b, version: v }
  } catch {
    return null
  }
}
