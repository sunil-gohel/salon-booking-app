import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerAll, dayData, manageData, offline, ok, openPage, refuse } from '../test/salon.jsx'

beforeAll(() => import('./ManagePage.jsx')) // the page is lazy; loading it takes real time, and the clock below is a fake
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], now: new Date('2026-12-14T02:00:00Z') }) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); sessionStorage.clear() })

const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const h1 = () => screen.getByRole('heading', { level: 1 }).textContent
const banner = (title) => screen.getByText(title, { exact: false }).closest('[role=status], [role=alert]')
const button = (name) => screen.queryByRole('button', { name })
const tap = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await pass(20) }
const link = (name) => screen.getByRole('link', { name })
const buttons = () => screen.getAllByRole('button').map((b) => b.textContent || b.getAttribute('aria-label'))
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
const gets = (f) => f.mock.calls.filter(([u, o]) => o.method === 'GET' && u.includes('/manage/')).length
const posts = (f) => f.mock.calls.filter(([, o]) => o.method === 'POST').map(([u, o]) => [u, o.body && JSON.parse(o.body)])
const RAZORPAY = { orderId: 'order_1', keyId: 'rzp_test_x', amountPaise: 20000 }
const DEMO = { ...RAZORPAY, demo: true }
const PRIYA = { name: 'Priya Shah', phone: '+919825012345', email: 'priya@example.com' }
const PAID = { mode: 'advance', paidPaise: 20000, dueAtSalonPaise: 180000 }
const expired = (over) => ok(manageData({ status: 'expired', payment: { mode: 'advance' }, ...over }))
const paidLate = (over) => expired({ latePayment: { amountPaise: 20000 }, can: { rebook: true, refund: true }, ...over })

/** As after the popup on C7: the state says how it ended. */
async function open(manage, state, answers = {}) {
  const f = answerAll({ manage, demoPay: ok({ ok: true }), ...answers })
  const r = await openPage({ pathname: '/m/tok.1', state })
  await pass(200)
  return Object.assign(r, { f })
}
/** GET answers `before` until a POST has been sent, then `after`. */
const until = (before, after) => {
  let done = false
  return (q, body, method) => { if (method === 'POST') done = true; return (done ? after : before)() }
}

describe('C9 booked', () => {
  const booked = ok(manageData({ payment: PAID }))

  it('what is booked, what is paid, and what to do next', async () => {
    const { f } = await open(booked, { customer: PRIYA })
    expect(h1()).toBe("You're booked!")
    expect(banner('Booking confirmed').textContent).toBe('Booking confirmedMon 14 Dec · 10:30 am with Shreya at Glow Studio.')
    for (const text of ['Glow Studio · Navrangpura', 'Mon 14 Dec · 10:30 am – 12:15 pm · Shreya', 'Total · 1h 45m', '₹200 paid · ₹1,800 to pay at the salon', 'We emailed your booking link to priya@example.com. Bookmark this page to change or cancel later.']) expect(screen.getByText(text), text).toBeTruthy()
    expect(link(/^Get directions/).getAttribute('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Glow Studio, 12 CG Road, Navrangpura, Ahmedabad')}`)
    expect(screen.queryByText(/^Step/)).toBeNull()
    await pass(10_000)
    expect(gets(f)).toBe(1) // nothing to wait for
  })

  it('no email given: does not claim to have sent one', async () => {
    await open(ok(manageData()), { customer: { ...PRIYA, email: undefined } })
    expect(document.body.textContent).not.toContain('emailed')
    expect(screen.getByText('₹2,000 to pay at the salon')).toBeTruthy()
  })

  it('"Add to calendar" downloads an .ics file', async () => {
    const files = [], names = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob) => { files.push(blob); return 'blob:visit' }, revokeObjectURL: vi.fn() }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push([this.download, this.href]) })
    await open(booked, { customer: PRIYA })
    await tap('Add to calendar')
    expect(names).toEqual([['glow-studio-visit.ics', 'blob:visit']])
    expect(files[0].type).toBe('text/calendar;charset=utf-8')
    const text = await files[0].text()
    expect(text).toContain('DTSTART:20261214T050000Z')
    expect(text).not.toContain('tok.1') // a shared calendar must not be able to cancel
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('"Manage booking" opens C10; back is C9 again', async () => {
    const r = await open(booked, { customer: PRIYA })
    fireEvent.click(link('Manage booking'))
    await pass(20)
    expect(h1()).toBe('Your booking')
    expect(r.state.location.pathname).toBe('/m/tok.1')
    await tap('Back')
    expect(h1()).toBe("You're booked!")
  })
})

describe('C10 manage, from the link in the email', () => {
  it('nothing has happened yet: no banner, and the refund rule next to "Cancel booking"', async () => {
    await open(ok(manageData({ payment: PAID })))
    expect(h1()).toBe('Your booking')
    expect(document.activeElement).toBe(document.body) // opened by its link: starts at the top
    expect(screen.queryByText('Booking confirmed')).toBeNull()
    expect(buttons()).toEqual(['Back to salon', "Yes, I'm coming", 'Cancel booking'])
    expect(screen.getByText('₹200 paid · ₹1,800 at the salon')).toBeTruthy()
    expect(screen.getByText('Free cancellation until 8:30 am today (2 hours before). Your ₹200 advance is refunded.')).toBeTruthy()
  })

  it('another day, nothing paid: the date, and no word about a refund', async () => {
    await open(ok(manageData({ now: '2026-12-13T10:00:00Z' })))
    expect(screen.getByText('Free cancellation until 8:30 am on Mon 14 Dec (2 hours before).')).toBeTruthy()
  })

  it('"Yes, I\'m coming": told once, then thanked, and it can still be cancelled', async () => {
    const { f } = await open(until(ok(manageData()), ok(manageData({ confirmedByCustomer: true }))))
    const yes = button("Yes, I'm coming")
    fireEvent.click(yes)
    fireEvent.click(yes)
    await pass(100)
    expect(posts(f).map(([u]) => u)).toEqual(['/api/manage/tok.1/confirm'])
    const thanks = banner("Thanks — the salon knows you're coming")
    expect(thanks.getAttribute('role')).toBe('status')
    const heading = screen.getByRole('heading', { level: 1 })
    expect(document.activeElement).toBe(heading) // the button is gone
    expect(document.getElementById(heading.getAttribute('aria-describedby'))).toBe(thanks) // and the news is read with it
    expect(buttons()).toEqual(['Back to salon', 'Cancel booking'])
    expect(screen.getByText(/^Free cancellation until 8:30 am today/)).toBeTruthy()
  })

  it('cancel: asks first, "Keep my booking" changes nothing', async () => {
    const { f } = await open(until(ok(manageData({ payment: PAID })), ok(manageData({ status: 'cancelled', payment: PAID, cancelledBy: 'customer', refund: { pending: true, amountPaise: 20000 } }))))
    await tap('Cancel booking')
    const sheet = screen.getByRole('dialog', { name: 'Cancel this booking?' })
    expect(sheet.textContent).toBe("Cancel this booking?Mon 14 Dec · 10:30 am with ShreyaYou'll get your ₹200 backRefunds reach your bank or UPI in 5–7 working days.Yes, cancel bookingKeep my booking")
    // The focus starts on the question, and the money is read with it.
    expect(document.activeElement.textContent).toBe('Cancel this booking?')
    expect(document.getElementById(document.activeElement.getAttribute('aria-describedby')).textContent).toContain("You'll get your ₹200 back")
    await tap('Keep my booking')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement.textContent).toBe('Cancel booking')
    expect(posts(f)).toEqual([])

    await tap('Cancel booking')
    await tap('Yes, cancel booking') // the second half of a double tap
    expect(posts(f)).toEqual([])
    await pass(600)
    await tap('Yes, cancel booking')
    expect(posts(f).map(([u]) => u)).toEqual(['/api/manage/tok.1/cancel'])
    expect(banner('Booking cancelled').textContent).toContain('Your ₹200 refund is on its way (5–7 working days).')
    expect(link('Book again').getAttribute('href')).toBe('/s/glow-studio/book?services=a1,a2')
  })

  it('the cutoff passed while the page was open: says why, and offers the call', async () => {
    const late = ok(manageData({ can: { cancel: false } }))
    let n = 0
    await open((q, body, method) => (method === 'POST' ? (n++, refuse(409, 'CUTOFF_PASSED', 'Please call the salon.')) : n ? late : ok(manageData()))())
    await tap('Cancel booking')
    expect(screen.getByRole('dialog').textContent).toContain('You have nothing to pay') // no advance was paid
    await pass(600)
    await tap('Yes, cancel booking')
    expect(screen.getByRole('alert').textContent).toContain('Please call the salon.')
    expect(link('Call salon')).toBeTruthy()
  })

  it('after the cutoff: "Cancel booking" is gone, "Call salon" takes its place', async () => {
    await open(ok(manageData({ can: { cancel: false }, now: '2026-12-14T03:30:00Z' })))
    expect(banner('Free cancellation ended at 8:30 am').textContent).toBe('Free cancellation ended at 8:30 amTo change plans now, please call the salon.')
    expect(buttons()).toEqual(['Back to salon'])
    expect(link('Call salon').getAttribute('href')).toBe('tel:+919800000000')
    expect(link(/^Get directions/)).toBeTruthy()
  })

  it.each([
    [{ refund: { pending: false, amountPaise: 20000 }, cancelledBy: 'customer' }, 'Booking cancelled', 'Your ₹200 was refunded.', false],
    [{ refund: { pending: true, delayed: true, amountPaise: 20000 }, cancelledBy: 'customer' }, 'Booking cancelled', 'taking longer than usual. Please call the salon.', true],
    [{ refund: { pending: true, amountPaise: 20000 }, cancelledBy: 'salon' }, 'The salon cancelled your booking', 'refund is on its way', true],
    [{ cancelledBy: 'customer' }, 'Booking cancelled', 'You have nothing to pay.', false],
  ])('cancelled %j', async (over, title, message, call) => {
    await open(ok(manageData({ status: 'cancelled', ...over })))
    expect(banner(title).textContent).toContain(message)
    expect(Boolean(screen.queryByRole('link', { name: 'Call salon' }))).toBe(call)
  })
})

describe('C8 waiting for the payment', () => {
  it('asks every 2 seconds until the webhook has confirmed it', async () => {
    const { f } = await open([held(), held(), ok(manageData({ payment: PAID }))], { outcome: 'paid', razorpay: RAZORPAY })
    expect(h1()).toBe('Payment')
    expect(screen.getByText('Step 4 of 4')).toBeTruthy()
    expect(banner('Confirming your payment…').textContent).toContain('Your slot is held · 09:42 left')
    expect(screen.getByText('Pay now ₹200 · At salon ₹1,800')).toBeTruthy()
    expect(screen.getByText('We check with Razorpay every few seconds. This usually takes under 30 seconds.')).toBeTruthy()
    await pass(2000)
    expect(gets(f)).toBe(2)
    await pass(2000)
    expect(h1()).toBe("You're booked!")
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })) // so that it is read
    await pass(10_000)
    expect(gets(f)).toBe(3)
  })

  it('after 30 seconds: every 10 seconds, other words, never "paid", and no second way to pay', async () => {
    const { f } = await open(held(), { outcome: 'paid', customer: PRIYA })
    await pass(29_900)
    expect(gets(f)).toBe(16)
    expect(banner('Still confirming — we will email you')).toBeTruthy()
    expect(button('Pay at salon instead')).toBeNull() // it may have been paid already
    await pass(20_000)
    expect(gets(f)).toBe(18)
    expect(document.querySelector('main').textContent).not.toMatch(/\bpaid\b/i)
  })

  it('without an email address it does not promise an email', async () => {
    await open(held(), { outcome: 'paid' })
    await pass(40_000)
    expect(banner('Still confirming your payment')).toBeTruthy()
    expect(document.body.textContent).not.toContain('email')
  })

  it('the hold ends meanwhile: never "You were not charged"; the late payment is found', async () => {
    let now = held({ minutes: 1 })
    await open((...a) => now(...a), { outcome: 'paid' })
    now = expired()
    await pass(80_000)
    expect(banner('Still confirming your payment')).toBeTruthy()
    expect(document.body.textContent).not.toContain('not charged')
    now = paidLate()
    await pass(10_000)
    expect(banner('Your payment came in after the hold ended')).toBeTruthy()
  })

  it('gives up after 20 minutes; "Check again" starts over', async () => {
    const { f } = await open(held(), { outcome: 'paid' })
    await pass(21 * 60_000)
    const before = gets(f)
    await pass(60_000)
    expect(gets(f)).toBe(before)
    await tap('Check again')
    expect(gets(f)).toBe(before + 1)
  })

  it('no connection: message and Retry; lost for a moment while waiting: goes on', async () => {
    await open([offline, held(), offline, ok(manageData())], { outcome: 'paid' })
    expect(screen.getByRole('alert').textContent).toContain('No connection')
    await tap('Try again')
    expect(banner('Confirming your payment…')).toBeTruthy()
    await pass(2000)
    expect(banner('Confirming your payment…')).toBeTruthy()
    await pass(2000)
    expect(h1()).toBe("You're booked!")
  })
})

describe('C8 not paid, the hold runs', () => {
  it('failed is red, closed is amber; both keep the time and say how long', async () => {
    const r = await open(held(), { outcome: 'failed', razorpay: DEMO })
    const red = banner("Payment didn't go through")
    expect(red.className).toContain('border-status-error')
    expect(red.getAttribute('role')).toBe('status')
    expect(red.textContent).toContain('No money was taken. If your bank shows a debit, it is refunded automatically in 5–7 days.')
    expect(banner('Your slot is still held').textContent).toContain('· 09:42 left')
    expect(buttons()).toEqual(['Back to salon', 'Try again · ₹200', 'Pay at salon instead'])
    expect(document.activeElement).toBe(document.body)

    await act(() => r.navigate('/m/tok.2', { state: { outcome: 'cancelled', razorpay: DEMO } }))
    await pass(100)
    const amber = banner('You closed the payment window')
    expect(amber.className).toContain('border-status-warning')
    expect(amber.textContent).toContain('Nothing was charged.')
    expect(banner('Slot held for you').textContent).toContain('· 09:42 left')
    expect(buttons()).toEqual(['Back to salon', 'Continue payment', 'Pay at salon instead'])
  })

  it("the timer runs on the server's clock, and is said only at 5 minutes and at 1 minute", async () => {
    await open(held({ minutes: 5.5, phoneFastBy: 3 * 3600_000 }), { outcome: 'cancelled', razorpay: DEMO })
    expect(banner('Slot held for you').textContent).toContain('· 05:30 left')
    const live = document.querySelector('[aria-live=polite]')
    const heard = []
    const spy = new MutationObserver(() => heard.push(live.textContent))
    spy.observe(live, { childList: true, characterData: true, subtree: true })
    // What changes every second is hidden from the screen reader, also inside the banner (a live region itself).
    expect(screen.getByText('· 05:30 left').getAttribute('aria-hidden')).toBe('true')
    await pass(29_000)
    expect(live.textContent).toBe('')
    await pass(2000)
    expect(live.textContent).toBe('5 minutes left to pay')
    await pass(230_000)
    expect(live.textContent).toBe('5 minutes left to pay')
    await pass(12_000)
    expect(live.textContent).toBe('1 minute left to pay')
    await pass(40_000)
    expect(heard).toEqual(['5 minutes left to pay', '1 minute left to pay'])
    spy.disconnect()
  })

  it('opened with 3 minutes left: says nothing about 5 minutes', async () => {
    await open(held({ minutes: 3 }), { outcome: 'cancelled' })
    await pass(5000)
    expect(document.querySelector('[aria-live=polite]').textContent).toBe('')
  })

  it.each(['failed', 'cancelled'])('%s → pay at salon instead, booked with one tap', async (outcome) => {
    const { f } = await open(until(held(), ok(manageData())), { outcome, razorpay: DEMO })
    const salon = button('Pay at salon instead')
    fireEvent.click(salon)
    fireEvent.click(salon)
    await pass(100)
    expect(h1()).toBe("You're booked!")
    expect(posts(f).map(([u]) => u)).toEqual(['/api/manage/tok.1/pay-at-salon'])
  })

  it.each([['failed', 'Try again · ₹200'], ['cancelled', 'Continue payment']])('%s, a salon that does not take pay at salon: not offered', async (outcome, pay) => {
    await open(held({ can: { payAtSalon: false } }), { outcome, razorpay: DEMO })
    expect(buttons()).toEqual(['Back to salon', pay])
  })

  it('Try again: the same order, no new booking; paid → waits', async () => {
    const popup = { open: vi.fn(), on: vi.fn() }
    vi.stubGlobal('Razorpay', vi.fn(function (o) { popup.options = o; return popup }))
    const { f } = await open(held(), { outcome: 'failed', razorpay: RAZORPAY })
    await tap('Try again · ₹200')
    expect(popup.options.order_id).toBe('order_1')
    await tap('Pay at salon instead') // not both at once
    await act(async () => popup.options.handler({}))
    expect(banner('Confirming your payment…')).toBeTruthy()
    expect(posts(f)).toEqual([])
  })

  it('demo: failed, tried again in the sheet, paid; Razorpay is not named', async () => {
    const { f } = await open(held(), { outcome: 'failed', razorpay: DEMO })
    await tap('Try again · ₹200')
    await tap('Pay ₹200 (demo)')
    expect(banner('Confirming your payment…')).toBeTruthy()
    expect(document.body.textContent).not.toContain('Razorpay')
    expect(posts(f).map(([u]) => u)).toEqual(['/api/payments/demo/complete'])
  })

  it('demo: the sheet closes when the hold is over', async () => {
    await open(held({ minutes: 1 }), { outcome: 'failed', razorpay: DEMO })
    await tap('Try again · ₹200')
    expect(screen.getByRole('dialog')).toBeTruthy()
    await pass(61_000)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opened later from the link: not finished, nobody knows why', async () => {
    await open(held())
    expect(banner('Payment not finished')).toBeTruthy()
    expect(buttons()).toEqual(['Back to salon', 'Pay at salon instead'])
  })

  it('after a reload checkout.js is gone: no dead button, and no script on this page', async () => {
    await open(held({ can: { payAtSalon: false } }), { outcome: 'cancelled', razorpay: RAZORPAY })
    expect(buttons()).toEqual(['Back to salon'])
    expect(link('Call salon')).toBeTruthy()
    expect(document.querySelector('script[src*=razorpay]')).toBeNull()
  })
})

describe('C8 the hold ended', () => {
  const STATE = { outcome: 'cancelled', razorpay: DEMO, customer: PRIYA }
  const chips = () => screen.getAllByRole('radio').map((r) => [r.nextSibling.textContent, r.checked])

  it.each([['the job has run', () => expired()], ['the job has not run yet', () => held({ minutes: 1 })]])('while the page is open (%s): asks once more, then says so', async (_, after) => {
    let now = held({ minutes: 1 })
    const later = after()
    const { f } = await open((...a) => now(...a), { outcome: 'cancelled', razorpay: DEMO })
    await pass(40_000)
    const before = gets(f)
    now = later
    await pass(22_000)
    expect(gets(f)).toBe(before + 1)
    expect(banner('Your 10-minute hold ended').textContent).toContain('You were not charged.')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('the same time is free again: offered first, with the nearest ones', async () => {
    const { f } = await open(expired(), STATE)
    expect(screen.getByText('Still free with Shreya on Mon 14 Dec')).toBeTruthy()
    expect(f.mock.calls.map(([u]) => u)).toContain('/api/salons/glow-studio/availability?serviceIds=a1,a2&staffId=shreya&date=2026-12-14')
    expect(chips()).toEqual([['10:30 am', true], ['11:15 am', false], ['12:30 pm', false]])
    expect(button('Hold 10:30 am again')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: '11:15 am' }))
    expect(button('Hold 11:15 am')).toBeTruthy()
    expect(link('Pick another day or stylist').getAttribute('href')).toBe('/s/glow-studio/book?services=a1,a2&staff=shreya&step=stylist')
  })

  it('taken: the nearest times, the closest one chosen', async () => {
    await open(expired(), STATE, { day: ok(dayData({ times: ['09:00', '10:00', '12:30', '17:00'] })) })
    expect(chips()).toEqual([['9:00 am', false], ['10:00 am', true], ['12:30 pm', false]])
    expect(button('Hold 10:00 am')).toBeTruthy()
  })

  it('nothing free that day: only another day or stylist', async () => {
    await open(expired(), STATE, { day: ok(dayData({ times: [] })) })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(buttons()).toEqual(['Back to salon'])
    expect(link('Pick another day or stylist')).toBeTruthy()
  })

  it('one tap holds it again, opens the payment, and goes to the new booking', async () => {
    const book = ok({ booking: { status: 'held' }, manageToken: 'tok.2', holdMinutes: 10, razorpay: { ...DEMO, orderId: 'order_2' } })
    const r = await open([expired(), held()], STATE, { book })
    await tap('Hold 10:30 am again')
    expect(posts(r.f)).toEqual([['/api/bookings', { salonSlug: 'glow-studio', serviceIds: ['a1', 'a2'], staffId: 'shreya', start: '2026-12-14T05:00:00.000Z', customer: PRIYA, paymentMode: 'advance' }]])
    expect(screen.getByRole('dialog', { name: 'Demo checkout' })).toBeTruthy()
    await tap('Close')
    await pass(100)
    expect(r.state.location.pathname).toBe('/m/tok.2')
    expect(r.state.location.state).toMatchObject({ outcome: 'cancelled', customer: PRIYA, razorpay: { orderId: 'order_2' } })
    expect(banner('You closed the payment window')).toBeTruthy()
  })

  it('somebody else was faster: says so, and shows what is left', async () => {
    await open(expired(), STATE, { book: refuse(409, 'SLOT_TAKEN'), day: [ok(dayData()), ok(dayData({ times: ['11:15', '12:30'] }))] })
    await tap('Hold 10:30 am again')
    await pass(100)
    expect(screen.getByRole('alert').textContent).toContain('Somebody else has just booked that time.')
    expect(chips()).toEqual([['11:15 am', true], ['12:30 pm', false]])
  })

  it('opened from the link: C7 asks for name and number, and nothing says "Hold"', async () => {
    await open(expired())
    expect(link('Book 10:30 am again').getAttribute('href')).toBe('/s/glow-studio/book?services=a1,a2&staff=shreya&date=2026-12-14&time=10:30&step=confirm')
    expect(button(/^Hold/)).toBeNull()
  })
})

describe('C8 paid after the hold ended', () => {
  it('the money first, then two choices', async () => {
    await open(paidLate(), undefined, { day: ok(dayData({ times: ['11:15', '12:30', '14:00', '17:00'] })) })
    expect(banner('Your payment came in after the hold ended').textContent).toContain('Your ₹200 is safe. Someone else booked 10:30 am with Shreya.')
    expect(screen.getByText('Use your ₹200 for another time')).toBeTruthy()
    expect(buttons()).toEqual(['Back to salon', 'Book 11:15 am with this ₹200', 'Refund my ₹200'])
    expect(document.body.textContent).not.toContain('not charged')
  })

  it('book: the new link, and booked', async () => {
    const booked = { ...manageData({ payment: PAID }), manageToken: 'tok.2' }
    const r = await open(until(paidLate(), ok(booked)), { customer: PRIYA }, { day: ok(dayData({ times: ['11:15'] })) })
    await tap('Book 11:15 am with this ₹200')
    await pass(100)
    expect(posts(r.f)).toEqual([['/api/manage/tok.1/rebook', { start: '2026-12-14T05:45:00.000Z', staffId: 'shreya' }]])
    expect(r.state.location.pathname).toBe('/m/tok.2')
    expect(h1()).toBe("You're booked!")
  })

  it('refund: one tap, then it is on its way', async () => {
    const { f } = await open(until(paidLate(), expired({ refund: { pending: true, amountPaise: 20000 } })))
    const refund = button('Refund my ₹200')
    fireEvent.click(refund)
    fireEvent.click(refund)
    await pass(100)
    expect(posts(f).map(([u]) => u)).toEqual(['/api/manage/tok.1/refund'])
    expect(banner('Refund started').textContent).toContain('Your ₹200 refund is on its way (5–7 working days). You are not booked.')
    expect(link('Book again')).toBeTruthy()
  })

  it('the visit time is over: nobody "took" it; no time left: call or refund', async () => {
    await open(paidLate({ now: '2026-12-14T06:00:00Z' }), undefined, { day: ok(dayData({ times: [] })) })
    expect(banner('Your payment came in').textContent).toContain('10:30 am has passed.')
    expect(link('Call salon')).toBeTruthy()
    expect(buttons()).toEqual(['Back to salon', 'Refund my ₹200'])
  })
})

it('a wrong link', async () => {
  await open(refuse(404, 'NOT_FOUND'))
  expect(h1()).toBe('Booking not found')
})
