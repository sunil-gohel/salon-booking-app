import { afterEach, describe, expect, it, vi } from 'vitest'
import { call, useTestApp } from '../test/harness.js'

// What Vercel and Render in front of the API change (docs/09): caching and the visitor's address.
const t = useTestApp(() => ({ limits: { booking: { max: 2, windowMs: 60_000 } } }))
afterEach(() => { vi.unstubAllEnvs() })

describe('Cache-Control: no-store on every answer', () => {
  it.each([
    ['public page', '/api/salons/glow-studio', 200],
    ['free times', '/api/salons/glow-studio/availability/days?services=x', 400],
    ['health', '/api/health', 200],
    ['not logged in', '/api/owner/today', 401],
    ['no such salon', '/api/salons/nobody', 404],
    ['no such booking', '/api/manage/not-a-token', 404],
    ['no such endpoint', '/api/nothing', 404],
    ['a job without the secret', '/jobs/release-holds', 403, { method: 'POST' }],
    ['a webhook without a signature', '/api/payments/razorpay/webhook', 400, { method: 'POST' }],
    ['a body that is not JSON', '/api/auth/login', 400, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }],
  ])('%s', async (_, path, status, init) => {
    const res = await fetch(t.base.replace(/\/api$/, '') + path, init)
    expect([res.status, res.headers.get('cache-control')]).toEqual([status, 'no-store'])
  })

  it('too many tries (429)', async () => {
    const book = () => fetch(`${t.base}/bookings`, { method: 'POST', headers: { 'x-forwarded-for': '9.0.0.1' } })
    await book(); await book()
    const res = await book()
    expect([res.status, res.headers.get('cache-control')]).toEqual([429, 'no-store'])
  })
})

describe('who the rate limits count', () => {
  const VERCEL = '76.76.21.9'
  const SECRET = 'origin-secret-for-tests'
  const tryAs = async (forwarded, secret) => (await call(`${t.base}/bookings`, { method: 'POST', body: {}, headers: { 'x-forwarded-for': forwarded, ...(secret && { 'x-origin-secret': secret }) } })).status
  const three = async (send) => [await send(1), await send(2), await send(3)]

  it('through Vercel (right secret): each visitor has an own counter, also behind the same proxies', async () => {
    vi.stubEnv('ORIGIN_SECRET', SECRET)
    expect(await three(() => tryAs(`11.0.0.1, ${VERCEL}`, SECRET))).toEqual([400, 400, 429])
    expect(await tryAs(`11.0.0.2, ${VERCEL}`, SECRET)).toBe(400)
    expect(await tryAs(`11.0.0.1, ${VERCEL}, 10.0.0.7`, SECRET)).toBe(429) // however many proxies follow
  })

  it.each([['no secret', undefined], ['a wrong secret', 'guess']])('straight to Render with invented addresses, %s: still one counter', async (name, secret) => {
    vi.stubEnv('ORIGIN_SECRET', SECRET)
    const caller = secret ? '12.0.0.2' : '12.0.0.1'
    expect(await three((i) => tryAs(`13.0.0.${i}, ${caller}`, secret))).toEqual([400, 400, 429])
  })

  it('no ORIGIN_SECRET on the server: the header opens nothing, not even when it is empty', async () => {
    expect(await three((i) => tryAs(`14.0.1.${i}, 14.0.0.1`, SECRET))).toEqual([400, 400, 429])
    expect(await three((i) => tryAs(`14.0.1.${i}, 14.0.0.2`, 'undefined'))).toEqual([400, 400, 429])
  })

  it('the right secret but no address in front: falls back to the usual one', async () => {
    vi.stubEnv('ORIGIN_SECRET', SECRET)
    expect(await three((i) => tryAs(`unknown${i}, 15.0.0.1`, SECRET))).toEqual([400, 400, 429])
  })
})
