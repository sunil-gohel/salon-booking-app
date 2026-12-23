import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { NO_LIMITS, listen, resetDb } from '../test/harness.js'
import { Owner, Salon } from '../models/index.js'

// Owner auth through the real app + in-memory MongoDB. Cookies are carried by hand, like a browser.
let mongod, server, base

async function start(options) {
  const s = await listen(createApp({ limits: NO_LIMITS, ...options }))
  return { s, base: `http://127.0.0.1:${s.address().port}/api` }
}

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = 'access-secret'
  process.env.JWT_REFRESH_SECRET = 'refresh-secret'
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  ;({ s: server, base } = await start({ authLimit: { max: 1000, windowMs: 60_000 } }))
}, 120_000)

afterAll(async () => {
  server?.close()
  await mongoose.disconnect()
  await mongod?.stop()
})

beforeEach(async () => {
  await resetDb()
})

// Tiny cookie jar: keeps name=value per cookie path the way a browser would for these two paths.
function jar() {
  const cookies = {}
  return {
    cookies,
    header(path) {
      return Object.values(cookies).filter((c) => path.startsWith(c.path)).map((c) => `${c.name}=${c.value}`).join('; ')
    },
    store(res) {
      for (const line of res.headers.getSetCookie()) {
        const [pair, ...attrs] = line.split(';').map((x) => x.trim())
        const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]
        const path = attrs.find((a) => a.toLowerCase().startsWith('path='))?.slice(5) ?? '/'
        if (!value || attrs.some((a) => /^expires=Thu, 01 Jan 1970/i.test(a))) delete cookies[name]
        else cookies[name] = { name, value, path, attrs }
      }
    },
  }
}

async function call(j, method, path, body, url = base) {
  const fullPath = `/api${path}`
  const res = await fetch(url + path, {
    method,
    headers: { 'content-type': 'application/json', ...(j && { cookie: j.header(fullPath) }) },
    body: body && JSON.stringify(body),
  })
  j?.store(res)
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, res }
}

const signupBody = (over = {}) => ({ name: 'Meera Patel', email: 'Meera@Example.com', password: 'salon-pass-123', salonName: 'Glow Studio', ...over })

describe('signup', () => {
  it('creates owner + hidden salon, logs in with httpOnly cookies', async () => {
    const j = jar()
    const r = await call(j, 'POST', '/auth/signup', signupBody())
    expect(r.status).toBe(201)
    expect(r.body.owner).toMatchObject({ name: 'Meera Patel', email: 'meera@example.com' })
    expect(r.body.owner.passwordHash).toBeUndefined()
    expect(r.body.salon).toMatchObject({ name: 'Glow Studio', slug: 'glow-studio', isLive: false })

    expect(j.cookies.access.path).toBe('/api')
    expect(j.cookies.refresh.path).toBe('/api/auth')
    for (const c of [j.cookies.access, j.cookies.refresh]) {
      expect(c.attrs).toContain('HttpOnly')
      expect(c.attrs).toContain('SameSite=Lax')
    }
    const saved = await Owner.findOne({ email: 'meera@example.com' }).lean()
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$10\$/)

    const me = await call(j, 'GET', '/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.salon.slug).toBe('glow-studio')
    expect(me.body.salon.timezone).toBe('Asia/Kolkata')
    await Salon.updateOne({}, { $set: { address: { line: '1 Road', area: 'Satellite', city: 'Ahmedabad' } } })
    expect((await call(j, 'GET', '/auth/me')).body.salon).toMatchObject({ area: 'Satellite', city: 'Ahmedabad' })
  })

  it('the hidden salon is not public yet', async () => {
    await call(jar(), 'POST', '/auth/signup', signupBody())
    expect((await call(null, 'GET', '/salons/glow-studio')).status).toBe(404)
  })

  it('second salon with the same name gets a new slug; same email → 409 EMAIL_TAKEN', async () => {
    await call(jar(), 'POST', '/auth/signup', signupBody())
    const other = await call(jar(), 'POST', '/auth/signup', signupBody({ email: 'ravi@example.com' }))
    expect(other.body.salon.slug).toBe('glow-studio-2')
    const dup = await call(jar(), 'POST', '/auth/signup', signupBody({ email: 'meera@example.com' }))
    expect(dup.status).toBe(409)
    expect(dup.body.error.code).toBe('EMAIL_TAKEN')
    expect(await Salon.countDocuments()).toBe(2) // no orphan salon
  })

  it('validates fields', async () => {
    const r = await call(jar(), 'POST', '/auth/signup', { email: 'bad', password: 'short' })
    expect(r.status).toBe(400)
    expect(r.body.error.details.fields).toEqual(['name', 'email', 'password', 'salonName'])
  })
})

describe('login', () => {
  beforeEach(async () => { await call(jar(), 'POST', '/auth/signup', signupBody()) })

  it('right password → cookies + owner; email is case-insensitive', async () => {
    const j = jar()
    const r = await call(j, 'POST', '/auth/login', { email: 'MEERA@example.com', password: 'salon-pass-123' })
    expect(r.status).toBe(200)
    expect(r.body.salon.slug).toBe('glow-studio')
    expect(j.cookies.access).toBeDefined()
  })

  it('wrong password and unknown email give the same answer', async () => {
    const a = await call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'nope-nope' })
    const b = await call(jar(), 'POST', '/auth/login', { email: 'nobody@example.com', password: 'nope-nope' })
    expect(a.status).toBe(401)
    expect(b.status).toBe(401)
    expect(a.body).toEqual(b.body)
    expect(a.body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('5 wrong tries lock the account for 10 minutes, even the right password', async () => {
    const wrong = () => call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'nope-nope' })
    for (let i = 0; i < 4; i++) expect((await wrong()).status).toBe(401)
    const fifth = await wrong()
    expect(fifth.status).toBe(423)
    expect(fifth.body.error.code).toBe('ACCOUNT_LOCKED')
    const retryIn = new Date(fifth.body.error.details.retryAt) - Date.now()
    expect(retryIn).toBeGreaterThan(9 * 60_000)
    expect(retryIn).toBeLessThanOrEqual(10 * 60_000)
    // O1 shows the time on the salon's clock, before anyone is logged in
    expect(fifth.body.error.details.timezone).toBe('Asia/Kolkata')
    expect((await wrong()).body.error.details.timezone).toBe('Asia/Kolkata')

    const right = await call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    expect(right.status).toBe(423)

    // after the lock ends the right password works and the counter is clean
    await Owner.updateOne({ email: 'meera@example.com' }, { $set: { lockedUntil: new Date(Date.now() - 1000) } })
    expect((await call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })).status).toBe(200)
    expect((await Owner.findOne({ email: 'meera@example.com' })).failedLogins).toBe(0)
  })

  it('a successful login resets earlier wrong tries', async () => {
    await call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'nope-nope' })
    await call(jar(), 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    expect((await Owner.findOne({ email: 'meera@example.com' })).failedLogins).toBe(0)
  })
})

describe('session', () => {
  it('no cookie → 401 UNAUTHENTICATED; refresh gives a new access cookie', async () => {
    expect((await call(jar(), 'GET', '/auth/me')).body.error.code).toBe('UNAUTHENTICATED')
    const j = jar()
    await call(j, 'POST', '/auth/signup', signupBody())
    delete j.cookies.access // access expired after 15 min
    expect((await call(j, 'GET', '/auth/me')).status).toBe(401)
    expect((await call(j, 'POST', '/auth/refresh')).status).toBe(200)
    expect((await call(j, 'GET', '/auth/me')).status).toBe(200)
  })

  it('logout clears cookies', async () => {
    const j = jar()
    await call(j, 'POST', '/auth/signup', signupBody())
    expect((await call(j, 'POST', '/auth/logout')).status).toBe(204)
    expect(j.cookies.access).toBeUndefined()
    expect(j.cookies.refresh).toBeUndefined()
  })

  it('logout ?all=true kills the refresh cookie on every other device', async () => {
    const phone = jar()
    const laptop = jar()
    await call(phone, 'POST', '/auth/signup', signupBody())
    await call(laptop, 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    expect((await call(phone, 'POST', '/auth/logout?all=true')).status).toBe(204)
    const r = await call(laptop, 'POST', '/auth/refresh')
    expect(r.status).toBe(401)
  })

  it('"log out everywhere" on phone A: the very next request of device B is a 401', async () => {
    const a = jar()
    const b = jar()
    await call(a, 'POST', '/auth/signup', signupBody())
    await call(b, 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    const PATHS = ['/owner/today', '/auth/me', '/auth/socket-token']
    for (const path of PATHS) expect((await call(b, 'GET', path)).status).toBe(200)

    await call(a, 'POST', '/auth/logout?all=true')
    for (const path of PATHS) {
      const r = await call(b, 'GET', path) // B still has its access cookie, not 15 minutes old
      expect([path, r.status, r.body.error?.code]).toEqual([path, 401, 'UNAUTHENTICATED'])
    }
    // Logging in again works, and a plain "log out" leaves other devices alone.
    await call(a, 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    await call(b, 'POST', '/auth/login', { email: 'meera@example.com', password: 'salon-pass-123' })
    await call(a, 'POST', '/auth/logout')
    expect((await call(b, 'GET', '/owner/today')).status).toBe(200)
  })

  it('an account that no longer exists is logged out', async () => {
    const j = jar()
    await call(j, 'POST', '/auth/signup', signupBody())
    await Owner.deleteMany({})
    expect((await call(j, 'GET', '/owner/today')).status).toBe(401)
  })

  it('socket token lasts 60 seconds', async () => {
    const j = jar()
    await call(j, 'POST', '/auth/signup', signupBody())
    const r = await call(j, 'GET', '/auth/socket-token')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ token: expect.any(String), expiresIn: 60 })
  })
})

describe('rate limit', () => {
  it('11th login try from one IP in 10 minutes → 429', async () => {
    const { s, base: url } = await start() // default limit: 10 per 10 min
    try {
      const results = []
      for (let i = 0; i < 11; i++) results.push((await call(null, 'POST', '/auth/login', { email: 'x@example.com', password: 'whatever' }, url)).status)
      expect(results.slice(0, 10).every((st) => st === 401)).toBe(true)
      expect(results[10]).toBe(429)
    } finally {
      s.close()
    }
  })
})
