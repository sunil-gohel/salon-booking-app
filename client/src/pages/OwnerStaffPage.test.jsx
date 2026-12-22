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
const OUT = [{ id: 'priya', customer: 'Priya Shah', date: '2026-12-14', time: '18:00', end: '19:00' }, { id: 'meera', customer: 'Meera K.', date: '2026-12-16', time: '18:15', end: '19:00' }]
const outside = (bookings = OUT) => refuse(409, 'BOOKINGS_OUTSIDE_HOURS', 'outside', { bookings })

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
  it("name, role, today's hours, the next leave, and who cannot be booked", async () => {
    await openStaff()
    const [ravi, neha] = screen.getAllByRole('heading', { level: 2 }).map((h) => h.closest('li').textContent)
    expect(ravi).toBe('RaviHair & beardEditToday 12:00 pm – 7:00 pm · Break 3:00 – 4:00On leave Wed 16 Dec')
    expect(neha).toBe('NehaEditNot working todayNot active: cannot be booked')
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
    await press('Save')
    const { name, role, serviceIds, weeklyHours, breaks, leaves } = RAVI
    expect(sent.mock.calls).toEqual([[{ name, role, serviceIds, weeklyHours, breaks, leaves }]])
    expect(toast()).toBe('Ravi saved')
    await pass(10)
    expect(document.activeElement.getAttribute('aria-label')).toBe('Edit Ravi')
  })

  it('skills are chips, hidden services too', async () => {
    const { sent } = await editRavi()
    const skills = within(screen.getByRole('group', { name: 'Skills' }))
    expect(skills.getByRole('checkbox', { name: 'Haircut' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(skills.getByRole('checkbox', { name: 'Keratin, Not shown online' }))
    fireEvent.click(skills.getByRole('checkbox', { name: 'Haircut' }))
    await press('Save')
    expect(sent.mock.calls[0][0].serviceIds).toEqual(['ker'])
  })

  it('a day on or off; what was set comes back', async () => {
    const { sent } = await editRavi()
    expect(screen.getAllByRole('switch').map((s) => s.textContent)).toEqual(['Monday', 'TuesdaySalon closed', 'Wednesday', 'ThursdayDay off', 'FridayDay off', 'SaturdayDay off', 'SundayDay off'])
    await flip(/Thursday/)
    expect(times('Thursday')).toEqual(['10:00', '20:00'])
    type('Thursday to', '18:15')
    await flip('Monday')
    expect(times('Monday')).toEqual([undefined, undefined])
    await flip(/Monday/)
    expect(times('Monday')).toEqual(['12:00', '19:00'])
    await flip('Monday')
    await press('Save')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: [{ day: 3, start: '12:00', end: '19:00' }, { day: 4, start: '10:00', end: '18:15' }], breaks: [] })
  })

  it('copy Monday to all days: not to the day the salon is closed, and it says so', async () => {
    const { sent } = await editRavi()
    await press('Copy Monday to all days')
    expect(screen.getByText('Copied, but not to Tuesday: the salon is closed').getAttribute('role')).toBe('status')
    await press('Save')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: days([1, 3, 4, 5, 6, 0], '12:00', '19:00'), breaks: days([1, 3, 4, 5, 6, 0], '15:00', '16:00') })
  })

  it('breaks: add, change, remove', async () => {
    const { sent } = await editRavi()
    await press('Remove Monday break 3:00 pm')
    await press('Add break on Wednesday')
    expect(times('Wednesday break')).toEqual(['13:00', '14:00'])
    type('Wednesday break to', '13:30')
    await press('Save')
    expect(sent.mock.calls[0][0].breaks).toEqual([{ day: 3, start: '13:00', end: '13:30' }])
  })

  it('leave: choose a date; the past is refused; one that was not added yet is saved too', async () => {
    const { sent } = await editRavi()
    expect(screen.getByText('Wed 16 Dec · Wedding')).toBeTruthy()
    expect(screen.queryByText(/1 Dec/)).toBeNull() // over
    type('Day off', '2026-12-13')
    await press('Add leave')
    expect(errors()).toEqual(['Choose today or a later date'])
    type('Day off', '2026-12-24')
    await press('Add leave')
    await press('Remove leave on Wed 16 Dec')
    type('Day off', '2026-12-31')
    await press('Save')
    expect(sent.mock.calls[0][0].leaves).toEqual([{ date: '2026-12-01' }, { date: '2026-12-24' }, { date: '2026-12-31' }])
  })

  it('all mistakes at once, the focus on the first', async () => {
    const { sent } = await editRavi()
    type('Name', ' ')
    type('Monday to', '11:00')
    type('Wednesday to', '12:00')
    type('Day off', '2026-12-01')
    await press('Save')
    expect(errors()).toEqual(['Enter a name', 'Must be later than the start', 'Must be later than the start', 'Choose today or a later date'])
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
    type('Name', 'Ravi')
    await press('Save')
    await pass(10)
    expect(document.activeElement).toBe(screen.getByLabelText('Monday to'))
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
  const TITLE = '2 bookings fall outside new hours: open them'
  async function warned(over, ...answers) {
    const sent = vi.fn((body) => (answers.length > 1 ? answers.shift() : answers[0] ?? outside())(body))
    const { fetch } = await editRavi({ [SAVE]: sent, ...over })
    type('Monday to', '18:00')
    await press('Save')
    return { fetch, sent }
  }

  it('a Banner with the focus and every booking, before anything is saved; then "Save anyway"', async () => {
    const { sent } = await warned({}, outside(), ok({ staff: RAVI }))
    expect(document.activeElement.textContent).toBe(TITLE)
    expect(document.body.textContent).toContain('Nothing is saved yet. They stay booked until you move or cancel them.')
    expect(screen.getByRole('button', { name: 'Meera K. · Wed 16 Dec, 6:15 pm' })).toBeTruthy()
    expect(sent.mock.calls[0][0].acceptOutside).toBeUndefined()
    await press('Save anyway')
    expect(sent.mock.calls[1][0].acceptOutside).toEqual(['priya', 'meera'])
    expect(toast()).toBe('Ravi saved · 2 bookings are still outside the hours')
  })

  it('other hours after the warning: nothing is accepted in advance', async () => {
    const { sent } = await warned()
    type('Monday to', '17:00')
    expect(screen.queryByText(TITLE)).toBeNull()
    await press('Save')
    expect(sent.mock.calls[1][0].acceptOutside).toBeUndefined()
  })

  it('open one, cancel it there: it leaves the list, the form is still as it was', async () => {
    const PRIYA = card('priya', 'Priya Shah', '18:00', '19:00')
    const gone = detail({ ...PRIYA, status: 'cancelled' }, { cancelledBy: 'salon', allowedActions: [], staffId: 'ravi' })
    await warned({ 'GET /owner/bookings/priya': [ok(detail(PRIYA, { staffId: 'ravi' })), ok(gone)], 'POST /owner/bookings/priya/cancel': ok(gone) })
    await press('Priya Shah · Mon 14 Dec, 6:00 pm')
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Cancel booking' }))
    await pass(600)
    await press('Yes, cancel booking')
    await act(async () => { drawer.close() })
    expect(await screen.findByText('1 booking falls outside new hours: open it')).toBeTruthy()
    expect(document.activeElement.textContent).toBe('1 booking falls outside new hours: open it')
    expect(times('Monday')).toEqual(['12:00', '18:00'])
  })

  it('only looked at: stays on the list, the focus is back on it', async () => {
    const { fetch } = await warned({ 'GET /owner/bookings/priya': ok(detail(card('priya', 'Priya Shah', '18:00', '19:00'))) })
    await press('Priya Shah · Mon 14 Dec, 6:00 pm')
    await act(async () => { screen.getByRole('dialog', { name: 'Priya Shah' }).close() })
    await pass(10)
    expect(document.activeElement.textContent).toBe('Priya Shah · Mon 14 Dec, 6:00 pm')
    expect(fetch.count('GET /owner/bookings/priya')).toBe(1)
  })

  it('no connection: a banner, the form stays', async () => {
    await editRavi({ [SAVE]: offline })
    await press('Save')
    expect(screen.getByRole('alert').textContent).toContain('Could not save Ravi')
  })
})
