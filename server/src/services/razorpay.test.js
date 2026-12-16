import { describe, expect, it } from 'vitest'
import { createRazorpay } from './razorpay.js'

// Unit test with a fake fetch: checks what we send to Razorpay, without any network.
function fakeFetch(status, json) {
  const calls = []
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    return { ok: status < 300, status, json: async () => json }
  }
  fn.calls = calls
  return fn
}
const keys = { keyId: 'key_id_x', keySecret: 'key_secret_y' }
const basic = `Basic ${Buffer.from('key_id_x:key_secret_y').toString('base64')}`

describe('razorpay client', () => {
  it('createOrder: POST /v1/orders in paise and INR with Basic auth', async () => {
    const fetchImpl = fakeFetch(200, { id: 'order_123', amount: 10000 })
    const rp = createRazorpay({ ...keys, fetchImpl })
    expect(await rp.createOrder({ amountPaise: 10000, receipt: 'b1' })).toEqual({ id: 'order_123', amountPaise: 10000 })
    const [c] = fetchImpl.calls
    expect(c.url).toBe('https://api.razorpay.com/v1/orders')
    expect(c.init.method).toBe('POST')
    expect(c.init.headers.authorization).toBe(basic)
    expect(c.body).toEqual({ amount: 10000, currency: 'INR', receipt: 'b1' })
    expect(rp.keyId()).toBe('key_id_x')
  })

  it('refund: POST /v1/payments/:id/refund with the amount', async () => {
    const fetchImpl = fakeFetch(200, { id: 'rfnd_1', status: 'processed' })
    const rp = createRazorpay({ ...keys, fetchImpl })
    expect(await rp.refund({ paymentId: 'pay_9', amountPaise: 5000 })).toEqual({ id: 'rfnd_1', status: 'processed' })
    expect(fetchImpl.calls[0].url).toBe('https://api.razorpay.com/v1/payments/pay_9/refund')
    expect(fetchImpl.calls[0].body).toEqual({ amount: 5000 })
  })

  it('a non-2xx answer throws, without the secret in the message', async () => {
    const rp = createRazorpay({ ...keys, fetchImpl: fakeFetch(401, { error: { description: 'Authentication failed' } }) })
    const err = await rp.createOrder({ amountPaise: 100, receipt: 'b' }).catch((e) => e)
    expect(err.message).toContain('401')
    expect(err.message).not.toContain('key_secret_y')
  })

  it('missing keys throw before any network call', async () => {
    const fetchImpl = fakeFetch(200, {})
    const rp = createRazorpay({ keyId: '', keySecret: '', fetchImpl })
    await expect(rp.createOrder({ amountPaise: 100, receipt: 'b' })).rejects.toThrow(/keys are missing/)
    expect(fetchImpl.calls).toHaveLength(0)
  })
})
