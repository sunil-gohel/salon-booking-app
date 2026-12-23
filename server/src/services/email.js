// Sends one email. EMAIL_TRANSPORT picks how:
//   log    (default) nothing leaves the machine; the last 100 emails wait in `outbox` (tests, local work).
//          Prints the subject only. With NODE_ENV=development (npm run dev) the links too: there is no other way to follow them.
//   resend real email through Resend's REST API with Node's fetch, no package
// An email is never worth a failed booking: sendEmail() answers true or false and never throws.
const DEFAULT_FROM = 'SalonBook <onboarding@resend.dev>'
const KEEP = 100
export const outbox = []

const transports = {
  async log({ idempotencyKey, ...message }) {
    outbox.push(message)
    if (outbox.length > KEEP) outbox.shift()
    if (process.env.NODE_ENV !== 'test') console.log(`[email] ${message.subject}`) // no address, link or token in logs
    if (process.env.NODE_ENV === 'development') for (const link of message.text.match(/https?:\/\/\S+/g) ?? []) console.log(link)
  },
  async resend({ to, idempotencyKey, ...message }) {
    const key = process.env.RESEND_API_KEY
    if (!key) throw new Error('RESEND_API_KEY is missing in server/.env')
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        // Resend drops a second email with the same key: safe to retry after a timeout.
        ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
      },
      body: JSON.stringify({ to: [to], ...message }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(`Resend answered ${res.status} ${data?.message ?? ''}`.trim())
    }
  },
}

/** @param {boolean} [personal]  opens an account (password reset): never goes to another inbox than its own */
export async function sendEmail({ to, subject, html, text, idempotencyKey, personal = false }) {
  try {
    const name = process.env.EMAIL_TRANSPORT || 'log'
    if (!Object.hasOwn(transports, name)) throw new Error('EMAIL_TRANSPORT must be log or resend')
    // Resend's free test sender only delivers to our own address, so all emails can go to one inbox.
    const testTo = process.env.EMAIL_TEST_TO?.trim()
    if (personal && testTo && testTo.toLowerCase() !== to.toLowerCase()) throw new Error('EMAIL_TEST_TO is another inbox')
    await transports[name]({
      from: process.env.EMAIL_FROM || DEFAULT_FROM,
      to: testTo || to,
      subject: testTo ? `[to: ${to}] ${subject}` : subject,
      html,
      text,
      ...(idempotencyKey && { idempotencyKey }),
    })
    return true
  } catch (err) {
    console.error(`Email "${subject}" not sent: ${err.message}`)
    return false
  }
}

// Emails run after the answer: a slow email service must not slow down a customer or the
// Razorpay webhook. `emailsSettled` lets tests wait for them.
const running = new Set()
export function inBackground(promise) {
  const p = promise.catch((err) => console.error(`Email failed: ${err.message}`)).finally(() => running.delete(p))
  running.add(p)
}
export const emailsSettled = () => Promise.all(running)
