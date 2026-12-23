// Shared setup for integration tests: in-memory MongoDB + the real app on a random port.
// Only Date is faked (vi.useFakeTimers({ toFake: ['Date'] })), so fetch and the
// MongoDB driver keep real timers while "now" is fixed.
import { once } from 'node:events'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { attachSocket } from '../socket.js'
import { signAccess } from '../lib/auth.js'
import { Owner } from '../models/index.js'
import { seedDemoSalon } from '../seed/demoSalon.js'
import { emailsSettled, outbox } from '../services/email.js'
import { zonedToUtc } from '../lib/time.js'

/**
 * Starts an app or http server on a free port, on 127.0.0.1 only. With listen(0) alone it listens on every address, and then
 * another program (a mongod of another test file) can still get the same port on 127.0.0.1 and would answer instead.
 */
export async function listen(app) {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

export const IST = 'Asia/Kolkata'
export const MONDAY = '2026-12-21' // Glow Studio open; Shreya 10–19 (break 13–14), Ravi 12–20

export const at = (hhmm, date = MONDAY) => {
  const [h, m] = hhmm.split(':').map(Number)
  return zonedToUtc(date, h * 60 + m, IST)
}

// All tests share one IP and a clock that restarts at 10:05, so real limits would add up.
// rateLimits.integration.test.js tests the real numbers.
const high = { max: 1_000_000, windowMs: 60_000 }
export const NO_LIMITS = { booking: high, demoPay: high, manageRead: high, manage: high, general: high }

export const TEST_ENV = {
  JWT_ACCESS_SECRET: 'access-secret',
  JWT_REFRESH_SECRET: 'refresh-secret',
  BOOKING_LINK_SECRET: 'link-secret',
  JOBS_SECRET: 'jobs-secret-for-tests',
  RAZORPAY_WEBHOOK_SECRET: 'webhook-secret-for-tests',
  CLIENT_URL: 'http://localhost:5180',
  PAYMENT_PROVIDER: '', // = demo; never a real payment from a test
  EMAIL_TRANSPORT: 'log', // never a real email from a test
  EMAIL_TEST_TO: '',
  ORIGIN_SECRET: '',
}

// An empty database with all indexes, before every test. Indexes are built once per file and only
// the documents are deleted: dropping the database each time leaves MongoDB so many old files
// that it needs more than 10 s to shut down after a long test file.
let indexed = false
export async function resetDb() {
  const models = mongoose.modelNames().map((n) => mongoose.model(n))
  if (!indexed) await Promise.all(models.map((m) => m.syncIndexes()))
  indexed = true
  await Promise.all(models.map((m) => m.deleteMany({})))
}

/**
 * Call once at the top of a test file. Returns a context object whose fields
 * (base, demo, other) are filled before each test.
 * @param {() => object} [appOptions] options for createApp, built per file (e.g. a fake Razorpay)
 */
export function useTestApp(appOptions = () => ({})) {
  const ctx = {}
  let mongod, server

  beforeAll(async () => {
    Object.assign(process.env, TEST_ENV)
    mongod = await MongoMemoryServer.create()
    await mongoose.connect(mongod.getUri())
    server = await listen(createApp({ limits: NO_LIMITS, ...appOptions() }))
    ctx.io = attachSocket(server)
    ctx.origin = `http://127.0.0.1:${server.address().port}`
    ctx.base = `${ctx.origin}/api`
  }, 120_000)

  afterAll(async () => {
    await ctx.io?.close() // also closes the http server
    await mongoose.disconnect()
    await mongod?.stop()
  })

  beforeEach(async () => {
    outbox.length = 0
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at('10:05'))
    await resetDb()
    ctx.demo = await seedDemoSalon()
    ctx.other = await seedDemoSalon({ slug: 'other-salon' })
    await createOwners(ctx.demo.salon, ctx.other.salon)
  })

  afterEach(async () => {
    await emailsSettled() // background emails must not leak into the next test
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  return ctx
}

export const setNow = (hhmm, date = MONDAY) => vi.setSystemTime(at(hhmm, date))

// fetch → { status, body } (body parsed when there is one)
export async function call(url, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed }
}

// The guard looks the owner up, so they must exist. Their id is the salon's id: easy to find again.
export const createOwners = (...salons) => Owner.create(salons.map((s) => ({
  _id: s._id, salonId: s._id, name: 'Owner', email: `${s.slug}@example.com`, passwordHash: 'not-used',
})))

// Headers of a logged-in owner of this salon. Fresh per request: tests move the clock, access lives 15 min.
export const ownerHeaders = (salon) => ({ cookie: `access=${signAccess({ _id: salon._id, salonId: salon._id, tokenVersion: 0 })}` })
