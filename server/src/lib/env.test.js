// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { envProblems } from './env.js'

const NAMES = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'BOOKING_LINK_SECRET', 'JOBS_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'CLIENT_URL']
const good = Object.fromEntries(NAMES.map((n) => [n, `hidden-${n.toLowerCase()}`]))

describe('envProblems', () => {
  it('everything is there: nothing to say', () => expect(envProblems(good)).toEqual([]))

  it.each(NAMES)('%s missing, empty or only spaces', (name) => {
    for (const value of [undefined, '', '  ']) expect(envProblems({ ...good, [name]: value })).toEqual([`${name} is missing`])
  })

  it('Razorpay and Resend need their keys only when they are switched on', () => {
    expect(envProblems({ ...good, PAYMENT_PROVIDER: 'razorpay', EMAIL_TRANSPORT: 'resend' })).toEqual(['RAZORPAY_KEY_ID is missing', 'RAZORPAY_KEY_SECRET is missing', 'RESEND_API_KEY is missing'])
    expect(envProblems({ ...good, PAYMENT_PROVIDER: 'demo', EMAIL_TRANSPORT: 'log' })).toEqual([])
  })

  it('a wrong choice is named without repeating it: it could be a key in the wrong field', () => {
    expect(envProblems({ ...good, PAYMENT_PROVIDER: 'hidden-key', EMAIL_TRANSPORT: 'hidden-key' })).toEqual(['PAYMENT_PROVIDER must be demo or razorpay', 'EMAIL_TRANSPORT must be log or resend'])
  })
})

describe('npm start', () => {
  // The real start file in its own process, with only these values.
  const start = (env) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../index.js', import.meta.url))], { env: { PATH: process.env.PATH, PORT: '0', ...env }, encoding: 'utf8', timeout: 20_000 })
    return { code: r.status, out: r.stdout + r.stderr }
  }

  it('stops with the names of what is missing and prints no value', () => {
    const { JOBS_SECRET, CLIENT_URL, ...rest } = good
    const r = start(rest)
    expect(r.code).toBe(1)
    expect(r.out).toContain('- JOBS_SECRET is missing\n- CLIENT_URL is missing')
    expect(r.out).not.toContain('hidden-')
  })

  it('no database: stops, and nothing of MONGODB_URI is in the log', () => {
    // An unescaped "@" makes the driver take the end of the password for the host, and its message repeats that.
    const r = start({ ...good, MONGODB_URI: ['mongodb+srv:/', ['user', 'hidden@hidden-pass.invalid'].join(':'), 'db'].join('/') })
    expect(r.code).toBe(1)
    expect(r.out).toContain('Could not connect to MongoDB')
    expect(r.out).not.toContain('hidden')
  }, 25_000)
})
