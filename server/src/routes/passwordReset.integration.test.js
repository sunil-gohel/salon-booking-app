import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { NO_LIMITS, listen, resetDb } from '../test/harness.js'
import { Owner } from '../models/index.js'
import * as events from '../services/events.js'
import { emailsSettled, outbox } from '../services/email.js'

// "Forgot password" through the real app + in-memory MongoDB. Cookies are carried by hand.
const high = { max: 1000, windowMs: 60_000 }
const EMAIL = 'meera@example.com'
const OLD = 'salon-pass-123'
const NEW = 'brand-new-pass-9'
let mongod, server, base

const start = async (options) => {
  const s = await listen(createApp({ limits: NO_LIMITS, authLimit: high, resetLimits: { ip: high, email: high }, ...options }))
  return { s, url: `http://127.0.0.1:${s.address().port}/api` }
}
beforeAll(async () => {
  vi.stubEnv('JWT_ACCESS_SECRET', 'access-secret')
  vi.stubEnv('JWT_REFRESH_SECRET', 'refresh-secret')
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  ;({ s: server, url: base } = await start())
}, 120_000)
afterAll(async () => {
  server?.close()
  await mongoose.disconnect()
  await mongod?.stop()
  vi.unstubAllEnvs()
})
beforeEach(async () => {
  vi.stubEnv('CLIENT_URL', 'https://salon.test/')
  await resetDb()
  await post('/auth/signup', { name: 'Meera Patel', email: EMAIL, password: OLD, salonName: 'Glow Studio' })
  outbox.length = 0
})
afterEach(async () => { vi.restoreAllMocks(); await emailsSettled() })

async function post(path, body, { url = base, headers } = {}) {
  const res = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, text, body: text ? JSON.parse(text) : null, headers: res.headers, cookies: res.headers.getSetCookie() }
}
const forgot = (email = EMAIL, options) => post('/auth/forgot-password', { email }, options)
const reset = (token, password = NEW, options) => post('/auth/reset-password', { token, password }, options)
const login = (password) => post('/auth/login', { email: EMAIL, password })
const linkIn = (mail) => mail.text.match(/https?:\S+/)[0]
const tokenIn = (mail) => new URL(linkIn(mail)).hash.replace('#token=', '')
/** Asks for a link and reads the token from the email. */
async function newToken() {
  await forgot()
  await emailsSettled()
  return tokenIn(outbox.at(-1))
}
const owner = () => Owner.findOne({ email: EMAIL }).lean()

describe('asking for a link', () => {
  it('the same answer whether the account exists or not; an email only if it does', async () => {
    const known = await forgot(' MEERA@example.com ')
    const unknown = await forgot('nobody@example.com')
    expect(known.status).toBe(200)
    expect(known.body).toEqual({ message: 'If this email has an account, we sent a link' })
    expect([unknown.status, unknown.text]).toEqual([known.status, known.text])
    const names = (r) => [...r.headers.keys()].sort()
    expect(names(unknown)).toEqual(names(known))
    expect(unknown.cookies).toEqual([])
    await emailsSettled()
    expect(outbox.map((m) => m.to)).toEqual([EMAIL])
  })

  it('answers before it looks the account up and before the email is sent, so the time says nothing', async () => {
    let letGo
    const realFind = Owner.findOneAndUpdate.bind(Owner)
    const find = vi.spyOn(Owner, 'findOneAndUpdate').mockImplementation((...args) => ({ lean: () => new Promise((resolve) => { letGo = () => resolve(realFind(...args).lean()) }) }))
    expect((await forgot()).status).toBe(200) // the database has not answered yet
    expect(find).toHaveBeenCalledTimes(1)
    expect(outbox).toEqual([])
    letGo()
    await emailsSettled()
    expect(outbox).toHaveLength(1)
  })

  it('an email service that fails is no other answer either', async () => {
    vi.stubEnv('EMAIL_TRANSPORT', 'no-such-service')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect((await forgot()).body).toEqual({ message: 'If this email has an account, we sent a link' })
      await emailsSettled()
      expect(error).toHaveBeenCalled()
      expect(error.mock.calls.flat().join(' ')).not.toMatch(/token|reset-password|meera/i)
    } finally {
      vi.stubEnv('EMAIL_TRANSPORT', '')
    }
  })

  it.each([undefined, '', 'meera', ['meera@example.com'], { $gt: '' }, `${'a'.repeat(250)}@example.com`])('%j is no email → 400', async (email) => {
    const r = await post('/auth/forgot-password', { email })
    expect([r.status, r.body.error.details.fields]).toEqual([400, ['email']])
  })

  it('32 random bytes in the link, only their hash in the database, for 30 minutes', async () => {
    const token = await newToken()
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    const saved = await owner()
    expect(saved.resetTokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(JSON.stringify(saved)).not.toContain(token)
    const left = saved.resetExpiresAt - Date.now()
    expect(left).toBeGreaterThan(29 * 60_000)
    expect(left).toBeLessThanOrEqual(30 * 60_000)
    expect(await newToken()).not.toBe(token)
  })

  it('the link: CLIENT_URL and never the Host header, with the token after the #', async () => {
    await forgot(EMAIL, { headers: { 'x-forwarded-host': 'evil.example', origin: 'https://evil.example', referer: 'https://evil.example/' } })
    // fetch does not let us set Host, node:http does
    const { request } = await import('node:http')
    await new Promise((resolve, reject) => {
      const req = request(`${base}/auth/forgot-password`, { method: 'POST', headers: { host: 'evil.example', 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', resolve) })
      req.on('error', reject)
      req.end(JSON.stringify({ email: EMAIL }))
    })
    await emailsSettled()
    expect(outbox).toHaveLength(2)
    for (const mail of outbox) {
      expect(linkIn(mail)).toMatch(/^https:\/\/salon\.test\/owner\/reset-password#token=[\w-]{43}$/)
      expect(mail.html).toContain(`href="${linkIn(mail)}"`)
      expect(mail.html + mail.text).not.toContain('evil')
      expect(mail.subject).not.toContain(tokenIn(mail))
    }
  })
})

describe('the new password', () => {
  it('works once: old password out, new one in, and the link is gone', async () => {
    const token = await newToken()
    const r = await reset(token)
    expect([r.status, r.text]).toEqual([204, ''])
    expect((await login(OLD)).status).toBe(401)
    expect((await login(NEW)).status).toBe(200)
    const saved = await owner()
    expect([saved.resetTokenHash, saved.resetExpiresAt]).toEqual([undefined, undefined])
    const again = await reset(token, 'another-pass-1')
    expect([again.status, again.body.error.code]).toEqual([400, 'RESET_LINK_INVALID'])
    expect((await login(NEW)).status).toBe(200)
  })

  it('every device is logged out at once, open sockets too, and nobody is logged in by the link', async () => {
    const cookie = (await login(OLD)).cookies.map((c) => c.split(';')[0]).join('; ')
    const get = (path) => fetch(base + path, { headers: { cookie } }).then((r) => r.status)
    expect(await get('/owner/today')).toBe(200)
    const disconnect = vi.spyOn(events, 'disconnectOwner')
    const before = await owner()
    const r = await reset(await newToken())
    expect((await owner()).tokenVersion).toBe(before.tokenVersion + 1)
    expect(await get('/owner/today')).toBe(401)
    expect((await post('/auth/refresh', undefined, { headers: { cookie } })).status).toBe(401)
    expect(r.cookies).toHaveLength(2)
    for (const c of r.cookies) expect(c).toMatch(/^(access|refresh)=;.*Expires=Thu, 01 Jan 1970/)
    expect(disconnect).toHaveBeenCalledWith(String(before._id))
  })

  it('two requests with the same link at once: exactly one wins', async () => {
    const token = await newToken()
    const passwords = ['first-pass-1', 'second-pass-2', 'third-pass-3', 'fourth-pass-4']
    const results = await Promise.all(passwords.map((p) => reset(token, p)))
    expect(results.map((r) => r.status).sort()).toEqual([204, 400, 400, 400])
    const winner = passwords[results.findIndex((r) => r.status === 204)]
    expect(await Promise.all(passwords.map(async (p) => (await login(p)).status === 200))).toEqual(passwords.map((p) => p === winner))
    expect((await owner()).tokenVersion).toBe(1)
  })

  it('a new link stops the old one, also when both were asked for at once', async () => {
    const old = await newToken()
    const latest = await newToken()
    expect((await reset(old)).body.error.code).toBe('RESET_LINK_INVALID')
    expect((await reset(latest)).status).toBe(204)

    outbox.length = 0
    await Promise.all([forgot(), forgot()])
    await emailsSettled()
    const both = []
    for (const mail of outbox) both.push((await reset(tokenIn(mail), OLD)).status)
    expect(both.sort()).toEqual([204, 400])
  })

  it('expired, used, wrong or missing: the same answer for all', async () => {
    const token = await newToken()
    await Owner.updateOne({ email: EMAIL }, { $set: { resetExpiresAt: new Date(Date.now() - 1000) } })
    const expired = await reset(token)
    const answers = [expired]
    for (const wrong of ['x'.repeat(43), '', undefined, null, { $ne: null }, ['a']]) answers.push(await reset(wrong))
    for (const a of answers) expect([a.status, a.text]).toEqual([400, expired.text])
    expect(expired.body.error).toMatchObject({ code: 'RESET_LINK_INVALID' })
    expect((await login(OLD)).status).toBe(200)
  })

  it('the rules of sign up; a refused password does not use up the link', async () => {
    const token = await newToken()
    for (const bad of ['1234567', 'x'.repeat(73), undefined, 12345678]) {
      const r = await post('/auth/reset-password', { token, password: bad })
      expect([r.status, r.body.error.details.fields]).toEqual([400, ['password']])
    }
    expect((await reset(token, '12345678')).status).toBe(204)
  })

  it('ends the 10-minute lock after wrong tries', async () => {
    for (let i = 0; i < 5; i++) await login('nope-nope')
    expect((await login(OLD)).status).toBe(423)
    await reset(await newToken())
    expect((await login(NEW)).status).toBe(200)
  })
})

describe('rate limits (the real numbers)', () => {
  const run = async (n, one) => { const out = []; for (let i = 0; i < n; i++) out.push((await one(i)).status); return out }
  it('3 links per email in 10 minutes, for an unknown email just the same; other emails go on', async () => {
    const { s, url } = await start({ resetLimits: undefined })
    try {
      expect(await run(4, (i) => forgot(i % 2 ? EMAIL : ' MEERA@Example.com', { url }))).toEqual([200, 200, 200, 429])
      expect(await run(4, () => forgot('nobody@example.com', { url }))).toEqual([200, 200, 200, 429])
      expect((await forgot('ravi@example.com', { url })).status).toBe(200)
    } finally {
      s.close()
    }
  })

  it('10 per IP in 10 minutes, for asking and for the new password on their own', async () => {
    const { s, url } = await start({ resetLimits: undefined })
    try {
      expect((await run(11, (i) => forgot(`a${i}@example.com`, { url }))).slice(-2)).toEqual([200, 429])
      expect((await run(11, () => reset('wrong', NEW, { url }))).slice(-2)).toEqual([400, 429])
      const blocked = await forgot('b@example.com', { url })
      expect([blocked.body.error.code, Number(blocked.headers.get('retry-after')) > 0]).toEqual(['RATE_LIMITED', true])
    } finally {
      s.close()
    }
  })
})

it('EMAIL_TEST_TO: no reset link ever lands in another inbox, and the answer stays the same', async () => {
  vi.stubEnv('EMAIL_TEST_TO', 'tester@example.com')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const other = await forgot()
  await emailsSettled()
  expect(outbox).toEqual([])
  vi.stubEnv('EMAIL_TEST_TO', EMAIL)
  const own = await forgot()
  await emailsSettled()
  expect(outbox).toHaveLength(1)
  expect([other.status, other.text]).toEqual([own.status, own.text])
  vi.stubEnv('EMAIL_TEST_TO', '')
})
