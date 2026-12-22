import { describe, it, expect, beforeAll } from 'vitest'
import { createManageToken, linkWorks, readManageToken } from './manageToken.js'

beforeAll(() => { process.env.BOOKING_LINK_SECRET = 'test-secret' })

describe('manage token', () => {
  const later = new Date(Date.now() + 3600_000)

  it('round-trips booking id and version', () => {
    const t = createManageToken({ bookingId: 'abc123', version: 2, expiresAt: later })
    expect(readManageToken(t)).toEqual({ bookingId: 'abc123', version: 2, expiresAt: new Date(Math.floor(later / 1000) * 1000) })
  })

  it('rejects a changed token', () => {
    const t = createManageToken({ bookingId: 'abc123', version: 0, expiresAt: later })
    const [payload, sig] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ b: 'other', v: 0, e: 9e9 })).toString('base64url')
    expect(readManageToken(`${forged}.${sig}`)).toBeNull()
    // Always change the first character to a DIFFERENT one; a fixed 'x' would
    // leave the token unchanged whenever the signature already starts with 'x'.
    const otherChar = sig[0] === 'A' ? 'B' : 'A'
    expect(readManageToken(`${payload}.${otherChar}${sig.slice(1)}`)).toBeNull()
    expect(readManageToken('garbage')).toBeNull()
  })

  it('works until its date, or a day after the visit if that was moved to later', () => {
    const now = new Date('2026-12-21T10:00:00Z')
    const link = (e) => ({ version: 0, expiresAt: new Date(e) })
    const booking = (end) => ({ manageTokenVersion: 0, end: new Date(end) })
    expect(linkWorks(link('2026-12-21T10:00:01Z'), booking('2026-12-01T10:00:00Z'), now)).toBe(true)
    expect(linkWorks(link('2026-12-21T09:59:59Z'), booking('2026-12-20T10:00:01Z'), now)).toBe(true)
    expect(linkWorks(link('2026-12-21T09:59:59Z'), booking('2026-12-20T09:59:59Z'), now)).toBe(false)
    expect(linkWorks({ ...link('2026-12-22T10:00:00Z'), version: 1 }, booking('2026-12-22T10:00:00Z'), now)).toBe(false)
  })
})
