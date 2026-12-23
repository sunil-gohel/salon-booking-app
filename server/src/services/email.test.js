import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { outbox, sendEmail } from './email.js'

// Transports, without any network: global fetch is replaced.
const mail = { to: 'priya@example.com', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' }
let fetchMock
beforeEach(() => {
  outbox.length = 0
  for (const k of ['EMAIL_TRANSPORT', 'EMAIL_FROM', 'EMAIL_TEST_TO', 'RESEND_API_KEY']) vi.stubEnv(k, '')
  fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'e1' }) })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })
const useResend = () => { vi.stubEnv('EMAIL_TRANSPORT', 'resend'); vi.stubEnv('RESEND_API_KEY', 'key-for-tests') }

describe('sendEmail', () => {
  it('log (the default): kept in memory, no network', async () => {
    expect(await sendEmail(mail)).toBe(true)
    expect(outbox).toEqual([{ ...mail, from: 'SalonBook <onboarding@resend.dev>' }])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  describe('what log prints', () => {
    const link = 'https://salon.test/owner/reset-password#token=secret-token'
    const printed = async (env) => {
      vi.stubEnv('NODE_ENV', env)
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await sendEmail({ ...mail, html: `<a href="${link}">Go</a>`, text: `Go: ${link}` })
      return log.mock.calls.flat().join('\n')
    }
    it.each(['production', '', 'staging'])('NODE_ENV "%s": the subject only, never a link, token or address', async (env) => {
      expect(await printed(env)).toBe('[email] Hello')
    })
    it('only "development" (npm run dev) prints the link: without it nobody could follow it there', async () => {
      expect(await printed('development')).toBe(`[email] Hello\n${link}`)
    })
  })

  it('log keeps the last 100 only', async () => {
    for (let i = 0; i < 105; i++) await sendEmail({ ...mail, subject: `#${i}` })
    expect(outbox).toHaveLength(100)
    expect(outbox.at(-1).subject).toBe('#104')
  })

  it('resend: one POST with the key, sender and idempotency key', async () => {
    useResend()
    vi.stubEnv('EMAIL_FROM', 'Glow <hi@glow.test>')
    expect(await sendEmail({ ...mail, idempotencyKey: 'reminder/b1' })).toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ authorization: 'Bearer key-for-tests', 'idempotency-key': 'reminder/b1' })
    expect(JSON.parse(init.body)).toEqual({ from: 'Glow <hi@glow.test>', to: ['priya@example.com'], subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' })
    expect(outbox).toEqual([])
  })

  it('EMAIL_TEST_TO: every email goes there and names the real receiver', async () => {
    vi.stubEnv('EMAIL_TEST_TO', 'me@test.dev')
    await sendEmail(mail)
    expect(outbox[0]).toMatchObject({ to: 'me@test.dev', subject: '[to: priya@example.com] Hello' })
    useResend()
    await sendEmail(mail)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ to: ['me@test.dev'], subject: '[to: priya@example.com] Hello' })
  })

  it('EMAIL_TEST_TO and a personal email: only to its own inbox, otherwise it is not sent at all', async () => {
    useResend()
    vi.stubEnv('EMAIL_TEST_TO', 'me@test.dev')
    expect(await sendEmail({ ...mail, personal: true })).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    const logged = console.error.mock.calls.flat().join(' ')
    expect(logged).not.toMatch(/priya|me@test/)
    expect(await sendEmail({ ...mail, to: 'Me@Test.dev', personal: true })).toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual(['me@test.dev'])
    vi.stubEnv('EMAIL_TEST_TO', '')
    expect(await sendEmail({ ...mail, personal: true })).toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).to).toEqual(['priya@example.com'])
  })

  it('never throws: network error, refusal, missing key, unknown transport → false + log without the key', async () => {
    useResend()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await sendEmail(mail)).toBe(false)
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'not allowed' }) })
    expect(await sendEmail(mail)).toBe(false)
    expect(console.error.mock.calls.flat().join(' ')).toMatch(/offline[\s\S]*403/)
    expect(console.error.mock.calls.flat().join(' ')).not.toContain('key-for-tests')

    fetchMock.mockClear()
    vi.stubEnv('RESEND_API_KEY', '')
    expect(await sendEmail(mail)).toBe(false)
    vi.stubEnv('EMAIL_TRANSPORT', 'pigeon')
    expect(await sendEmail(mail)).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
