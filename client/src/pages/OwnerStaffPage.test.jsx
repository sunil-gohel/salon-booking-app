// O8 · Staff
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, card, detail, NOW, openOwner, setWide } from '../test/owner.jsx'
import { offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => {
  setWide(false)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(NOW), shouldAdvanceTime: true })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const days = (list, start, end) => list.map((day) => ({ day, start, end }))
const RAVI = {
  id: 'ravi', name: 'Ravi', role: 'Hair & beard', serviceIds: ['cut'], isActive: true, sortOrder: 1,
  weeklyHours: days([1, 3], '12:00', '19:00'), breaks: days([1], '15:00', '16:00'), leaves: [{ date: '2026-12-01' }, { date: '2026-12-16', reason: 'Wedding' }],
}
const NEHA = { ...RAVI, id: 'neha', name: 'Neha', role: '', weeklyHours: [], breaks: [], leaves: [], isActive: false }
const SERVICES = [{ id: 'cut', name: 'Haircut', isActive: true }, { id: 'ker', name: 'Keratin', isActive: false }]
const SALON = { openingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '20:00', closed: day === 2 })), closedDates: [] }
const SAVE = 'PATCH /owner/staff/ravi', GAPS = 'GET /owner/salon'
const salon = (setupGaps = []) => ok({ salon: SALON, setupGaps })
const OUT = [{ id: 'priya', customer: 'Priya Shah', date: '2026-12-14', time: '18:00', end: '19:00', reason: 'hours' }, { id: 'meera', customer: 'Meera K.', date: '2026-12-16', time: '18:15', end: '19:00', reason: 'hours' }]
const outside = (bookings = OUT) => refuse(409, 'BOOKINGS_NEED_ATTENTION', 'attention', { bookings })

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const flip = (name) => act(async () => { fireEvent.click(screen.getByRole('switch', { name })) })
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const times = (day) => [screen.queryByLabelText(`${day} from`)?.value, screen.queryByLabelText(`${day} to`)?.value]
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()
const errors = () => [...document.querySelectorAll('[aria-invalid]')].map((f) => document.getElementById(f.getAttribute('aria-describedby')).textContent)

async function openStaff(over, staff = [RAVI, NEHA]) {
  const fetch = answerOwner({ 'GET /owner/staff': ok({ staff }), 'GET /owner/services': ok({ services: SERVICES }), [GAPS]: salon(), ...over })
  await openOwner('/owner/staff')
  await screen.findByRole('heading', { level: 1, name: 'Staff' })
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return fetch
}
async function editRavi(over) {
  const sent = vi.fn(ok({ staff: RAVI }))
  const fetch = await openStaff({ [SAVE]: sent, ...over })
  await press('Edit Ravi')
  return { fetch, sent }
}

describe('O8 list', () => {
  it("name, role, the week, the next leave, and who cannot be booked", async () => {
    await openStaff()
    const [ravi, neha] = screen.getAllByRole('heading', { level: 2 }).map((h) => h.closest('li').textContent)
    expect(ravi).toBe('RaviEditHair & beardMon · 12 pm – 7 pm · Break 3–4 pmWed · 12 pm – 7 pmOn leave Wed 16')
    expect(neha).toBe('NehaEditNo working daysNot working here')
  })

  it('empty; loading fails → Retry', async () => {
    await openStaff({ 'GET /owner/staff': [offline, ok({ staff: [] })] })
    await press('Retry')
    expect(await screen.findByText('No stylists yet')).toBeTruthy()
  })
})

describe('edit', () => {
  it('nothing changed: the same goes back, past leave too; toast and focus', async () => {
    const { sent } = await editRavi()
    expect(document.activeElement.textContent).toBe('Edit Ravi')
    await press('Save changes')
    const { name, role, serviceIds, weeklyHours, breaks, leaves } = RAVI
    expect(sent.mock.calls).toEqual([[{ name, role, serviceIds, isActive: true, weeklyHours, breaks, leaves }]])
    expect(toast()).toBe('Ravi saved')
    await pass(10)
    expect(document.activeElement.getAttribute('aria-label')).toBe('Edit Ravi')
  })

  it('skills are chips, hidden services too', async () => {
    const { sent } = await editRavi()
    const skills = within(screen.getByRole('group', { name: 'Services Ravi does' }))
    expect(skills.getByRole('checkbox', { name: 'Haircut' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(skills.getByRole('checkbox', { name: 'Keratin, Not shown online' }))
    fireEvent.click(skills.getByRole('checkbox', { name: 'Haircut' }))
    await press('Save changes')
    expect(sent.mock.calls[0][0].serviceIds).toEqual(['ker'])
  })

  it('a day on or off; what was set comes back', async () => {
    const { sent } = await editRavi()
    const week = within(screen.getByRole('region', { name: 'Weekly hours' })).getAllByRole('switch')
    expect(week.map((s) => s.textContent)).toEqual(['', '', '', '', '', '', ''])
    expect(week.map((s) => s.closest('li').textContent)).toEqual(['Mon12:00 pm – 7:00 pm', 'TueDay off · Salon closed', 'Wed12:00 pm – 7:00 pm', 'ThuDay off', 'FriDay off', 'SatDay off', 'SunDay off'])
    expect(times('Monday')).toEqual([undefined, undefined]) // the switch opens nothing, the day does
    await press(/^Thursday/)
    expect(screen.getByRole('switch', { name: 'Thursday, working' }).getAttribute('aria-checked')).toBe('true')
    expect(times('Thursday')).toEqual(['10:00', '20:00'])
    type('Thursday to', '18:15')
    await press(/^Monday/)
    expect(times('Monday')).toEqual(['12:00', '19:00'])
    await flip(/^Monday/)
    expect(times('Monday')).toEqual([undefined, undefined])
    await flip(/^Monday/)
    await press(/^Monday/)
    expect(times('Monday')).toEqual(['12:00', '19:00'])
    await flip(/^Monday/)
    await press('Save changes')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: [{ day: 3, start: '12:00', end: '19:00' }, { day: 4, start: '10:00', end: '18:15' }], breaks: [{ day: 4, start: '15:00', end: '16:00' }] })
  })

  it('copy the first working day to the others; days off stay off', async () => {
    const { sent } = await editRavi()
    await flip(/^Friday/)
    await press('Copy Monday to all working days')
    expect(screen.getByText('Copied to all working days').getAttribute('role')).toBe('status')
    await press('Save changes')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: days([1, 3, 5], '12:00', '19:00'), breaks: days([1, 3, 5], '15:00', '16:00') })
  })

  it('one break for all working days: add, change, remove', async () => {
    const { sent } = await editRavi()
    expect(document.body.textContent).toContain('Mon · 3–4 pmWed · no break')
    await press('Edit break')
    await press('Remove break 3:00 pm')
    await press('Add break')
    expect(times('Break')).toEqual(['13:00', '14:00'])
    type('Break to', '13:30')
    await press('Save changes')
    expect(sent.mock.calls[0][0].breaks).toEqual(days([1, 3], '13:00', '13:30'))
  })

  it('leave: choose a date; the past is refused; one that was not added yet is saved too', async () => {
    const { sent } = await editRavi()
    expect(screen.getByText('Wed 16 Dec · Wedding')).toBeTruthy()
    expect(screen.queryByText(/1 Dec/)).toBeNull() // over
    expect(screen.queryByLabelText('Day off')).toBeNull()
    await press('Add a leave day')
    expect(document.activeElement).toBe(screen.getByLabelText('Day off'))
    type('Day off', '2026-12-13')
    await press('Add leave')
    expect(errors()).toEqual(['Choose today or a later date'])
    type('Day off', '2026-12-24')
    await press('Add leave')
    await press('Remove leave on Wed 16 Dec')
    await press('Add a leave day')
    type('Day off', '2026-12-31')
    await press('Save changes')
    expect(sent.mock.calls[0][0].leaves).toEqual([{ date: '2026-12-01' }, { date: '2026-12-24' }, { date: '2026-12-31' }])
  })

  it('all mistakes at once, the focus on the first', async () => {
    const { sent } = await editRavi()
    type('Name', ' ')
    await press(/^Monday/)
    type('Monday to', '11:00')
    await press(/^Monday/) // closed again: the mistake opens it
    await press('Edit break')
    type('Break to', '15:00')
    await press('Add a leave day')
    type('Day off', '2026-12-01')
    await press('Save changes')
    expect(errors()).toEqual(['Enter a name', 'Must be later than the start', 'Must be later than the start', 'Choose today or a later date'])
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
    type('Name', 'Ravi')
    await press('Save changes')
    await pass(10)
    expect(document.activeElement).toBe(screen.getByLabelText('Monday to'))
    type('Monday to', '19:00')
    expect(times('Monday')).toEqual(['12:00', '19:00']) // it does not close under the finger
    expect(sent).not.toHaveBeenCalled()
  })

  it("a new stylist starts with the salon's hours; the setup warning is read again", async () => {
    const sent = vi.fn(ok({ staff: { ...RAVI, id: 'new', name: 'Asha' } }))
    const fetch = await openStaff({ 'POST /owner/staff': sent, [GAPS]: [salon(['staff']), salon(['staff']), salon()] }, [])
    expect(await screen.findByText("Customers can't book right now")).toBeTruthy()
    await press('Add your first stylist')
    type('Name', 'Asha')
    await press('Add stylist')
    expect(sent.mock.calls[0][0]).toEqual({ name: 'Asha', role: '', serviceIds: [], weeklyHours: days([1, 3, 4, 5, 6, 0], '10:00', '20:00'), breaks: [], leaves: [] })
    expect(toast()).toBe('Asha added')
    await waitFor(() => expect(screen.queryByText("Customers can't book right now")).toBeNull())
    expect(fetch.count(GAPS)).toBe(3)
  })
})

describe('bookings outside the new hours', () => {
  const TITLE = '2 bookings fall outside the new hours'
  async function warned(over, ...answers) {
    const sent = vi.fn((body) => (answers.length > 1 ? answers.shift() : answers[0] ?? outside())(body))
    const { fetch } = await editRavi({ [SAVE]: sent, ...over })
    await press(/^Monday/)
    type('Monday to', '18:00')
    await press('Save changes')
    await pass(600) // not the second half of a double tap
    return { fetch, sent }
  }

  it('a Banner with the focus and every booking, before anything is saved; saving again keeps them', async () => {
    const { sent } = await warned({}, outside(), ok({ staff: RAVI }))
    expect(document.activeElement.textContent).toBe(TITLE)
    expect(document.body.textContent).toContain('They stay booked. Open them to move or cancel before saving.')
    expect(screen.queryByRole('button', { name: /Meera/ })).toBeNull()
    await press('Open 2 bookings')
    expect(document.activeElement.textContent).toBe('Priya Shah · Mon 14 Dec, 6:00 pm')
    expect(screen.getByRole('button', { name: 'Meera K. · Wed 16 Dec, 6:15 pm' })).toBeTruthy()
    expect(sent.mock.calls[0][0].acceptBookings).toBeUndefined()
    await press('Save changes')
    expect(sent.mock.calls[1][0].acceptBookings).toEqual(['priya', 'meera'])
    expect(toast()).toBe('Ravi saved · 2 bookings are still to move or cancel')
  })

  it('a double tap on Save accepts nothing', async () => {
    const sent = vi.fn(outside())
    await editRavi({ [SAVE]: sent })
    await press('Save changes')
    await press('Save changes')
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('other hours after the warning: nothing is accepted in advance', async () => {
    const { sent } = await warned()
    type('Monday to', '17:00')
    expect(screen.queryByText(TITLE)).toBeNull()
    await press('Save changes')
    expect(sent.mock.calls[1][0].acceptBookings).toBeUndefined()
  })

  it('open one, cancel it there: it leaves the list, the form is still as it was', async () => {
    const PRIYA = card('priya', 'Priya Shah', '18:00', '19:00')
    const gone = detail({ ...PRIYA, status: 'cancelled' }, { cancelledBy: 'salon', allowedActions: [], staffId: 'ravi' })
    await warned({ 'GET /owner/bookings/priya': [ok(detail(PRIYA, { staffId: 'ravi' })), ok(gone)], 'POST /owner/bookings/priya/cancel': ok(gone) })
    await press('Open 2 bookings')
    await press('Priya Shah · Mon 14 Dec, 6:00 pm')
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Cancel booking' }))
    await pass(600)
    await press('Yes, cancel booking')
    await act(async () => { drawer.close() })
    expect(await screen.findByText('1 booking falls outside the new hours')).toBeTruthy()
    expect(document.activeElement.textContent).toBe('1 booking falls outside the new hours')
    expect(times('Monday')).toEqual(['12:00', '18:00'])
  })

  it('only looked at: stays on the list, the focus is back on it', async () => {
    const { fetch } = await warned({ 'GET /owner/bookings/priya': ok(detail(card('priya', 'Priya Shah', '18:00', '19:00'))) })
    await press('Open 2 bookings')
    await press('Priya Shah · Mon 14 Dec, 6:00 pm')
    await act(async () => { screen.getByRole('dialog', { name: 'Priya Shah' }).close() })
    await pass(10)
    expect(document.activeElement.textContent).toBe('Priya Shah · Mon 14 Dec, 6:00 pm')
    expect(fetch.count('GET /owner/bookings/priya')).toBe(1)
  })

  it('no connection: a banner, the form stays', async () => {
    await editRavi({ [SAVE]: offline })
    await press('Save changes')
    expect(screen.getByRole('alert').textContent).toContain('Could not save Ravi')
  })
})

describe('"Works here"', () => {
  const worksHere = () => screen.getByRole('switch', { name: /^Works here/ })
  const warnings = (reason) => OUT.map((b) => ({ ...b, reason }))
  const title = () => document.activeElement.textContent

  it('whoever has left is at the end of the list, and can be switched on again', async () => {
    const sent = vi.fn(ok({ staff: { ...NEHA, isActive: true } }))
    await openStaff({ 'PATCH /owner/staff/neha': sent }, [NEHA, RAVI])
    const names = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(names()).toEqual(['Ravi', 'Neha'])
    await press('Edit Neha')
    expect(worksHere().getAttribute('aria-checked')).toBe('false')
    await act(async () => { fireEvent.click(worksHere()) })
    await press('Save changes')
    expect(sent.mock.calls[0][0].isActive).toBe(true)
    expect(names()).toEqual(['Neha', 'Ravi'])
    expect(screen.queryByText('Not working here')).toBeNull()
  })

  it('on by default; a new stylist has no such switch', async () => {
    await editRavi()
    expect(worksHere().getAttribute('aria-checked')).toBe('true')
    await press('Cancel')
    await press('Add')
    expect(screen.queryByRole('switch', { name: /^Works here/ })).toBeNull()
  })

  it('off with visits to come: the warning first, then saved with exactly these', async () => {
    const sent = vi.fn(ok({ staff: { ...RAVI, isActive: false } }))
    let first = true
    await editRavi({ [SAVE]: (body) => { if (first) { first = false; return outside(warnings('left'))() } return sent(body) } })
    await act(async () => { fireEvent.click(worksHere()) })
    await press('Save changes')
    expect(title()).toBe('2 bookings are still with Ravi')
    expect(screen.getByRole('button', { name: 'Open 2 bookings' })).toBeTruthy()
    await pass(600)
    await press('Save changes')
    expect(sent.mock.calls[0][0]).toMatchObject({ isActive: false, acceptBookings: ['priya', 'meera'] })
    expect(toast()).toContain('Ravi saved · 2 bookings are still to move or cancel')
    expect(screen.getAllByText('Not working here')).toHaveLength(2) // Neha too
  })

  it.each([
    ['skill', '2 bookings need a service Ravi no longer does'],
    ['hours', '2 bookings fall outside the new hours'],
  ])('the title says why: %s', async (reason, text) => {
    await editRavi({ [SAVE]: outside(warnings(reason)) })
    await press('Save changes')
    expect(title()).toBe(text)
  })
  it('more than one reason; only one booking', async () => {
    await editRavi({ [SAVE]: [outside([{ ...OUT[0], reason: 'skill' }, OUT[1]]), outside(warnings('skill').slice(1))] })
    await press('Save changes')
    expect(title()).toBe('2 bookings do not fit Ravi any more')
    await pass(600)
    await press('Save changes')
    expect(title()).toBe('1 booking needs a service Ravi no longer does')
  })

  it.each([
    ['a skill', () => fireEvent.click(screen.getByRole('checkbox', { name: 'Haircut' }))],
    ['the switch', () => fireEvent.click(screen.getByRole('switch', { name: /^Works here/ }))],
  ])('changing %s after the warning: the next save asks again', async (_, act1) => {
    const sent = vi.fn(outside())
    await editRavi({ [SAVE]: sent })
    await press('Save changes')
    await pass(600)
    await act(async () => { act1() })
    expect(screen.queryByText(/fall outside/)).toBeNull()
    await press('Save changes')
    expect(sent.mock.calls[1][0].acceptBookings).toBeUndefined()
  })

  it('someone who leaves: a visit moved to another time of theirs still needs someone else', async () => {
    const b = card('priya', 'Priya Shah', '18:00', '19:00')
    const moved = detail({ ...b, time: '17:00' }, { staffId: 'ravi', staffName: 'Ravi' })
    await editRavi({
      [SAVE]: outside(warnings('left')), 'GET /owner/bookings/priya': [ok(detail(b, { staffId: 'ravi' })), ok(moved)],
      'PATCH /owner/bookings/priya/status': ok(moved),
    })
    await press('Save changes')
    await press('Open 2 bookings')
    await press('Priya Shah · Mon 14 Dec, 6:00 pm')
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    await act(async () => { fireEvent.click(await within(drawer).findByRole('button', { name: 'Check in' })) })
    await act(async () => { drawer.close() })
    expect(await screen.findByRole('button', { name: 'Priya Shah · Mon 14 Dec, 5:00 pm' })).toBeTruthy()
  })
})
