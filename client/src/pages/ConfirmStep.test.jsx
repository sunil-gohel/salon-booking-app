import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { endAttempt } from '../lib/attempt.js'
import { clearSalonCache } from '../lib/salon.js'
import { answerAll, COLOUR, dayData, HAIRCUT, manageData, never, offline, ok, openPage, refuse, salonData } from '../test/salon.jsx'

const now = (utc) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(utc) })
beforeEach(() => { clearSalonCache(); localStorage.clear(); endAttempt(); now('2026-12-14T02:00:00Z') }) // 7:30 am in the salon
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); document.head.querySelectorAll('script').forEach((s) => fireEvent.error(s)) }) // = never loaded, start fresh

const WHEN = '&date=2026-12-14&time=10:30'
const url = (staff = 'shreya', when = WHEN) => `/s/glow-studio/book?services=${HAIRCUT},${COLOUR}&staff=${staff}${when}&step=confirm`
const field = (name) => screen.getByLabelText(name)
const type = (name, value) => fireEvent.change(field(name), { target: { value } })
const fill = () => { type('Name', ' Priya Shah '); type('Mobile number', '98250 12345') }
const pick = (name) => fireEvent.click(screen.getByRole('radio', { name }))
const go = () => screen.getByRole('button', { name: /^(Pay ₹|Confirm booking|Booking…)/ })
const posts = (f) => f.mock.calls.filter(([u]) => u === '/api/bookings').map(([, o]) => JSON.parse(o.body))
const booked = ok({ booking: { status: 'booked' }, manageToken: 'tok.1', razorpay: null })
const held = ok({ booking: { status: 'held' }, manageToken: 'tok.1', holdMinutes: 10, razorpay: { orderId: 'order_1', keyId: 'rzp_test_x', amountPaise: 20000 } })
const settings = (over) => ok(salonData({ settings: { ...salonData().salon.settings, ...over } }))

async function open(path = url(), answers = {}) {
  const f = answerAll({ book: booked, manage: ok(manageData()), ...answers })
  const r = await openPage(path)
  await screen.findByRole('heading', { name: 'Confirm & pay' })
  await waitFor(() => expect(document.querySelector('[data-skeleton]')).toBeNull())
  return Object.assign(r, { f })
}
/** Razorpay's popup: remembers its options; the test closes it. */
function fakeRazorpay() {
  const popup = { open: vi.fn(), on: (event, f) => { popup[event] = f } }
  vi.stubGlobal('Razorpay', vi.fn(function (options) { popup.options = options; return popup }))
  return popup
}

describe('C7 the visit', () => {
  it('step 4 of 4: salon, services, stylist, time in the salon\'s clock, total', async () => {
    await open()
    expect(screen.getByText('Step 4 of 4')).toBeTruthy()
    for (const text of ['Mon 14 Dec · 10:30 am – 12:15 pm', 'With Shreya', '2 services', 'Haircut', '₹500', 'Hair colour', '₹1,500', 'Total · 1h 45m', '₹2,000']) expect(screen.getByText(text), text).toBeTruthy()
  })

  it('"Any": names the stylist who is free at that time', async () => {
    const f = await open(url('any', '&date=2026-12-14&time=14:00'))
    expect(screen.getByText('With Ravi')).toBeTruthy()
    expect(f.f.mock.calls.some(([u]) => u.includes('staffId=any&date=2026-12-14'))).toBe(true)
  })

  it.each([
    ['services', 'Choose services', `?services=${HAIRCUT},${COLOUR}&staff=shreya`],
    ['stylist', 'Choose a stylist', `?services=${HAIRCUT},${COLOUR}&staff=shreya&step=stylist`],
    ['time', 'Pick date & time', `?services=${HAIRCUT},${COLOUR}&staff=shreya${WHEN}&step=time`],
  ])('Change %s goes to that step with the choices', async (what, heading, search) => {
    const r = await open()
    fireEvent.click(screen.getByRole('link', { name: `Change ${what}` }))
    await screen.findByText(heading)
    expect(r.state.location.search).toBe(search)
    await act(() => r.navigate(-1))
    expect(await screen.findByRole('heading', { name: 'Confirm & pay' })).toBeTruthy()
  })

  it('back goes to the time, still chosen', async () => {
    const r = await open()
    fireEvent.click(screen.getByRole('button', { name: 'Back to date and time' }))
    await screen.findByRole('heading', { name: 'Pick date & time' })
    expect(r.state.location.search).toContain(WHEN)
  })

  it.each([['no time', ''], ['a broken time', '&date=14&time=x']])('a link with %s: C5', async (_, when) => {
    answerAll()
    await openPage(url('shreya', when))
    expect(await screen.findByRole('heading', { name: 'Pick date & time' })).toBeTruthy()
  })

  it('the time went in the meantime: C5 with the banner', async () => {
    answerAll({ day: ok(dayData({ times: ['11:15'] })) })
    await openPage(url())
    expect(await screen.findByText('Just booked — here are nearby times')).toBeTruthy()
  })

  it('while the time is checked: a block for the card, the form is ready, the footer says why', async () => {
    answerAll({ day: never })
    await openPage(url())
    expect(await screen.findByLabelText('Name')).toBeTruthy()
    expect(document.querySelector('[data-skeleton]')).toBeTruthy()
    expect(screen.getByText('Checking your time…', { ignore: '.sr-only' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continue' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('the time cannot be checked: message, Retry, and no booking until then', async () => {
    answerAll({ day: [offline, ok(dayData())] })
    await openPage(url())
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't check your time")
    expect(screen.getByText('Time not checked yet', { ignore: '.sr-only' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continue' }).getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Mon 14 Dec · 10:30 am – 12:15 pm')).toBeTruthy()
  })
})

describe('C7 rules', () => {
  const line = () => screen.getByText(/cancel/i).textContent
  it('free cancellation: start minus the salon\'s hours, in the salon\'s clock', async () => {
    await open()
    expect(line()).toBe('Free cancellation until 8:30 am on Mon 14 Dec (2 hours before). If the salon cancels, your advance is refunded in full.')
  })
  it('24 hours: the day before', async () => {
    now('2026-12-12T02:00:00Z')
    await open(url(), { salon: settings({ cancellationHours: 24 }) })
    expect(line()).toContain('until 10:30 am on Sun 13 Dec (24 hours before).')
  })
  it('that moment is over already: no false promise', async () => {
    now('2026-12-14T04:00:00Z') // 9:30 am
    await open()
    pick(/^Pay at salon/)
    expect(line()).toBe("This visit is less than 2 hours away, so it can't be cancelled online. Please call the salon.")
  })
})

describe('C7 how to pay', () => {
  const options = () => screen.getAllByRole('radio').map((r) => r.closest('label').querySelector('.sr-only:not(input)').textContent)
  it('all three, advance first and selected; the footer follows', async () => {
    await open()
    expect(options()).toEqual(['Pay ₹200 advance now, Rest ₹1,800 at the salon, salon\'s rule', 'Pay full ₹2,000 now, UPI, cards or netbanking via Razorpay', 'Pay at salon, Booking is confirmed; pay after your visit'])
    expect(screen.getAllByRole('radio').map((r) => r.checked)).toEqual([true, false, false])
    expect(screen.getByText("Rest ₹1,800 at the salon · salon's rule")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pay ₹200' })).toBeTruthy()
    pick(/^Pay full/)
    expect(screen.getByRole('button', { name: 'Pay ₹2,000' })).toBeTruthy()
    pick(/^Pay at salon/)
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeTruthy()
    expect(screen.queryByText(/Razorpay\. We never/)).toBeNull()
  })
  it('only what the salon allows', async () => {
    await open(url(), { salon: settings({ advance: { enabled: false, amountPaise: 20000 }, payAtSalonAllowed: false }) })
    expect(options()).toHaveLength(1)
    expect(options()[0]).toContain('Pay full')
  })
  it('an advance as large as the total is just the full payment', async () => {
    await open(url(), { salon: settings({ advance: { enabled: true, amountPaise: 200000 } }) })
    expect(options()[0]).toContain('Pay full')
  })
})

describe('C7 details', () => {
  it('every field has a label, the right keyboard and autofill', async () => {
    await open()
    expect([field('Name').autocomplete, field('Mobile number').inputMode, field('Mobile number').autocomplete, field('Email (optional)').type]).toEqual(['name', 'tel', 'tel-national', 'email'])
    expect(screen.getByText('+91')).toBeTruthy()
    expect(screen.getByText('We send your booking link and reminder here')).toBeTruthy()
  })

  it('all errors at once, the focus on the first wrong field, nothing sent', async () => {
    const { f } = await open()
    type('Mobile number', '12345')
    type('Email (optional)', 'priya@')
    expect(screen.queryByText('Enter a 10-digit mobile number')).toBeNull() // not while typing
    fireEvent.click(go())
    for (const text of ['Enter your name', 'Enter a 10-digit mobile number', 'Enter an email like name@example.com']) expect(screen.getByText(text), text).toBeTruthy()
    expect(document.activeElement).toBe(field('Name'))
    expect(screen.getByRole('alert').textContent).toContain('Check 3 fields')
    expect(posts(f)).toEqual([])
    type('Name', 'Priya')
    expect(screen.queryByText('Enter your name')).toBeNull()
    fireEvent.click(go())
    expect(document.activeElement).toBe(field('Mobile number'))
  })

  it.each(['98250 12345', '+91 98250-12345', '09825012345', '919825012345'])('mobile "%s" is fine, the salon gets one format', async (number) => {
    const { f } = await open()
    pick(/^Pay at salon/)
    type('Name', 'Priya')
    type('Mobile number', number)
    fireEvent.click(go())
    await waitFor(() => expect(posts(f)[0].customer.phone).toBe('+919825012345'))
  })

  it('name and number are remembered on this device, the email is not', async () => {
    await open()
    pick(/^Pay at salon/)
    fill()
    type('Email (optional)', 'priya@example.com')
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(JSON.stringify({ ...localStorage })).not.toContain('example.com')
    await open()
    expect(field('Name').value).toBe('Priya Shah')
    expect(field('Mobile number').value).toBe('98250 12345')
  })

  it('a browser without storage (private mode) still books', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    await open()
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeTruthy()
  })
})

describe('C7 pay at salon', () => {
  it('books what was shown, once, and goes to the confirmed page; back does not book again', async () => {
    const r = await open(url('any', '&date=2026-12-14&time=14:00'))
    pick(/^Pay at salon/)
    fill()
    const form = go().form
    fireEvent.click(go())
    fireEvent.click(go())
    fireEvent.submit(form) // Enter in a field
    expect(screen.getByRole('button', { name: 'Booking…' }).getAttribute('aria-busy')).toBe('true')
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(posts(r.f)).toEqual([{
      salonSlug: 'glow-studio', serviceIds: [HAIRCUT, COLOUR], staffId: 'ravi', start: '2026-12-14T08:30:00.000Z',
      customer: { name: 'Priya Shah', phone: '+919825012345' }, paymentMode: 'at_salon',
    }])
    expect(r.state.location.pathname).toBe('/m/tok.1')
    expect(r.state.historyAction).toBe('REPLACE') // "back" does not come to this form again
  })

  it('409: back to C5 with the banner and fresh times', async () => {
    const r = await open(url(), { book: refuse(409, 'SLOT_TAKEN'), day: [ok(dayData()), ok(dayData({ times: ['11:15'] }))] })
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect(await screen.findByText('Just booked — here are nearby times')).toBeTruthy()
    expect(r.state.location.search).toBe(`?services=${HAIRCUT},${COLOUR}&staff=shreya${WHEN}&step=time`)
    expect(screen.getByRole('radio', { name: '10:30 am, booked' })).toBeTruthy()
  })

  it('409 with "Any" while another stylist is free then: says who, until a new choice', async () => {
    const other = dayData()
    other.groups[0].slots[0] = { ...other.groups[0].slots[0], staffId: 'ravi', staffName: 'Ravi' }
    await open(url('any'), { book: refuse(409, 'SLOT_TAKEN'), day: [ok(dayData()), ok(other)] })
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect(await screen.findByText('10:30 am is still free with Ravi.')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /^11:15 am/ }))
    await waitFor(() => expect(screen.queryByText('Just booked — here are nearby times')).toBeNull())
  })

  it('no connection: message, the form stays, and the button works again', async () => {
    const { f } = await open(url(), { book: [offline, booked] })
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect((await screen.findByRole('alert')).textContent).toContain('Check your internet and tap the button again.')
    expect(field('Name').value).toBe(' Priya Shah ')
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(posts(f)).toHaveLength(2)
  })

  it('the server finds a field wrong: the error is at that field', async () => {
    await open(url(), { book: refuse(400, 'VALIDATION_ERROR', 'Please check the highlighted fields', { fields: ['customer.phone'] }) })
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect(await screen.findByText('Enter a 10-digit mobile number')).toBeTruthy()
    expect(document.activeElement).toBe(field('Mobile number'))
  })

  it('own booking is not "just booked" by someone else when going back to the times', async () => {
    answerAll({ book: booked, manage: ok(manageData()), day: [ok(dayData()), ok(dayData()), ok(dayData({ times: ['12:30'] }))] })
    const r = await openPage(url().replace('step=confirm', 'step=time'))
    await screen.findByText(/10:30 am – 12:15 pm/)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('With Shreya')
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    await act(() => r.navigate(-1))
    await screen.findByRole('radio', { name: /^12:30 pm/ })
    expect(r.state.location.search).toContain('step=time') // C7 is not in the history any more
    expect(screen.queryByText('Just booked — here are nearby times')).toBeNull()
  })
})

describe('C7 the answer gets lost', () => {
  const keys = (f) => f.mock.calls.filter(([u]) => u === '/api/bookings').map(([, o]) => o.headers['Idempotency-Key'])
  const gone = ok(dayData({ times: ['12:30'] })) // the first try did book: the time is not free any more
  /** A server as in docs/08 §3.4: books on the first request, whose answer never arrives. */
  function lossyServer(answer) {
    let bookedWith = null
    return (q, body, method, headers) => {
      const key = headers['Idempotency-Key']
      if (!bookedWith) { bookedWith = key; return offline() }
      return key === bookedWith ? answer() : refuse(409, 'SLOT_TAKEN')()
    }
  }
  const loseAnswer = async () => {
    fill()
    fireEvent.click(go())
    await screen.findByText('Your booking did not go through')
    expect(screen.getByRole('alert').textContent).toContain('Check your internet and tap the button again. You are never booked twice.')
  }

  it('pay at salon: the retry sends the same key and reaches C9', async () => {
    const { f } = await open(url(), { book: lossyServer(booked) })
    pick(/^Pay at salon/)
    await loseAnswer()
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(keys(f)[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(keys(f)[1]).toBe(keys(f)[0])
    expect(sessionStorage).toHaveLength(0)
  })

  it('online: the popup opens with the first order, for the rest of the hold', async () => {
    const popup = fakeRazorpay()
    const rest = ok({ booking: { status: 'held' }, manageToken: 'tok.1', holdMinutes: 7.255, razorpay: { orderId: 'order_1', keyId: 'k', amountPaise: 20000 } })
    const r = await open(url(), { book: lossyServer(rest), manage: ok(manageData({ status: 'held' })) })
    await loseAnswer()
    fireEvent.click(go())
    await waitFor(() => expect(popup.open).toHaveBeenCalled())
    expect([popup.options.order_id, popup.options.timeout]).toEqual(['order_1', 435])
    await act(async () => popup.options.modal.ondismiss())
    await screen.findByText('You closed the payment window')
    expect(r.state.location.pathname).toBe('/m/tok.1')
  })

  it('the page is reloaded before the retry: still here with the same stylist, not on C5', async () => {
    const book = lossyServer(booked)
    const first = await open(url('any', '&date=2026-12-14&time=14:00'), { book })
    pick(/^Pay at salon/)
    await loseAnswer()
    expect(JSON.parse(sessionStorage.getItem('salon-booking:attempt')).key).toBe(keys(first.f)[0]) // what a real reload finds
    cleanup()
    await open(url('any', '&date=2026-12-14&time=14:00'), { book, day: gone })
    pick(/^Pay at salon/)
    expect(screen.getByText('With Ravi')).toBeTruthy()
    fireEvent.click(go())
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeTruthy()
  })

  it('it was not booked, and somebody else was faster: C5 as always, and a new key next time', async () => {
    const { f } = await open(url(), { book: [offline, refuse(409, 'SLOT_TAKEN')], day: [ok(dayData()), gone] })
    pick(/^Pay at salon/)
    await loseAnswer()
    fireEvent.click(go())
    expect(await screen.findByText('Just booked — here are nearby times')).toBeTruthy()
    expect(keys(f)[1]).toBe(keys(f)[0])
    expect(sessionStorage).toHaveLength(0)
  })

  it('held online without an answer, then "Pay at salon": no popup, C8 finishes it', async () => {
    const popup = fakeRazorpay()
    await open(url(), { book: lossyServer(held), manage: ok(manageData({ status: 'held' })) })
    await loseAnswer()
    pick(/^Pay at salon/)
    fireEvent.click(go())
    expect(await screen.findByRole('button', { name: 'Pay at salon instead' })).toBeTruthy()
    expect(popup.open).not.toHaveBeenCalled()
  })

  it('another visit is another attempt', async () => {
    const { f } = await open(url(), { book: offline })
    pick(/^Pay at salon/)
    await loseAnswer()
    cleanup()
    const second = await open(url('shreya', '&date=2026-12-14&time=11:15'), { book: offline })
    pick(/^Pay at salon/)
    await loseAnswer()
    expect(keys(second.f)[0]).not.toBe(keys(f)[0])
  })

  it('no storage and no crypto.randomUUID: the retry still has the same, valid key', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    let byte = 0xff
    vi.stubGlobal('crypto', { getRandomValues: (a) => a.fill(byte--) })
    const { f } = await open(url(), { book: lossyServer(booked) })
    pick(/^Pay at salon/)
    await loseAnswer()
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(keys(f)).toEqual(['ffffffff-ffff-4fff-bfff-ffffffffffff', 'ffffffff-ffff-4fff-bfff-ffffffffffff'])
  })
})

describe('C7 online payment (Razorpay is a fake)', () => {
  it('opens the popup with the order from the server; paid → C8', async () => {
    const popup = fakeRazorpay()
    const r = await open(url(), { book: held, manage: ok(manageData({ status: 'held' })) })
    fill()
    fireEvent.click(go())
    await waitFor(() => expect(popup.open).toHaveBeenCalledTimes(1))
    expect(posts(r.f)[0].paymentMode).toBe('advance')
    expect(popup.options).toMatchObject({ key: 'rzp_test_x', order_id: 'order_1', amount: 20000, currency: 'INR', name: 'Glow Studio', timeout: 600, prefill: { name: 'Priya Shah', contact: '+919825012345' } })
    expect(r.state.location.search).toContain('step=confirm')
    fireEvent.click(go()) // behind the popup
    expect(posts(r.f)).toHaveLength(1)
    await act(async () => popup.options.handler({ razorpay_payment_id: 'pay_1' }))
    expect(await screen.findByText('Confirming your payment…')).toBeTruthy()
    expect(r.state.location.pathname).toBe('/m/tok.1')
  })

  it('closed without paying → C8 too, with the hold', async () => {
    const popup = fakeRazorpay()
    await open(url(), { book: held, manage: ok(manageData({ status: 'held' })) })
    fill()
    fireEvent.click(go())
    await waitFor(() => expect(popup.open).toHaveBeenCalled())
    await act(async () => popup.options.modal.ondismiss())
    expect(await screen.findByText('You closed the payment window')).toBeTruthy()
  })

  it('refused by the bank, then closed → C8 says "failed"', async () => {
    const popup = fakeRazorpay()
    await open(url(), { book: held, manage: ok(manageData({ status: 'held' })) })
    fill()
    fireEvent.click(go())
    await waitFor(() => expect(popup.open).toHaveBeenCalled())
    popup['payment.failed']()
    await act(async () => popup.options.modal.ondismiss())
    expect(await screen.findByText("Payment didn't go through")).toBeTruthy()
  })

  it('502 (no keys on the server): clear words and "Pay at salon", which then books', async () => {
    fakeRazorpay()
    const { f } = await open(url(), { book: [refuse(502, 'PAYMENT_UNAVAILABLE'), booked] })
    fill()
    fireEvent.click(go())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe("Online payment isn't available right nowYou can pay at the salon.")
    fireEvent.click(screen.getByRole('button', { name: 'Pay at salon' }))
    expect(screen.getByRole('radio', { name: /^Pay at salon/ }).checked).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /^Pay at salon/ }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(posts(f)).toHaveLength(1) // nothing booked without a tap on "Confirm booking"
    fireEvent.click(go())
    await screen.findByRole('heading', { name: "You're booked!" })
    expect(posts(f)[1].paymentMode).toBe('at_salon')
  })

  it('502 at a salon that only takes online payment: no false offer', async () => {
    fakeRazorpay()
    await open(url(), { salon: settings({ payAtSalonAllowed: false }), book: refuse(502, 'PAYMENT_UNAVAILABLE') })
    fill()
    fireEvent.click(go())
    expect((await screen.findByRole('alert')).textContent).toContain('Please try again in a few minutes, or call the salon.')
    expect(screen.queryByRole('button', { name: 'Pay at salon' })).toBeNull()
  })

  it('checkout.js comes from Razorpay, once, only on this page; if it does not load, nothing is held', async () => {
    const script = () => document.head.querySelectorAll('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
    answerAll()
    await openPage(url().replace('step=confirm', 'step=time'))
    await screen.findByRole('heading', { name: 'Pick date & time' })
    expect(script()).toHaveLength(0)
    cleanup()
    const { f } = await open(url(), { book: held })
    expect(script()).toHaveLength(1)
    fill()
    fireEvent.click(go())
    expect(script()).toHaveLength(1)
    await act(async () => { fireEvent.error(script()[0]) })
    expect((await screen.findByRole('alert')).textContent).toContain("Online payment isn't available right now")
    expect(posts(f)).toHaveLength(0)
  })

  it('a slow answer: the button stays Loading and a second tap does nothing', async () => {
    const { f } = await open(url(), { book: never })
    pick(/^Pay at salon/)
    fill()
    fireEvent.click(go())
    expect(screen.getByRole('button', { name: 'Booking…' })).toBeTruthy()
    fireEvent.click(go())
    expect(posts(f)).toHaveLength(1)
  })
})

describe('C7 demo payment (PAYMENT_PROVIDER=demo)', () => {
  const demoSalon = ok(salonData({ paymentProvider: 'demo' }))
  const demoHeld = ok({ booking: { status: 'held' }, manageToken: 'tok.1', holdMinutes: 10, razorpay: { orderId: 'order_demo_1', keyId: 'demo', amountPaise: 20000, demo: true } })
  const completes = (f) => f.mock.calls.filter(([u]) => u === '/api/payments/demo/complete').map(([, o]) => JSON.parse(o.body))
  const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))

  async function openSheet(answers = {}) {
    const r = await open(url(), { salon: demoSalon, book: demoHeld, demoPay: ok({ ok: true }), manage: ok(manageData({ status: 'held' })), ...answers })
    fill()
    fireEvent.click(go())
    await screen.findByRole('dialog', { name: 'Demo checkout' })
    return r
  }

  it('says it is a demo, with the amount; Razorpay is never loaded or named', async () => {
    await openSheet()
    const sheet = screen.getByRole('dialog')
    for (const text of ['Demo payment — no real money', '₹200', 'Pay ₹200 (demo)', 'Simulate failure', 'Close', 'Glow Studio · Advance', 'This portfolio app uses a test checkout. Nothing is charged.']) expect(sheet.textContent).toContain(text)
    expect(document.querySelector('script[src*=razorpay]')).toBeNull()
    expect(document.body.textContent).not.toContain('Razorpay')
  })

  it.each([
    ['Pay ₹200 (demo)', 'success', 'Confirming your payment…'],
    ['Simulate failure', 'failed', "Payment didn't go through"],
  ])('%s: tells the server once, no amount, then C8', async (button, outcome, heading) => {
    const { f } = await openSheet()
    tap(button)
    tap(/^(Paying…|Sending…)$/)
    tap(outcome === 'success' ? 'Simulate failure' : 'Pay ₹200 (demo)') // not both
    tap('Close') // too late
    expect(await screen.findByText(heading)).toBeTruthy()
    expect(completes(f)).toEqual([{ orderId: 'order_demo_1', outcome }])
  })

  it('Close: C8 "Payment cancelled", the server is not told anything', async () => {
    const { f } = await openSheet()
    tap('Close')
    expect(await screen.findByText('You closed the payment window')).toBeTruthy()
    expect(completes(f)).toEqual([])
  })

  it('no connection: the sheet stays, and the next tap works', async () => {
    const { f } = await openSheet({ demoPay: [offline, ok({ ok: true })] })
    tap('Pay ₹200 (demo)')
    expect((await screen.findByRole('alert')).textContent).toContain('No connection')
    tap('Pay ₹200 (demo)')
    expect(await screen.findByText('Confirming your payment…')).toBeTruthy()
    expect(completes(f)).toHaveLength(2)
  })

  it('reloaded with the sheet open: the same time and the same attempt again', async () => {
    const { f } = await openSheet()
    cleanup()
    const again = await openSheet({ day: ok(dayData({ times: ['12:30'] })) }) // held by this customer
    const key = (x) => x.mock.calls.find(([u]) => u === '/api/bookings')[1].headers['Idempotency-Key']
    expect(key(again.f)).toBe(key(f))
    tap('Close')
    await screen.findByText('You closed the payment window')
    expect(sessionStorage).toHaveLength(0)
  })
})
