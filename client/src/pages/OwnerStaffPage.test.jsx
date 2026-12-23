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
const OUT = [
  { ...card('priya', 'Priya Shah', '18:00', '19:00'), services: ['Haircut', 'Hair spa'], date: '2026-12-14', reason: 'hours' },
  { ...card('meera', 'Meera K.', '18:15', '19:00'), services: ['Haircut'], date: '2026-12-16', reason: 'hours' },
]
const outside = (bookings = OUT) => refuse(409, 'BOOKINGS_NEED_ATTENTION', 'attention', { bookings })

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** The sheet on top, or the page. jsdom does not make the rest inert, so the tests look only there. */
const top = () => within([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body)
const tap = (name) => act(async () => { fireEvent.click(top().getByRole('button', { name })) })
/** "Save changes" waits a moment after a sheet has closed, see the double taps. */
async function press(name) {
  if (name === 'Save changes') await pass(600)
  await tap(name)
}
const flip = (name) => act(async () => { fireEvent.click(top().getByRole('switch', { name })) })
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const times = () => ['Starts', 'Ends'].map((l) => screen.queryByLabelText(l)?.value)
const sheetName = () => document.getElementById([...document.querySelectorAll('dialog[open]')].at(-1)?.getAttribute('aria-labelledby'))?.textContent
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
    const [ravi, neha] = ['Ravi', 'Neha'].map((name) => screen.getByRole('heading', { name }).closest('li').textContent)
    expect(ravi).toBe('RaviEditHair & beardMon · 12 pm – 7 pm · Break 3–4 pmWed · 12 pm – 7 pmOn leave Wed 16')
    expect(neha).toBe('NehaEditHidden from customers · old bookings keep the name')
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Staff', 'Ravi', 'Not working here', 'Neha'])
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

  it('a day on or off with the switch; the day itself opens its hours', async () => {
    const { sent } = await editRavi()
    const week = within(screen.getByRole('region', { name: 'Weekly hours' })).getAllByRole('switch')
    expect(week.map((s) => s.closest('li').textContent)).toEqual(['Mon12:00 pm – 7:00 pm', 'TueDay off · Salon closed', 'Wed12:00 pm – 7:00 pm', 'ThuDay off', 'FriDay off', 'SatDay off', 'SunDay off'])
    await flip('Monday, working')
    expect(sheetName()).toBe('Edit Ravi') // the switch opens nothing
    await press(/^Thursday/)
    expect(sheetName()).toBe('Thursday hours')
    expect(top().getByText('Ravi · The salon is open 10:00 am – 8:00 pm on Thursdays.')).toBeTruthy()
    expect(times()).toEqual([undefined, undefined])
    await flip('Working on Thursday')
    expect(times()).toEqual(['10:00', '20:00'])
    expect(screen.getByLabelText('Starts').tagName).toBe('SELECT')
    type('Ends', '18:15')
    await press('Done')
    expect(sheetName()).toBe('Edit Ravi')
    await pass(10)
    expect(document.activeElement.getAttribute('aria-label')).toBe('Thursday, 10:00 am – 6:15 pm, change hours')
    expect(sent).not.toHaveBeenCalled() // only "Save changes" writes
    await press('Save changes')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: [{ day: 3, start: '12:00', end: '19:00' }, { day: 4, start: '10:00', end: '18:15' }], breaks: [{ day: 4, start: '15:00', end: '16:00' }] })
  })

  it.each(['Done', 'Cancel'])('a double tap on "%s" does not hit "Save changes" below it', async (button) => {
    const { sent } = await editRavi()
    await tap(/^Monday/)
    await tap(button)
    await tap('Save changes')
    expect(sent).not.toHaveBeenCalled()
    await press('Save changes')
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('day hours: Cancel changes nothing; the wrong way round is not done; a closed day says so', async () => {
    const { sent } = await editRavi()
    await press(/^Monday/)
    type('Ends', '11:00')
    await press('Done')
    expect(errors()).toEqual(['Must be later than the start'])
    expect(document.activeElement).toBe(screen.getByLabelText('Ends'))
    await press('Cancel')
    expect(top().getByRole('button', { name: /^Monday, 12:00 pm – 7:00 pm/ })).toBeTruthy()
    await press(/^Tuesday/)
    expect(top().getByText('Ravi · The salon is closed on Tuesdays.')).toBeTruthy()
    await press('Cancel')
    await press('Save changes')
    expect(sent.mock.calls[0][0].weeklyHours).toEqual(RAVI.weeklyHours)
  })

  it('copy the first working day to the others; days off stay off', async () => {
    const { sent } = await editRavi()
    await flip(/^Friday/)
    await press('Copy Monday to all working days')
    expect(screen.getByText('Copied to all working days').getAttribute('role')).toBe('status')
    await press('Save changes')
    expect(sent.mock.calls[0][0]).toMatchObject({ weeklyHours: days([1, 3, 5], '12:00', '19:00'), breaks: days([1, 3, 5], '15:00', '16:00') })
  })

  it('one break for all working days: change, remove, add', async () => {
    const { sent } = await editRavi()
    expect(document.body.textContent).toContain('Mon · 3–4 pmWed · no break')
    await press('Edit break')
    expect([sheetName(), ...times()]).toEqual(['Daily break', '15:00', '16:00'])
    type('Ends', '15:00')
    await press('Done')
    expect(document.activeElement).toBe(screen.getByLabelText('Ends'))
    type('Ends', '15:30')
    await press('Done')
    expect(top().getByText('3–3:30 pm on working days')).toBeTruthy()
    await press('Edit break')
    await press('Remove break')
    expect(top().getByText('No break')).toBeTruthy()
    await press('Add a break')
    expect(times()).toEqual(['13:00', '14:00'])
    expect(top().queryByRole('button', { name: 'Remove break' })).toBeNull()
    await press('Done')
    expect(sent).not.toHaveBeenCalled()
    await press('Save changes')
    expect(sent.mock.calls[0][0].breaks).toEqual(days([1, 3], '13:00', '14:00'))
  })

  it('two breaks from before: both stay, each can go', async () => {
    const two = { ...RAVI, breaks: [...days([1, 3], '13:00', '14:00'), ...days([1, 3], '16:00', '16:15')] }
    const sent = vi.fn(ok({ staff: two }))
    await openStaff({ [SAVE]: sent }, [two])
    await press('Edit Ravi')
    await press('Edit break')
    expect(screen.getAllByLabelText('Starts').map((f) => f.value)).toEqual(['13:00', '16:00'])
    await press('Remove break 1')
    expect(times()).toEqual(['16:00', '16:15'])
    await press('Done')
    await press('Save changes')
    expect(sent.mock.calls[0][0].breaks).toEqual(days([1, 3], '16:00', '16:15'))
  })

  it('leave: add, remove; the past is refused; one that was not added yet counts too', async () => {
    const { sent } = await editRavi()
    expect(screen.getByText('Wed 16 Dec · Wedding')).toBeTruthy()
    expect(screen.queryByText(/1 Dec/)).toBeNull() // over
    await press('Edit leave days')
    expect(sheetName()).toBe('Leave days')
    type('Add a day', '2026-12-13')
    await press('Add this day')
    expect(errors()).toEqual(['Choose today or a later date'])
    type('Add a day', '2026-12-24')
    await press('Add this day')
    expect(screen.getByLabelText('Add a day').value).toBe('')
    await press('Remove Wed 16 Dec')
    type('Add a day', '2026-12-31')
    await press('Done')
    expect([top().queryByText(/16 Dec/), Boolean(top().getByText('Thu 24 Dec')), Boolean(top().getByText('Thu 31 Dec'))]).toEqual([null, true, true])
    expect(sent).not.toHaveBeenCalled()
    await press('Save changes')
    expect(sent.mock.calls[0][0].leaves).toEqual([{ date: '2026-12-01' }, { date: '2026-12-24' }, { date: '2026-12-31' }])
  })

  it('no name: the focus is there, nothing is sent', async () => {
    const { sent } = await editRavi()
    type('Name', ' ')
    await press('Save changes')
    expect(errors()).toEqual(['Enter a name'])
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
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

describe('Bookings to check', () => {
  const TITLE = '2 bookings need attention'
  const PRIYA_CARD = /^Priya Shah, Mon 14 Dec, 6:00 – 7:00 pm/
  const focused = () => document.activeElement.textContent
  async function warned(over, ...answers) {
    const sent = vi.fn((body) => (answers.length > 1 ? answers.shift() : answers[0] ?? outside())(body))
    const { fetch } = await editRavi({ [SAVE]: sent, ...over })
    await press(/^Monday/)
    type('Ends', '18:00')
    await press('Done')
    await press('Save changes')
    await pass(600) // not the second half of a double tap
    return { fetch, sent }
  }

  it('one list of cards, each with its reason; "Save anyway" sends exactly these', async () => {
    const why = [
      { ...OUT[0], reason: 'hours' }, { ...OUT[1], reason: 'skill', cannotDo: ['Beard trim', 'Keratin'] }, { ...OUT[1], id: 'c', reason: 'leave' },
      { ...OUT[1], id: 'd', reason: 'left' }, { ...OUT[1], id: 'e', reason: 'break' }, { ...OUT[0], id: 'f', reason: 'day_off' },
    ]
    const { sent } = await warned({}, outside(why), ok({ staff: RAVI }))
    expect(focused()).toBe('6 bookings need attention')
    expect(top().getByText("Ravi can't do these after your change. They stay booked until you move or cancel them.")).toBeTruthy()
    const items = top().getAllByRole('listitem').map((li) => li.textContent)
    expect(items[0]).toBe('Mon 14 Dec, 6:00 – 7:00 pmStatus: BookedPriya ShahHaircut + Hair spa₹200 paid · ₹1,419 to collectOutside the new Monday hours')
    expect(top().getAllByRole('listitem').map((li) => li.lastChild.textContent)).toEqual([
      'Outside the new Monday hours', 'Ravi will no longer do Beard trim and Keratin', 'Ravi is on leave that day', 'Ravi will not work here any more', 'In the new break', 'Ravi will not work on Mondays any more',
    ])
    expect(sent.mock.calls[0][0].acceptBookings).toBeUndefined()
    await press('Save anyway')
    expect(sent.mock.calls[1][0].acceptBookings).toEqual(['priya', 'meera', 'c', 'd', 'e', 'f'])
    expect(toast()).toBe('Ravi saved · 6 bookings are still to move or cancel')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('"Save anyway" does nothing for the first half second', async () => {
    const sent = vi.fn(outside())
    await editRavi({ [SAVE]: sent })
    await press('Save changes')
    await press('Save anyway')
    expect(sent).toHaveBeenCalledTimes(1)
    await pass(600)
    await press('Save anyway')
    expect(sent).toHaveBeenCalledTimes(2)
  })

  it('"Back to editing": a Banner says what is left and opens the list again; "Save changes" accepts nothing', async () => {
    const { sent } = await warned()
    await press('Back to editing')
    await pass(10)
    expect(sheetName()).toBe('Edit Ravi')
    expect(focused()).toBe('2 bookings fall outside the new hours')
    await press('Open 2 bookings')
    expect(focused()).toBe(TITLE)
    await press('Back to editing')
    await press('Save changes')
    expect(sent.mock.calls[1][0].acceptBookings).toBeUndefined()
    expect(sheetName()).toBe(TITLE)
  })

  it('another one came in meanwhile: the list again, with the focus on its title', async () => {
    const { sent } = await warned({}, outside(OUT.slice(0, 1)), outside(), ok({ staff: RAVI }))
    expect(focused()).toBe('1 booking needs attention')
    await press('Save anyway')
    expect(focused()).toBe(TITLE)
    await press('Save anyway') // too fast for the new list
    expect(sent).toHaveBeenCalledTimes(2)
  })

  it('"Save anyway" without a connection: back in the form, with the reason', async () => {
    await warned({}, outside(), offline)
    await press('Save anyway')
    await pass(10)
    expect(sheetName()).toBe('Edit Ravi')
    expect(focused()).toBe('Could not save Ravi')
  })

  it('other hours after the warning: the Banner goes', async () => {
    await warned()
    await press('Back to editing')
    await press(/^Monday/)
    type('Ends', '17:00')
    await press('Done')
    expect(screen.queryByText(/fall outside/)).toBeNull()
  })

  it('open one, cancel it there: it leaves the list; with the last one gone, back to the form', async () => {
    const gone = (c) => detail({ ...c, status: 'cancelled' }, { cancelledBy: 'salon', allowedActions: [], staffId: 'ravi' })
    const [P, M] = [card('priya', 'Priya Shah', '18:00', '19:00'), card('meera', 'Meera K.', '18:15', '19:00')]
    await warned({
      'GET /owner/bookings/priya': [ok(detail(P, { staffId: 'ravi' })), ok(gone(P))], 'POST /owner/bookings/priya/cancel': ok(gone(P)),
      'GET /owner/bookings/meera': [ok(detail(M, { staffId: 'ravi' })), ok(gone(M))], 'POST /owner/bookings/meera/cancel': ok(gone(M)),
    })
    async function cancel(name) {
      const drawer = await screen.findByRole('dialog', { name })
      fireEvent.click(await within(drawer).findByRole('button', { name: 'Cancel booking' }))
      await pass(600)
      await press('Yes, cancel booking')
      await act(async () => { drawer.close() })
      await pass(10)
    }
    await press(PRIYA_CARD)
    await cancel('Priya Shah')
    expect(focused()).toBe('1 booking needs attention')
    await press(/^Meera K\./)
    await cancel('Meera K.')
    expect(sheetName()).toBe('Edit Ravi')
    expect(focused()).toBe('No booking needs your attention now')
  })

  it('only looked at: stays on the list, the focus is back on the card', async () => {
    const { fetch } = await warned({ 'GET /owner/bookings/priya': ok(detail(card('priya', 'Priya Shah', '18:00', '19:00'))) })
    await press(PRIYA_CARD)
    await act(async () => { screen.getByRole('dialog', { name: 'Priya Shah' }).close() })
    await pass(10)
    expect(document.activeElement.id).toBe('booking-priya')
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
  const warnings = (reason) => OUT.map((b) => ({ ...b, reason, cannotDo: ['Haircut'] }))
  const title = () => document.activeElement.textContent

  it('whoever has left is at the end of the list, and can be switched on again', async () => {
    const sent = vi.fn(ok({ staff: { ...NEHA, isActive: true } }))
    await openStaff({ 'PATCH /owner/staff/neha': sent }, [NEHA, RAVI])
    const names = () => screen.getAllByRole('button', { name: /^Edit / }).map((h) => h.getAttribute('aria-label').slice(5))
    expect(names()).toEqual(['Ravi', 'Neha'])
    await press('Edit Neha')
    expect(worksHere().getAttribute('aria-checked')).toBe('false')
    await act(async () => { fireEvent.click(worksHere()) })
    await press('Save changes')
    expect(sent.mock.calls[0][0].isActive).toBe(true)
    expect(names()).toEqual(['Neha', 'Ravi'])
    expect(screen.queryByRole('heading', { name: 'Not working here' })).toBeNull()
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
    await pass(600)
    await press('Save anyway')
    expect(sent.mock.calls[0][0]).toMatchObject({ isActive: false, acceptBookings: ['priya', 'meera'] })
    expect(toast()).toContain('Ravi saved · 2 bookings are still to move or cancel')
    await pass(10)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit Ravi' }))
    expect(screen.getByRole('heading', { name: 'Ravi' }).compareDocumentPosition(screen.getByRole('heading', { name: 'Not working here' }))).toBe(Node.DOCUMENT_POSITION_PRECEDING)
  })

  it.each([
    ['skill', '2 bookings need a service Ravi no longer does'],
    ['hours', '2 bookings fall outside the new hours'],
    ['leave', '2 bookings fall outside the new hours'],
    ['left', '2 bookings are still with Ravi'],
  ])('the title says why: %s', async (reason, text) => {
    await editRavi({ [SAVE]: outside(warnings(reason)) })
    await press('Save changes')
    await press('Back to editing')
    await pass(10)
    expect(title()).toBe(text)
  })
  it('more than one reason; only one booking', async () => {
    await editRavi({ [SAVE]: [outside([{ ...OUT[0], reason: 'skill', cannotDo: ['Haircut'] }, OUT[1]]), outside(warnings('skill').slice(1))] })
    await press('Save changes')
    await press('Back to editing')
    await pass(10)
    expect(title()).toBe('2 bookings do not fit Ravi any more')
    await press('Save changes')
    await press('Back to editing')
    await pass(10)
    expect(title()).toBe('1 booking needs a service Ravi no longer does')
  })

  it.each([
    ['a skill', () => fireEvent.click(screen.getByRole('checkbox', { name: 'Haircut' }))],
    ['the switch', () => fireEvent.click(screen.getByRole('switch', { name: /^Works here/ }))],
  ])('changing %s after the warning: the next save asks again', async (_, act1) => {
    const sent = vi.fn(outside())
    await editRavi({ [SAVE]: sent })
    await press('Save changes')
    await press('Back to editing')
    await act(async () => { act1() })
    expect(screen.queryByText(/fall outside/)).toBeNull()
    await press('Save changes')
    expect(sent.mock.calls[1][0].acceptBookings).toBeUndefined()
  })

  it.each(['hours', 'leave', 'break', 'day_off'])('%s: a visit moved to another time is no problem any more', async (reason) => {
    const b = card('priya', 'Priya Shah', '18:00', '19:00')
    const moved = detail({ ...b, time: '17:00' }, { staffId: 'ravi', staffName: 'Ravi' })
    await editRavi({ [SAVE]: outside(warnings(reason)), 'GET /owner/bookings/priya': [ok(detail(b, { staffId: 'ravi' })), ok(moved)], 'PATCH /owner/bookings/priya/status': ok(moved) })
    await press('Save changes')
    await press(/^Priya Shah, Mon 14 Dec, 6:00/)
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    await act(async () => { fireEvent.click(await within(drawer).findByRole('button', { name: 'Check in' })) })
    await act(async () => { drawer.close() })
    expect(await screen.findByText('1 booking needs attention')).toBeTruthy()
  })

  it('someone who leaves: a visit moved to another time of theirs still needs someone else', async () => {
    const b = card('priya', 'Priya Shah', '18:00', '19:00')
    const moved = detail({ ...b, time: '17:00' }, { staffId: 'ravi', staffName: 'Ravi' })
    await editRavi({
      [SAVE]: outside(warnings('left')), 'GET /owner/bookings/priya': [ok(detail(b, { staffId: 'ravi' })), ok(moved)],
      'PATCH /owner/bookings/priya/status': ok(moved),
    })
    await press('Save changes')
    await press(/^Priya Shah, Mon 14 Dec, 6:00/)
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    await act(async () => { fireEvent.click(await within(drawer).findByRole('button', { name: 'Check in' })) })
    await act(async () => { drawer.close() })
    expect(await screen.findByRole('button', { name: /^Priya Shah, Mon 14 Dec, 5:00/ })).toBeTruthy()
  })
})
