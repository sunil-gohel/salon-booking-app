import { describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { call, listen, setNow, useTestApp } from '../test/harness.js'

// Rate limits per IP (docs/08 §1.3), with the real numbers. Counters live as long as the
// app, so every test uses its own visitor IP (the app trusts one proxy's X-Forwarded-For).
const t = useTestApp(() => ({ limits: undefined }))
const from = (ip) => ({ 'x-forwarded-for': ip })
const statuses = async (n, send) => {
  const out = []
  for (let i = 0; i < n; i++) out.push((await send(i)).status)
  return out
}
const book = (ip, path = '/bookings') => call(t.base + path, { method: 'POST', body: {}, headers: from(ip) }) // 400: tries count too
const manage = (ip, action) => call(`${t.base}/manage/not-a-token${action ? `/${action}` : ''}`, { ...(action && { method: 'POST', body: {} }), headers: from(ip) })
const salon = (ip) => call(`${t.base}/salons/glow-studio`, { headers: from(ip) })

describe('rate limits', () => {
  it('POST /bookings: 10 per 10 min, then 429; other visitors and other routes go on', async () => {
    expect(await statuses(10, () => book('1.0.0.1'))).toEqual(Array(10).fill(400))
    const r = await book('1.0.0.1')
    expect(r.status).toBe(429)
    expect(r.body.error.code).toBe('RATE_LIMITED')
    expect((await book('1.0.0.2')).status).toBe(400)
    expect((await salon('1.0.0.1')).status).toBe(200)
    expect((await manage('1.0.0.1')).status).toBe(404)

    setNow('10:16')
    expect((await book('1.0.0.1')).status).toBe(400)
  })

  it('another spelling of the same route does not get around the limit', async () => {
    await statuses(10, () => book('1.0.1.1'))
    expect((await book('1.0.1.1', '/Bookings/')).status).toBe(429)
  })

  it('/manage actions: 30 per 10 min, all of them together; reading goes on', async () => {
    const got = await statuses(30, (i) => manage('2.0.0.1', ['confirm', 'cancel', 'rebook'][i % 3]))
    expect(got).toEqual(Array(30).fill(404))
    expect((await manage('2.0.0.1', 'refund')).status).toBe(429)
    expect((await manage('2.0.0.1')).status).toBe(404)
    expect((await salon('2.0.0.1')).status).toBe(200)
  })

  it('GET /manage/:token: three payment tries of 30 s polling (every 2 s) pass, and actions still work', async () => {
    const polls = 3 * (30 / 2 + 1)
    expect(await statuses(polls, () => manage('2.0.1.1'))).toEqual(Array(polls).fill(404))
    expect((await manage('2.0.1.1', 'pay-at-salon')).status).toBe(404)
  })

  it('GET /manage/:token: 120 per 10 min, then 429', async () => {
    expect(await statuses(120, () => manage('2.0.2.1'))).toEqual(Array(120).fill(404))
    expect((await manage('2.0.2.1')).status).toBe(429)
  })

  it('demo payment: 30 per 10 min, then 429', async () => {
    const pay = () => call(`${t.base}/payments/demo/complete`, { method: 'POST', body: {}, headers: from('4.0.0.1') })
    expect(await statuses(30, pay)).toEqual(Array(30).fill(400))
    expect((await pay()).status).toBe(429)
    expect((await salon('4.0.0.1')).status).toBe(200)
  })

  it('everything else: 300 per 10 min together; booking keeps its own counter', async () => {
    const got = await statuses(300, (i) => (i % 2 ? salon('3.0.0.1') : call(`${t.base}/owner/today`, { headers: from('3.0.0.1') })))
    expect(got).not.toContain(429)
    expect((await salon('3.0.0.1')).status).toBe(429)
    expect((await book('3.0.0.1')).status).toBe(400)
  })

  it('no limit on the Razorpay webhook and /jobs, even with every limit at 1', async () => {
    const one = { max: 1, windowMs: 60_000 }
    const strict = await listen(createApp({ limits: { booking: one, manage: one, manageRead: one, general: one } }))
    try {
      const url = `http://127.0.0.1:${strict.address().port}`
      expect(await statuses(5, () => call(`${url}/api/payments/razorpay/webhook`, { method: 'POST', body: {} }))).toEqual(Array(5).fill(400))
      expect(await statuses(5, () => call(`${url}/jobs/release-holds`, { method: 'POST' }))).toEqual(Array(5).fill(403))
      expect(await statuses(2, () => call(`${url}/api/health`))).toEqual([200, 429]) // the options do reach the app
    } finally {
      strict.close()
    }
  })
})
