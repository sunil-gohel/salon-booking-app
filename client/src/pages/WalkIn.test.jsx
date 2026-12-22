// O5 · Add walk-in, on top of Today.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, card, loggedOut, MEERA, NOW, openOwner, PRIYA, setWide, socket, todayData } from '../test/owner.jsx'
import { never, offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => {
  setWide(false)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(NOW), shouldAdvanceTime: true })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const TODAY = 'GET /owner/today', ADD = 'POST /owner/walk-ins'
const free = (ids) => `GET /owner/free-now?serviceIds=${ids}`
const service = (id, name, durationMin, pricePaise, isActive = true) => ({ id, name, category: 'Hair', durationMin, pricePaise, isActive, sortOrder: 1 })
const services = [service('cut', 'Haircut', 45, 50000), service('beard', 'Beard trim', 15, 15000), service('spa', 'Hair spa', 60, 90000, false)]
const who = (staffId, name, over = { free: true }) => ({ staffId, name, ...over })
const at = (nextTime) => ({ free: false, nextTime })
const list = (...staff) => ok({ time: '10:45', totalMin: 45, staff })
const RAVI = who('ravi', 'Ravi'), NEHA = who('neha', 'Neha'), SHREYA = who('shreya', 'Shreya', at('12:15'))
const added = (staffName = 'Shreya', id = 'w1') => ok({ booking: { id, staffName, time: '10:45' } })
const WALK_IN = card('w1', 'Walk-in', '10:45', '11:30', 'in_chair', { source: 'walk_in' })

const sheet = () => screen.queryByRole('dialog', { name: 'Add walk-in' })
const inSheet = () => within(sheet())
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const tick = (name) => act(async () => { fireEvent.click(inSheet().getByRole('checkbox', { name })) })
const pick = (name) => act(async () => { fireEvent.click(inSheet().getByRole('radio', { name })) })
const radios = () => inSheet().queryAllByRole('radio').map((r) => [r.closest('label').querySelector('.sr-only:not(input)').textContent, r.checked, r.getAttribute('aria-disabled')])
const button = () => inSheet().getAllByRole('button').at(-1)
const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()

async function openSheet(over, opener = 'Add walk-in') {
  const fetch = answerOwner({ 'GET /owner/services': ok({ services }), [free('cut')]: list(RAVI, NEHA, SHREYA), ...over })
  const router = await openOwner()
  await screen.findByText('Booked', { selector: 'dt' })
  await press(opener)
  return { fetch, router }
}
const chosen = async (over) => {
  const r = await openSheet(over)
  await inSheet().findByRole('checkbox', { name: 'Haircut' })
  await tick('Haircut')
  await inSheet().findAllByRole('radio')
  return r
}

describe('O5 services', () => {
  it('service first: also hidden ones, with a tag; nobody is listed before a service is chosen', async () => {
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    const { fetch } = await openSheet()
    expect(modal).toHaveBeenCalled() // a modal dialog: the browser traps the focus
    modal.mockRestore()
    await inSheet().findByRole('checkbox', { name: 'Haircut' })
    expect(inSheet().getAllByRole('checkbox').map((c) => c.textContent)).toEqual(['Haircut', 'Beard trim', 'Hair spaNot shown online'])
    const headings = inSheet().getAllByRole('heading').map((h) => h.textContent)
    expect(headings).toEqual(['Add walk-in', 'Service', "Who's free now?"])
    expect(radios()).toEqual([])
    expect(document.activeElement.textContent).toBe('Add walk-in') // the heading: focus in the phone field would open the keyboard
    expect(button().textContent).toBe('Pick a service')
    expect(button().getAttribute('aria-disabled')).toBe('true')
    await act(async () => { fireEvent.click(button()) })
    expect(fetch.count(ADD)).toBe(0)
  })

  it('loading error → Retry; a salon without services gets the way to add one', async () => {
    await openSheet({ 'GET /owner/services': [offline, ok({ services: [] })] })
    await press('Retry')
    expect((await inSheet().findByRole('link', { name: 'Add a service' })).getAttribute('href')).toBe('/owner/services')
  })

  it('"New booking" on a wide screen opens the same sheet, and gets the focus back', async () => {
    setWide(true)
    await openSheet({}, 'New booking')
    expect(sheet()).toBeTruthy()
    await press('Close')
    await pass(10)
    expect(document.activeElement.textContent).toBe('New booking')
  })
})

describe('O5 who is free', () => {
  it('radio group: first free stylist chosen, others with their time, or disabled with the reason', async () => {
    await chosen({ [free('cut')]: list(SHREYA, who('asha', 'Asha', { free: false, nextTime: null, cannotDo: ['Haircut', 'Hair spa'] }), who('om', 'Om', at(null)), RAVI, NEHA) })
    expect(inSheet().getByRole('radiogroup', { name: "Who's free now?" })).toBeTruthy()
    expect(radios()).toEqual([
      ['Shreya, Free at 12:15 pm', false, null],
      ["Asha, Doesn't do Haircut and Hair spa", false, 'true'],
      ['Om, No time left today', false, 'true'],
      ['Ravi, Free now', true, null],
      ['Neha, Free now', false, null],
    ])
    // Green on the plum of the selected card has a contrast of only 4.2: text/primary there
    const freeNow = inSheet().getAllByText('Free now', { selector: '[data-description]' })
    expect(freeNow.map((x) => x.classList.contains('text-text-primary'))).toEqual([true, false])
    expect([...sheet().querySelectorAll('.text-status-success')].map((x) => x.closest('label').querySelector('.text-body-strong').textContent)).toEqual(['Neha'])
    expect(inSheet().getByText('45 min · ₹500')).toBeTruthy()
    await pick(/Asha/)
    expect(radios()[1][1]).toBe(false)
    expect(button().textContent).toBe('Add walk-in · start now')
    await pick(/Shreya/)
    expect(button().textContent).toBe('Add walk-in · 12:15 pm')
  })

  it('nobody free now: no one is chosen for the owner', async () => {
    await chosen({ [free('cut')]: list(SHREYA) })
    expect(radios()).toEqual([['Shreya, Free at 12:15 pm', false, null]])
    expect(button().getAttribute('aria-disabled')).toBe('true')
    expect(button().textContent).toBe('Pick a stylist')
    const hint = 'Nobody is free right now. Pick a later time, or tell the customer the wait.'
    expect(inSheet().getByText(hint).getAttribute('role')).toBe('status')
    await pick(/Shreya/)
    expect(inSheet().queryByText(hint)).toBeNull()
    expect(button().textContent).toBe('Add walk-in · 12:15 pm')
  })

  it('no time left today, or nobody can do it: no advice to pick a later time', async () => {
    await chosen({ [free('cut')]: list(who('om', 'Om', at(null))) })
    expect(inSheet().queryByText(/Nobody is free right now/)).toBeNull()
    expect(button().textContent).toBe('Add walk-in')
    expect(button().getAttribute('aria-disabled')).toBe('true')
  })

  it('another service asks again; an own choice stays if possible, a slow old answer never wins', async () => {
    let answerOld
    await chosen({
      [free('cut')]: [list(RAVI, NEHA), () => new Promise((resolve) => { answerOld = () => resolve(new Response(JSON.stringify({ staff: [RAVI] }), { status: 200 })) })],
      [free('cut,beard')]: list(RAVI, NEHA, who('shreya', 'Shreya', { free: false, nextTime: null, cannotDo: ['Beard trim'] })),
    })
    await pick(/Neha/)
    await tick('Beard trim')
    await waitFor(() => expect(radios().map((r) => r[1])).toEqual([false, true, false]))
    expect(inSheet().getByText('1h · ₹650')).toBeTruthy()
    await tick('Beard trim') // back to the haircut: slow this time
    await tick('Beard trim')
    await act(async () => { answerOld() })
    expect(radios()).toHaveLength(3)
  })

  it('while asking, the old list is gone and nothing can be added', async () => {
    const { fetch } = await chosen({ [free('cut,beard')]: never })
    expect(sheet().querySelectorAll('[data-skeleton]')).toHaveLength(0)
    await tick('Beard trim')
    expect(radios()).toEqual([])
    expect(sheet().querySelectorAll('[data-skeleton][aria-hidden="true"]')).toHaveLength(3)
    expect(inSheet().getByText('Checking who is free…').getAttribute('role')).toBe('status')
    expect([button().textContent, button().getAttribute('aria-disabled')]).toEqual(['Add walk-in', 'true'])
    await act(async () => { fireEvent.click(button()) })
    expect(fetch.count(ADD)).toBe(0)
  })

  it.each([['chosen for the owner', false], ['tapped by the owner', true]])('a live change on Today reads the list again, never moving on to somebody else: %s', async (_, own) => {
    await chosen({
      [TODAY]: [ok(todayData()), ok(todayData({ ravi: [card('neel', 'Neel K.', '10:45', '11:30')] }))],
      [free('cut')]: [list(RAVI, NEHA), list(who('ravi', 'Ravi', at('11:30')), NEHA)],
    })
    if (own) { await pick(/Neha/); await pick(/Ravi/) }
    await socket.emit('booking.created', { ...MEERA, date: '2026-12-14' })
    // Not free now any more: only an own choice stays (O5 note 3)
    await waitFor(() => expect(radios()).toEqual([['Ravi, Free at 11:30 am', own, null], ['Neha, Free now', false, null]]))
    expect(button().textContent).toBe(own ? 'Add walk-in · 11:30 am' : 'Pick a stylist')
  })

  it('the next quarter of an hour reads it again', async () => {
    const { fetch } = await chosen()
    expect(fetch.count(free('cut'))).toBe(1)
    await pass(6 * 60_000)
    expect(fetch.count(free('cut'))).toBe(2)
  })

  it('no answer → Retry; nobody does all of it → says so', async () => {
    const cannot = (id) => who(id, id, { free: false, nextTime: null, cannotDo: ['Haircut'] })
    await openSheet({ [free('cut')]: [offline, list(cannot('a'), cannot('b'))] })
    await inSheet().findByRole('checkbox', { name: 'Haircut' })
    await tick('Haircut')
    await press('Retry')
    expect(await inSheet().findByText('No stylist does all of this. Choose fewer services.')).toBeTruthy()
  })
})

describe('O5 add', () => {
  it('sent once, sheet closes, Today is read again, one toast, focus back on "Add walk-in"', async () => {
    const sent = vi.fn(added('Ravi'))
    const { fetch } = await chosen({ [ADD]: sent, [TODAY]: [ok(todayData()), ok(todayData({ ravi: [WALK_IN] }))] })
    await act(async () => { const b = button(); fireEvent.click(b); fireEvent.click(b) })
    await waitFor(() => expect(sheet()).toBeNull())
    expect(sent.mock.calls).toEqual([[{ serviceIds: ['cut'], staffId: 'ravi', start: 'now', customer: {} }]])
    expect(fetch.count(TODAY)).toBe(2)
    expect(await screen.findByText('Walk-in')).toBeTruthy() // the card
    await pass(10)
    expect(toast()).toBe('Walk-in added for Ravi') // and not "New booking · Walk-in"
    expect(document.activeElement.textContent).toBe('Add walk-in')
  })

  it('the socket is faster than the answer: still only the own toast; another new booking is counted', async () => {
    let answerAdd
    await chosen({
      [ADD]: () => new Promise((resolve) => { answerAdd = async () => resolve(await added('Ravi')()) }),
      [TODAY]: [ok(todayData()), ok(todayData({ shreya: [PRIYA, MEERA, card('neel', 'Neel K.', '16:00', '16:40')], ravi: [WALK_IN] }))],
    })
    await press(/^Add walk-in · /)
    await socket.emit('booking.created', { ...WALK_IN, date: '2026-12-14' })
    await screen.findByText('Neel K.')
    expect(toast()).toBe('')
    await act(async () => { await answerAdd() })
    await waitFor(() => expect(toast()).toBe('Walk-in added for Ravi · 1 more new booking'))
  })

  it('later today, with a phone number as the customer writes it', async () => {
    const sent = vi.fn(added())
    await chosen({ [ADD]: sent })
    await pick(/Shreya/)
    const phone = inSheet().getByLabelText('Customer phone (optional)')
    expect(document.getElementById(phone.getAttribute('aria-describedby')).textContent).toBe('Add it to remember them next time') // no receipt: nothing sends one
    fireEvent.change(phone, { target: { value: '098250 12345' } })
    await press('Add walk-in · 12:15 pm')
    expect(sent.mock.calls).toEqual([[{ serviceIds: ['cut'], staffId: 'shreya', start: '12:15', customer: { phone: '+919825012345' } }]])
    await waitFor(() => expect(toast()).toBe('Walk-in added for Shreya'))
  })

  it('a wrong number is not sent: error at the field, focus there', async () => {
    const { fetch } = await chosen()
    const phone = inSheet().getByLabelText('Customer phone (optional)')
    fireEvent.change(phone, { target: { value: '98250' } })
    await press(/^Add walk-in · /)
    expect(fetch.count(ADD)).toBe(0)
    expect(inSheet().getByText('Enter a 10-digit mobile number, or leave it empty')).toBeTruthy()
    expect(document.activeElement).toBe(phone)
  })

  it('409: an online booking was faster → banner, fresh list, the owner chooses again', async () => {
    const sent = vi.fn(refuse(409, 'SLOT_TAKEN', 'taken', { nearby: [] }))
    const { fetch } = await chosen({
      [ADD]: sent,
      [free('cut')]: [list(who('shreya', 'Shreya'), RAVI), list(SHREYA, RAVI)],
    })
    await pick(/Ravi/)
    await pick(/Shreya/) // also an own choice is gone afterwards
    await press(/^Add walk-in · /)
    const title = await inSheet().findByText('Shreya just got booked')
    expect(title.closest('[role="status"]').textContent).toBe('Shreya just got bookedPick another time or stylist.')
    // Above everything else in the sheet
    expect(title.compareDocumentPosition(inSheet().getByRole('heading', { name: 'Service' }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await waitFor(() => expect(radios()).toEqual([['Shreya, Free at 12:15 pm', false, null], ['Ravi, Free now', false, null]]))
    expect(document.activeElement.textContent).toBe('Shreya just got booked')
    expect(button().textContent).toBe('Pick a stylist')
    expect(fetch.count(free('cut'))).toBe(2)
    await act(async () => { fireEvent.click(button()) }) // nothing chosen, nothing sent
    expect(sent).toHaveBeenCalledTimes(1)
    await pick(/Ravi/)
    expect(inSheet().queryByText(/just got booked/)).toBeNull()
    await press('Add walk-in · start now')
    expect(sent.mock.calls[1][0].staffId).toBe('ravi')
  })

  it('no network: says so, keeps everything, and looks who is free (it may have worked)', async () => {
    const { fetch } = await chosen({ [ADD]: offline })
    await press(/^Add walk-in · /)
    expect((await inSheet().findByRole('alert')).textContent).toContain('Could not add the walk-in')
    expect(inSheet().getByRole('checkbox', { name: 'Haircut' }).getAttribute('aria-checked')).toBe('true')
    expect(fetch.count(free('cut'))).toBe(2)
  })

  it('logged out everywhere meanwhile → login', async () => {
    const { router } = await chosen({ [ADD]: loggedOut, 'GET /auth/me': [answerMe, loggedOut] })
    await press(/^Add walk-in · /)
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner/login'))
  })
})
const answerMe = ok({ owner: { email: 'a@example.com' }, salon: { name: 'G', timezone: 'Asia/Kolkata' } })
