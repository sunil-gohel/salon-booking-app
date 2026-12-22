import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerAll, manageData, offline, ok, openPage, refuse } from '../test/salon.jsx'

beforeAll(() => import('./ManagePage.jsx')) // the page is lazy; loading it takes real time, and the clock below is a fake
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], now: new Date('2026-12-14T02:00:00Z') }) })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const h1 = () => screen.getByRole('heading', { level: 1 }).textContent
// A hold that ends at one fixed moment, while the server's clock (`now`) runs on.
function held({ minutes = 9.7, phoneFastBy = 0, ...over } = {}) {
  const server = () => Date.now() - phoneFastBy
  const end = new Date(server() + minutes * 60_000).toISOString()
  return () => {
    const data = manageData({ status: 'held', payment: { mode: 'advance' }, now: new Date(server()).toISOString(), ...over })
    data.booking.holdExpiresAt = end
    return ok(data)()
  }
}
const gets = (f) => f.mock.calls.filter(([, o]) => o.method === 'GET').length
const RAZORPAY = { orderId: 'order_1', keyId: 'rzp_test_x', amountPaise: 20000 }

/** As after the popup on C7: the state says how it ended. */
async function open(manage, state) {
  const f = answerAll({ manage, demoPay: ok({ ok: true }) })
  const r = await openPage({ pathname: '/m/tok.1', state })
  await pass(200)
  return Object.assign(r, { f })
}

describe('C9 booking confirmed (simple page)', () => {
  it('visit, what to pay, cancel rule, and the link to keep', async () => {
    const { f } = await open(ok(manageData()))
    expect(h1()).toBe('Booking confirmed')
    for (const text of ['Mon 14 Dec · 10:30 am – 12:15 pm · Shreya', 'Haircut', 'Total · 1h 45m', '₹2,000', 'Pay ₹2,000 at the salon', 'Free cancellation until 8:30 am on Mon 14 Dec.']) expect(screen.getByText(text), text).toBeTruthy()
    expect(screen.getByRole('link', { name: /\/m\/tok\.1$/ }).getAttribute('href')).toBe('/m/tok.1')
    expect(screen.queryByRole('link', { name: /^Edit/ })).toBeNull()
    await pass(10_000)
    expect(gets(f)).toBe(1) // nothing to wait for
  })

  it('advance paid: what is paid and what is left', async () => {
    await open(ok(manageData({ payment: { mode: 'advance', paidPaise: 20000, dueAtSalonPaise: 180000 } })))
    expect(screen.getByText('Paid ₹200 · At salon ₹1,800')).toBeTruthy()
  })

  it('copies the link', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await open(ok(manageData()))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })))
    expect(writeText).toHaveBeenCalledWith('http://localhost:3000/m/tok.1')
    expect(screen.getByText('Link copied')).toBeTruthy()
  })
})

describe('C8 after the payment popup', () => {
  it('paid: asks every 2 seconds until the webhook has confirmed it', async () => {
    const { f } = await open([held(), held(), ok(manageData({ payment: { mode: 'advance', paidPaise: 20000, dueAtSalonPaise: 180000 } }))], { outcome: 'paid' })
    expect(h1()).toBe('Checking your payment')
    await pass(2000)
    expect(gets(f)).toBe(2)
    await pass(2000)
    expect(h1()).toBe('Booking confirmed')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })) // so that it is read
    await pass(10_000)
    expect(gets(f)).toBe(3)
  })

  it('stops after 30 seconds, says so, and "Check again" starts over', async () => {
    const { f } = await open(held(), { outcome: 'paid' })
    await pass(60_000)
    expect(gets(f)).toBe(16)
    expect(screen.getByText('Your payment is not confirmed yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pay at salon instead' })).toBeNull() // it may have been paid already
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await pass(100)
    expect(gets(f)).toBe(17)
  })

  it('the timer runs on the server\'s clock and is said once a minute', async () => {
    await open(held({ phoneFastBy: 3 * 3600_000 }), { outcome: 'cancelled' })
    expect(screen.getByText('Slot held for you · 09:42 left')).toBeTruthy()
    const live = screen.getByText('10 minutes left')
    expect(live.getAttribute('aria-live')).toBe('polite')
    await pass(41_000)
    expect(screen.getByText('Slot held for you · 09:01 left')).toBeTruthy()
    expect(live.textContent).toBe('10 minutes left')
    await pass(2000)
    expect(live.textContent).toBe('9 minutes left')
  })

  it('closed without paying: pay at salon instead', async () => {
    let done = false
    const { f } = await open((q, body, method) => { if (method === 'POST') done = true; return (done ? ok(manageData()) : held())() }, { outcome: 'cancelled' })
    expect(h1()).toBe('Payment cancelled')
    const button = screen.getByRole('button', { name: 'Pay at salon instead' })
    fireEvent.click(button)
    fireEvent.click(button)
    await pass(100)
    expect(h1()).toBe('Booking confirmed')
    expect(f.mock.calls.filter(([, o]) => o.method === 'POST').map(([u]) => u)).toEqual(['/api/manage/tok.1/pay-at-salon'])
  })

  it('a salon that does not take pay at salon: not offered', async () => {
    await open(held({ can: { payAtSalon: false } }), { outcome: 'cancelled' })
    expect(screen.queryByRole('button', { name: 'Pay at salon instead' })).toBeNull()
  })

  it('try again: the same order, no new booking; paid → checks again', async () => {
    const popup = { open: vi.fn(), on: vi.fn() }
    vi.stubGlobal('Razorpay', vi.fn(function (o) { popup.options = o; return popup }))
    const { f } = await open(held(), { outcome: 'cancelled', razorpay: RAZORPAY })
    fireEvent.click(screen.getByRole('button', { name: 'Try payment again' }))
    await pass(10)
    expect(popup.options.order_id).toBe('order_1')
    fireEvent.click(screen.getByRole('button', { name: 'Pay at salon instead' })) // not both at once
    await act(async () => popup.options.handler({}))
    expect(h1()).toBe('Checking your payment')
    expect(f.mock.calls.every(([u]) => u.endsWith('/manage/tok.1'))).toBe(true)
  })

  it('demo: failed, tried again in the sheet, paid', async () => {
    const { f } = await open(held(), { outcome: 'failed', razorpay: { ...RAZORPAY, demo: true } })
    expect(h1()).toBe('Payment failed')
    expect(screen.getByText('No money was taken')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try payment again' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pay ₹200 (demo)' })))
    await pass(10)
    expect(h1()).toBe('Checking your payment')
    expect(f.mock.calls.filter(([, o]) => o.method === 'POST').map(([u]) => u)).toEqual(['/api/payments/demo/complete'])
  })

  it('demo: the sheet closes when the hold is over', async () => {
    await open(held({ minutes: 1 }), { outcome: 'failed', razorpay: { ...RAZORPAY, demo: true } })
    fireEvent.click(screen.getByRole('button', { name: 'Try payment again' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    await pass(61_000)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opened later from the link: not finished, nobody knows why', async () => {
    await open(held())
    expect(h1()).toBe('Payment not finished')
  })

  it('after a reload checkout.js is gone: no dead button, and no script on this page', async () => {
    await open(held(), { outcome: 'cancelled', razorpay: RAZORPAY })
    expect(screen.queryByRole('button', { name: 'Try payment again' })).toBeNull()
    expect(document.querySelector('script[src*=razorpay]')).toBeNull()
  })

  it('the hold ends while the page is open: asks once more, then says so', async () => {
    const { f } = await open([...Array(16).fill(held({ minutes: 1 })), ok(manageData({ status: 'expired' }))], { outcome: 'cancelled' })
    await pass(40_000)
    const before = gets(f)
    await pass(21_000)
    expect(gets(f)).toBe(before + 1)
    expect(h1()).toBe('Your 10 minutes are over')
    expect(screen.getByRole('link', { name: 'Pick a new time' }).getAttribute('href')).toBe('/s/glow-studio/book')
  })

  it('the money came after the time was given away: says so, and who to call', async () => {
    await open(ok(manageData({ status: 'expired', can: { rebook: true, refund: true } })))
    expect(screen.getByText('Your payment came after the time was released')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call salon' })).toBeTruthy()
  })

  it('a wrong link', async () => {
    await open(refuse(404, 'NOT_FOUND'))
    expect(h1()).toBe('Booking not found')
  })

  it('no connection: message and Retry; lost for a moment while waiting: goes on', async () => {
    await open([offline, held(), offline, ok(manageData())], { outcome: 'paid' })
    expect(screen.getByRole('alert').textContent).toContain('No connection')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await pass(100)
    expect(h1()).toBe('Checking your payment')
    await pass(2000)
    expect(h1()).toBe('Checking your payment')
    await pass(2000)
    expect(h1()).toBe('Booking confirmed')
  })

  it('cancelled', async () => {
    await open(ok(manageData({ status: 'cancelled' })))
    expect(h1()).toBe('This booking is cancelled')
  })
})
