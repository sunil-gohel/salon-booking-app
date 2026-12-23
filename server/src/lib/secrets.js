import crypto from 'node:crypto'

// Constant-time compare: hashing both first gives two buffers of equal length,
// so timingSafeEqual works and the time taken never hints how many characters matched.
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest()
export function secretMatches(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false
  return crypto.timingSafeEqual(sha256(given), sha256(expected))
}
