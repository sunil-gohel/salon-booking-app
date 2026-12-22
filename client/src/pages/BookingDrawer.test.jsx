// O4 · Move and Cancel, two sheets on top of the drawer.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, card, detail, loggedOut, MEERA, NOW, openOwner, PRIYA, setWide, socket, todayData } from '../test/owner.jsx'
import { never, offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => {
  setWide(false)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(NOW), shouldAdvanceTime: true })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const TODAY = 'GET /owner/today', ONE = 'GET /owner/bookings/priya', MOVE = 'POST /owner/bookings/priya/move', CANCEL = 'POST /owner/bookings/priya/cancel'
const OPTIONS = 'GET /owner/bookings/priya/move-options'
const slot = (time, date = '2026-12-14') => ({ time, start: new Date(`${date}T${time}:00+05:30`).toISOString() })
const STAFF = [{ staffId: 'shreya', name: 'Shreya' }, { staffId: 'ravi', name: 'Ravi' }, { staffId: 'neha', name: 'Neha', cannotDo: ['Hair spa'] }]
const DAYS = [{ date: '2026-12-14', status: 'open', free: 3 }, { date: '2026-12-15', status: 'closed', free: 0 }, { date: '2026-12-16', status: 'open', free: 1 }]
const options = (over = {}) => ok({ totalMin: 105, staff: STAFF, staffId: 'shreya', days: DAYS, date: '2026-12-14', slots: [slot('11:00'), slot('12:15'), slot('17:00')], ...over })
const RAVI = options({ staffId: 'ravi', slots: [slot('12:15'), slot('12:30')] })
const WITH_EMAIL = { customer: { name: 'Priya Shah', phone: '+919825012345', email: 'priya@example.com' } }
const moved = (over = {}) => ok(detail({ ...PRIYA, time: '12:15', end: '14:00' }, { staffName: 'Ravi', ...WITH_EMAIL, ...over }))

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const dialog = (name) => screen.queryByRole('dialog', { name })
const press = (name, where = screen) => act(async () => { fireEvent.click(where.getByRole('button', { name })) })
const pick = (name) => act(async () => { fireEvent.click(within(dialog('Move booking')).getByRole('radio', { name })) })
const radios = (group) => within(within(dialog('Move booking')).getByRole('radiogroup', { name: group })).getAllByRole('radio').map((r) => [r.closest('label').querySelector('.sr-only:not(input)').textContent, r.checked, r.getAttribute('aria-disabled')])
const save = () => within(dialog('Move booking')).getByRole('button', { name: /^(Pick a time|Move to|Moving)/ })
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()

async function openDrawer(over) {
  const fetch = answerOwner({ [ONE]: ok(detail(PRIYA)), [OPTIONS]: options(), [`${OPTIONS}?staffId=ravi`]: RAVI, ...over })
  await openOwner()
  await screen.findByText('Booked', { selector: 'dt' })
  await press(/Priya Shah/)
  await screen.findByRole('button', { name: 'Cancel booking' })
  return fetch
}
async function openMove(over) {
  const fetch = await openDrawer(over)
  await press('Move to…')
  await within(dialog('Move booking')).findByRole('radiogroup', { name: 'Stylist' })
  return fetch
}

describe('O4 move', () => {
  it('stylist, day, free times; nothing is chosen for the owner except where the booking is now', async () => {
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    await openMove()
    expect(modal).toHaveBeenCalledTimes(2) // on top of the drawer, and the focus is trapped in it
    modal.mockRestore()
    expect(document.activeElement.textContent).toBe('Move booking')
    expect(dialog('Move booking').textContent).toContain('Priya Shah · Haircut + Hair spa · 1h 45m. Now: Mon 14 Dec, 10:30 am with Shreya.')
    expect(radios('Stylist')).toEqual([['Shreya, Current stylist', true, null], ['Ravi', false, null], ["Neha, Doesn't do Hair spa", false, 'true']])
    expect(radios('Date')).toEqual([['Mon 14 Dec, 3 free times', true, null], ['Tue 15 Dec, closed', false, 'true'], ['Wed 16 Dec, 1 free time', false, null]])
    expect(within(dialog('Move booking')).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Move booking', 'Stylist', 'Day · December 2026', 'Time', 'Morning', 'Afternoon', 'Evening'])
    expect(radios('Morning')).toEqual([['11:00 am', false, null]])
    expect(radios('Afternoon')).toEqual([['12:15 pm', false, null]])
    expect(radios('Evening')).toEqual([['5:00 pm', false, null]])
    expect([save().textContent, save().getAttribute('aria-disabled')]).toEqual(['Pick a time', 'true'])
  })

  it('another stylist, a time: sent once, both sheets close, toast, focus back on the card', async () => {
    const sent = vi.fn(moved())
    const fetch = await openMove({ [MOVE]: sent, [TODAY]: [ok(todayData()), ok(todayData({ shreya: [MEERA], ravi: [{ ...PRIYA, time: '12:15', end: '14:00' }] }))] })
    await pick('Ravi')
    await within(dialog('Move booking')).findByRole('radio', { name: '12:30 pm' })
    await pick('12:15 pm')
    expect(save().textContent).toBe('Move to 12:15 pm')
    await act(async () => { const b = save(); fireEvent.click(b); fireEvent.click(b) })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(sent.mock.calls).toEqual([[{ staffId: 'ravi', start: slot('12:15').start }]])
    expect(fetch.count(TODAY)).toBe(2)
    await pass(10)
    expect(toast()).toBe('Moved to 12:15 pm with Ravi')
    expect(document.activeElement.id).toBe('booking-priya')
  })

  it('another day: the button and the toast say which', async () => {
    const wednesday = options({ date: '2026-12-16', slots: [slot('11:00', '2026-12-16')] })
    await openMove({ [`${OPTIONS}?date=2026-12-16`]: wednesday, [MOVE]: moved({ date: '2026-12-16', time: '11:00', staffName: 'Shreya' }), [TODAY]: [ok(todayData()), ok(todayData({ shreya: [MEERA] }))] })
    await pick('11:00 am')
    await pick('Wed 16 Dec, 1 free time')
    await waitFor(() => expect(radios('Morning')).toEqual([['11:00 am', false, null]])) // 11:00 of Monday is not 11:00 of Wednesday
    await pick('11:00 am')
    expect(save().textContent).toBe('Move to Wed 16 Dec, 11:00 am')
    await act(async () => { fireEvent.click(save()) })
    await pass(10)
    expect(toast()).toBe('Moved to Wed 16 Dec, 11:00 am with Shreya')
    await waitFor(() => expect(document.activeElement.tagName).toBe('H1')) // its card is not on this page any more
  })

  it('slow network: the card goes only after the sheet has closed, and the focus is not lost with it', async () => {
    let answer
    const slow = () => new Promise((resolve) => { answer = () => ok(todayData({ shreya: [MEERA] }))().then(resolve) })
    await openMove({ [MOVE]: moved({ date: '2026-12-16' }), [TODAY]: [ok(todayData()), slow] })
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    await pass(10)
    expect(document.activeElement.textContent).toContain('Priya Shah') // still there
    await act(async () => { await answer() })
    expect(document.activeElement.tagName).toBe('H1')
  })

  it('a chosen time stays with another stylist if that one is free then too', async () => {
    await openMove()
    await pick('12:15 pm')
    await pick('Ravi')
    await within(dialog('Move booking')).findByRole('radio', { name: '12:30 pm' })
    expect(save().textContent).toBe('Move to 12:15 pm')
  })

  it('while the times load: no old times, nothing to send, the stylists stay', async () => {
    await openMove({ [`${OPTIONS}?staffId=ravi`]: never })
    await pick('12:15 pm')
    await pick('Ravi')
    expect(radios('Stylist')[1]).toEqual(['Ravi', true, null])
    expect(within(dialog('Move booking')).queryByRole('radiogroup', { name: 'Date' })).toBeNull()
    expect(dialog('Move booking').querySelector('[data-skeleton]')).toBeTruthy()
    expect([save().textContent, save().getAttribute('aria-disabled')]).toEqual(['Pick a time', 'true'])
  })

  it('409: banner with the focus, the times are read again, the owner chooses again', async () => {
    const sent = vi.fn(refuse(409, 'SLOT_TAKEN', 'taken', { nearby: [] }))
    const fetch = await openMove({ [MOVE]: sent, [OPTIONS]: [options(), options({ slots: [slot('11:00'), slot('17:00')] })] })
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    const title = await screen.findByText('12:15 pm was just booked')
    expect(document.activeElement).toBe(title)
    expect(title.closest('[role=status]').textContent).toContain('Pick another time or stylist.')
    await waitFor(() => expect(within(dialog('Move booking')).queryByRole('radio', { name: '12:15 pm' })).toBeNull())
    expect(fetch.count(OPTIONS)).toBe(2)
    expect(save().getAttribute('aria-disabled')).toBe('true')
    await pick('11:00 am')
    expect(screen.queryByText('12:15 pm was just booked')).toBeNull()
  })

  it('409, but the time is free again in the new list: still the owner decides', async () => {
    await openMove({ [MOVE]: refuse(409, 'SLOT_TAKEN', 'taken', { nearby: [] }) })
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    await screen.findByText('12:15 pm was just booked')
    expect(radios('Afternoon')).toEqual([['12:15 pm', false, null]])
    expect(save().textContent).toBe('Pick a time')
  })

  it('cancelled by the customer meanwhile: back in the drawer, which says so', async () => {
    await openMove({ [MOVE]: refuse(409, 'INVALID_STATUS', 'Only booked or waiting bookings can be moved'), [ONE]: [ok(detail(PRIYA)), ok(detail(PRIYA, { status: 'cancelled', cancelledBy: 'customer', allowedActions: [] }))] })
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    await waitFor(() => expect(dialog('Move booking')).toBeNull())
    expect(screen.getByRole('alert').textContent).toContain('Only booked or waiting bookings can be moved')
    expect(await screen.findByText('Cancelled by the customer')).toBeTruthy()
  })

  it('no network: said in the sheet, the choice stays; loading fails → Retry', async () => {
    await openDrawer({ [MOVE]: offline, [OPTIONS]: [offline, options()] })
    await press('Move to…')
    await press('Retry')
    await within(dialog('Move booking')).findByRole('radiogroup', { name: 'Stylist' })
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    expect((await screen.findByRole('alert')).textContent).toContain('Could not move the booking')
    expect(save().textContent).toBe('Move to 12:15 pm')
  })

  it('no free day, or nobody can do it: says what to do', async () => {
    await openMove({ [OPTIONS]: options({ days: DAYS.map((d) => ({ ...d, status: 'full', free: 0 })), date: null, slots: [] }), [`${OPTIONS}?staffId=ravi`]: options({ staffId: null, days: [], date: null, slots: [], staff: [STAFF[2]] }) })
    expect(within(dialog('Move booking')).getByText('Shreya has no free time in the next 3 days. Try another stylist.')).toBeTruthy()
    await pick('Ravi')
    expect(await within(dialog('Move booking')).findByText('No stylist can do all of this any more.')).toBeTruthy()
    expect(dialog('Move booking').textContent).not.toMatch(/Call Priya|We email/)
  })

  it('says before the move who tells the customer: the email, or the owner', async () => {
    await openMove({ [ONE]: ok(detail(PRIYA, WITH_EMAIL)) })
    expect(dialog('Move booking').textContent).toContain('We email Priya the new time.')
  })

  it('Keep current time: nothing sent, focus back on "Move to…"', async () => {
    const sent = vi.fn(moved())
    await openMove({ [MOVE]: sent })
    await pick('12:15 pm')
    await press('Keep current time')
    expect(dialog('Move booking')).toBeNull()
    expect(document.activeElement.textContent).toBe('Move to…')
    expect(sent).not.toHaveBeenCalled()
  })

  it('no email address: the toast asks to call, with a link, and stays until dismissed', async () => {
    await openMove({ [MOVE]: moved({ customer: { name: 'Priya Shah', phone: '+919825012345' } }) })
    expect(dialog('Move booking').textContent).toContain('No email on file. Call Priya after the move: 98250 12345')
    expect(within(dialog('Move booking')).getByRole('link').getAttribute('href')).toBe('tel:+919825012345')
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    await pass(20000)
    expect(toast()).toContain('Moved to 12:15 pm with Ravi. No email sent, please call Priya Shah')
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+919825012345')
    await press('Dismiss')
    expect(toast()).toBe('')
  })

  it('a walk-in without a phone and an email: nobody to call', async () => {
    const customer = { name: 'Walk-in' }
    await openMove({ [ONE]: ok(detail(PRIYA, { customer: { ...customer, name: 'Priya Shah' } })), [MOVE]: moved({ customer }) })
    expect(dialog('Move booking').textContent).not.toMatch(/email|call/i)
    await pick('12:15 pm')
    await act(async () => { fireEvent.click(save()) })
    await pass(10)
    expect(toast()).toBe('Moved to 12:15 pm with Ravi')
    await pass(7000)
    expect(toast()).toBe('')
  })

  it('Esc closes the move sheet first and gives the focus to "Move to…", then the drawer, then the card has it', async () => {
    await openMove()
    await act(async () => { dialog('Move booking').close() }) // what the browser does on Esc: the top one only
    expect(dialog('Move booking')).toBeNull()
    expect(document.activeElement.textContent).toBe('Move to…')
    await act(async () => { dialog('Priya Shah').close() })
    await pass(10)
    expect(document.activeElement.id).toBe('booking-priya')
  })

  it('logged out everywhere meanwhile → login', async () => {
    await openMove({ [`${OPTIONS}?staffId=ravi`]: loggedOut, 'GET /auth/me': [ok({ owner: { email: 'a@example.com' }, salon: { name: 'G', timezone: 'Asia/Kolkata' } }), loggedOut] })
    await pick('Ravi')
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
  })
})

describe('O4 cancel', () => {
  const refunded = (status) => detail({ ...PRIYA, status: 'cancelled' }, { cancelledBy: 'salon', cancelReason: 'Stylist unwell', allowedActions: [], refund: { status, amountPaise: 20000, tries: 1 } })
  const ASK = 'Cancel this booking?'
  async function ask(over) {
    const fetch = await openDrawer(over)
    await press('Cancel booking')
    return fetch
  }

  it('one tap never cancels, nor does a double tap; the refund is said before', async () => {
    const sent = vi.fn(ok(refunded('pending')))
    await ask({ [CANCEL]: sent })
    expect(document.activeElement.textContent).toBe(ASK) // not the field: no keyboard over the question
    const text = dialog(ASK).textContent
    expect(text).toContain('Customer gets a full refund of ₹200Refunds reach their bank or UPI in 5–7 working days.')
    expect(text).toContain('Priya Shah · Mon 14 Dec · 10:30 am with Shreya')
    await press('Yes, cancel booking') // the second half of a double tap
    expect(sent).not.toHaveBeenCalled()
    expect(dialog(ASK)).toBeTruthy()
    await pass(600)
    await press('Yes, cancel booking')
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('with a reason: sheet closes, the drawer stays and shows the pending refund', async () => {
    const sent = vi.fn(ok(refunded('pending')))
    const fetch = await ask({ [CANCEL]: sent, [ONE]: [ok(detail(PRIYA)), ok(refunded('pending'))], [TODAY]: [ok(todayData()), ok(todayData({ shreya: [MEERA] }))] })
    await pass(600)
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: ' Stylist unwell ' } })
    await press('Yes, cancel booking')
    expect(sent.mock.calls).toEqual([[{ reason: 'Stylist unwell' }]])
    expect(dialog(ASK)).toBeNull()
    const drawer = dialog('Priya Shah')
    expect(within(drawer).getByText('Refund of ₹200 is on its way')).toBeTruthy()
    expect(drawer.textContent).toContain('Cancelled by you · Stylist unwell')
    expect(document.activeElement.textContent).toMatch(/^Status:\s*Cancelled$/)
    expect(within(drawer).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Close'])
    expect(fetch.count(TODAY)).toBe(2)
    await press('Close')
    await pass(10)
    expect(document.activeElement.tagName).toBe('H1')
  })

  it('the refund was refused: the drawer says it and offers another try', async () => {
    await ask({ [CANCEL]: ok(refunded('failed')) })
    await pass(600)
    await press('Yes, cancel booking')
    expect(await screen.findByRole('button', { name: 'Try refund again' })).toBeTruthy()
    expect(dialog('Priya Shah').textContent).toContain('Tried once.')
  })

  it('nothing paid: says so. No reason: none is sent', async () => {
    const sent = vi.fn(ok(refunded('pending')))
    await ask({ [ONE]: ok(detail(PRIYA, { payment: { mode: 'at_salon', paidPaise: 0, dueAtSalonPaise: 161900 } })), [CANCEL]: sent })
    expect(dialog(ASK).textContent).toContain('Nothing was paid, so there is nothing to refund')
    expect(dialog(ASK).textContent).not.toContain('full refund')
    await pass(600)
    await press('Yes, cancel booking')
    expect(sent.mock.calls).toEqual([[{}]])
  })

  it.each([
    [{ name: 'Priya Shah', phone: '+919825012345', email: 'p@example.com' }, 'We email Priya that the salon cancelled.', 'Shown to the customer in the cancellation email'],
    [{ name: 'Priya Shah', phone: '+919825012345' }, 'No email on file. Call Priya: 98250 12345', "Only for you, the customer doesn't see it"],
  ])('who tells the customer: %j', async (customer, words, helper) => {
    await ask({ [ONE]: ok(detail(PRIYA, { customer })) })
    expect(dialog(ASK).textContent).toContain(words)
    expect(dialog(ASK).textContent).toContain(helper) // the reason goes nowhere without an address
  })

  it('Keep booking: nothing sent, focus back on "Cancel booking"', async () => {
    await ask()
    await press('Keep booking')
    expect(dialog(ASK)).toBeNull()
    expect(document.activeElement.textContent).toBe('Cancel booking')
  })

  it('it failed: said in the drawer, and the reason is still there', async () => {
    await ask({ [CANCEL]: offline })
    await pass(600)
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Power cut' } })
    await press('Yes, cancel booking')
    expect(await within(dialog('Priya Shah')).findByRole('alert')).toBeTruthy()
    await press('Cancel booking')
    expect(screen.getByLabelText('Reason (optional)').value).toBe('Power cut')
  })
})

it('a move to another stylist on another phone is read again in the open drawer', async () => {
  await openDrawer({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [MEERA], ravi: [PRIYA, card('x', 'X', '10:00', '10:30')] }))], [ONE]: [ok(detail(PRIYA)), ok(detail(PRIYA, { staffName: 'Ravi' }))] })
  await socket.emit('booking.updated', {})
  await waitFor(() => expect(dialog('Priya Shah').textContent).toContain('12:15 pm · Ravi'))
})
