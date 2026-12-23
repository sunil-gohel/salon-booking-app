import { describe, expect, it } from 'vitest'
import { rateLimit } from './rateLimit.js'

describe('rateLimit', () => {
  it('lets max requests through per IP, then 429 with Retry-After', () => {
    const limit = rateLimit({ max: 2, windowMs: 60_000 })
    const headers = {}
    const res = { set: (k, v) => { headers[k] = v } }
    const call = (ip) => { let ok = false; limit({ ip, get() {} }, res, () => { ok = true }); return ok }
    expect(call('1.1.1.1')).toBe(true)
    expect(call('1.1.1.1')).toBe(true)
    expect(() => call('1.1.1.1')).toThrow(expect.objectContaining({ status: 429, code: 'RATE_LIMITED' }))
    expect(Number(headers['Retry-After'])).toBeGreaterThan(0)
    expect(call('2.2.2.2')).toBe(true) // other visitors are not affected
  })

  it('counts by another key, e.g. the email in the body', () => {
    const limit = rateLimit({ max: 1, windowMs: 60_000 }, (req) => req.body.email)
    const call = (email, ip) => { let ok = false; limit({ ip, body: { email } }, { set() {} }, () => { ok = true }); return ok }
    expect(call('a@x.in', '1.1.1.1')).toBe(true)
    expect(() => call('a@x.in', '2.2.2.2')).toThrow(expect.objectContaining({ status: 429 }))
    expect(call('b@x.in', '1.1.1.1')).toBe(true)
  })
})
