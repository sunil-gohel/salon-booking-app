import { describe, it, expect, beforeAll } from 'vitest'
import { createManageToken, readManageToken } from './manageToken.js'

beforeAll(() => { process.env.BOOKING_LINK_SECRET = 'test-secret' })

describe('manage token', () => {
  const later = new Date(Date.now() + 3600_000)

  it('round-trips booking id and version', () => {
    const t = createManageToken({ bookingId: 'abc123', version: 2, expiresAt: later })
    expect(readManageToken(t)).toEqual({ bookingId: 'abc123', version: 2 })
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

  it('rejects an expired token', () => {
    const t = createManageToken({ bookingId: 'abc123', version: 0, expiresAt: new Date(Date.now() - 1000) })
    expect(readManageToken(t)).toBeNull()
  })
})
