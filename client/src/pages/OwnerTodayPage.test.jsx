import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changesSince, paymentLine } from '../lib/today.js'
import { ANJALI, answerOwner, card, detail, done, loggedOut, meData, MEERA, NOW, openOwner, PRIYA, RAHUL, salonData, setWide, socket, todayData } from '../test/owner.jsx'
import { offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => {
  setWide(false)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(NOW), shouldAdvanceTime: true })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); socket.connect.mockClear(); socket.disconnect.mockClear() })

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
async function openToday(over) {
  const fetch = answerOwner(over)
  const router = await openOwner()
  await screen.findByText('Booked', { selector: 'dt' })
  return { fetch, router }
}
const TODAY = 'GET /owner/today'
const NEEL = card('neel', 'Neel K.', '16:00', '16:40')
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()
const announced = () => document.querySelector('main > [role=status]').textContent

describe('O3 on a phone', () => {
  it('title, stats, then Now (waiting, in chair), Later today and Done', async () => {
    await openToday()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Today · Mon 14 Dec')
    expect(screen.getByText('Glow Studio · 10:40 am')).toBeTruthy()
    const stats = Object.fromEntries([...document.querySelectorAll('dl > div')].map((d) => [d.children[0].textContent, [d.children[1].textContent, d.children[2].textContent]]))
    expect(stats).toEqual({
      Booked: ['4', '1 still to come'], 'In chair': ['1', 'Ravi'], Waiting: ['1', 'Priya · since 10:28'], 'Taken today': ['₹6,480', '₹2,319 to collect'],
    })
    const names = (title) => within(screen.getByRole('heading', { name: title }).parentElement).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names('Now')).toEqual(['Priya Shah, 10:30 am to 12:15 pm with Shreya, Waiting', 'Anjali M., 10:00 am to 10:45 am with Ravi, In chair'])
    expect(names('Later today')).toEqual(['Meera K., 1:00 pm to 1:45 pm with Shreya, Booked'])
    expect(names('Done')).toEqual(['Rahul D., 9:30 am to 10:00 am with Ravi, Completed'])
  })

  it('a booking whose time has come moves to Now by itself', async () => {
    await openToday({ [TODAY]: ok(todayData({ shreya: [card('x', 'Late Lata', '10:41', '11:00')], ravi: [] })) })
    const group = () => screen.getByRole('button', { name: /Late Lata/ }).closest('section').querySelector('h2').textContent
    expect(group()).toBe('Later today')
    await socket.emit('connect')
    await pass(75_000)
    expect(group()).toBe('Now')
  })

  it('money in words the owner can act on', () => {
    const line = (status, paidPaise, dueAtSalonPaise) => paymentLine({ status, paidPaise, dueAtSalonPaise })
    expect(line('booked', 20000, 141900)).toBe('₹200 paid · ₹1,419 to collect')
    expect(line('booked', 0, 90000)).toBe('Pay at salon · ₹900')
    expect(line('in_chair', 50000, 0)).toBe('Paid in full')
    expect(line('completed', 20000, 30000)).toBe('₹500 collected')
    expect(line('no_show', 20000, 30000)).toBe('₹200 advance kept')
    expect(line('no_show', 0, 30000)).toBe('Nothing paid')
  })
})

describe('account menu on a phone', () => {
  const names = (role) => within(screen.getByRole('dialog', { name: 'Glow Studio' })).getAllByRole(role).map((x) => x.textContent || x.getAttribute('aria-label'))

  it('opens a sheet with settings, link and both ways to log out; closing gives the focus back', async () => {
    await openToday()
    expect(screen.queryByRole('button', { name: /^Log out/ })).toBeNull() // not under the list any more
    await press('Account menu')
    expect(names('link')).toEqual(['Today', 'Bookings', 'Services', 'Staff', 'Share link', 'Settings'])
    expect(within(screen.getByRole('dialog')).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/owner', '/owner/bookings', '/owner/services', '/owner/staff', '/owner/share', '/owner/settings'])
    expect(names('button')).toEqual(['Log out', 'Log out everywhere', 'Close'])
    expect(screen.getByRole('dialog').textContent).toContain('“Log out everywhere” signs out every phone and laptop right away.')
    await press('Close')
    await pass(10)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement.getAttribute('aria-label')).toBe('Account menu')
  })

  it.each([
    ['/owner/bookings', 'Bookings'], ['/owner/services', 'Services'], ['/owner/staff', 'Staff'], ['/owner/share', 'Share your link'], ['/owner/settings', 'Settings'],
  ])('%s has the same menu, marks the page that is open, and the focus goes along', async (path, title) => {
    answerOwner({ 'GET /owner/salon': ok(salonData()), 'GET /owner/services': ok({ services: [] }), 'GET /owner/staff': ok({ staff: [] }), 'GET /owner/bookings?from=2026-12-14&to=2026-12-14&page=1': ok({ bookings: [], total: 0, pages: 0 }) })
    const router = await openOwner(path)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(title)
    expect(screen.queryByRole('navigation', { name: 'Salon' })).toBeNull() // not below the page any more
    await press('Account menu')
    const all = ['/owner', '/owner/bookings', '/owner/services', '/owner/staff', '/owner/share', '/owner/settings']
    const links = within(screen.getByRole('dialog')).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('href'))).toEqual(all)
    expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.getAttribute('href'))).toEqual([path])
    // Highlighted like in the sidebar
    expect(links.filter((l) => l.classList.contains('bg-brand-primary-muted')).map((l) => l.getAttribute('href'))).toEqual([path])
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Today' })) })
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement.textContent).toBe('Today · Mon 14 Dec'))
  })

  it('a tap on the page that is open closes the menu and stays', async () => {
    const { router } = await openToday()
    const { key } = router.state.location
    await press('Account menu')
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Today' })) })
    await pass(10)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(router.state.location.key).toBe(key)
    expect(document.activeElement.getAttribute('aria-label')).toBe('Account menu')
  })

  it.each([['Log out', 'POST /auth/logout'], ['Log out everywhere', 'POST /auth/logout?all=true']])('%s', async (name, request) => {
    const { fetch, router } = await openToday({ [request]: done, 'GET /auth/me': [ok(meData()), loggedOut] })
    await press('Account menu')
    await press(name)
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner/login'))
    expect(fetch.count(request)).toBe(1)
  })

  it('a toast waits while it is open', async () => {
    await openToday({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [PRIYA, MEERA, NEEL] }))] })
    await press('Account menu')
    await socket.emit('booking.created', { ...NEEL, date: '2026-12-14' })
    await screen.findByText('Neel K.')
    expect(toast()).toBe('')
    await press('Close')
    expect(toast()).toContain('Neel K.')
  })
})

describe('O3 on a desktop', () => {
  it('no account menu button: log out is in the sidebar', async () => {
    setWide(true)
    await openToday()
    expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Log out everywhere' })).toBeTruthy()
  })

  it('menu with the current page, and one headed column per stylist with the break in its place', async () => {
    setWide(true)
    await openToday()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Today · Monday, 14 Dec')
    expect(screen.getByText('10:40 am · 4 bookings · 2 stylists')).toBeTruthy()
    const menu = within(screen.getByRole('navigation', { name: 'Salon' }))
    expect(menu.getAllByRole('link').filter((l) => l.getAttribute('aria-current')).map((l) => l.textContent)).toEqual(['Today'])
    expect(screen.getByText('Satellite, Ahmedabad')).toBeTruthy()
    const ravi = within(screen.getByRole('region', { name: 'Ravi' }))
    expect(ravi.getByRole('heading', { level: 2 }).textContent).toBe('Ravi')
    expect(ravi.getByText('Hair & beard · busy till 10:45 am')).toBeTruthy()
    expect(ravi.getAllByRole('listitem').map((l) => l.textContent.slice(0, 5))).toEqual(['9:30 ', '10:00', 'Break'])
    expect(screen.getByText('To check out')).toBeTruthy()
  })

  it('to check out: in the chair past the end, also when time passes without an answer', async () => {
    setWide(true)
    await openToday()
    await socket.emit('connect')
    const out = () => screen.getByText('To check out').parentElement.textContent
    expect(out()).toBe('To check out0Nobody right now')
    await pass(6 * 60_000)
    expect(out()).toBe('To check out1Anjali · ₹0')
  })
})

describe('live', () => {
  it('connected: "Connected", events read the day again, and there is no polling', async () => {
    const { fetch } = await openToday()
    expect(screen.queryByText('Connected')).toBeNull()
    await socket.emit('connect')
    expect(screen.getByText('Connected')).toBeTruthy()
    const before = fetch.count(TODAY)
    await pass(120_000)
    expect(fetch.count(TODAY)).toBe(before)
    await socket.emit('booking.updated', {})
    await waitFor(() => expect(fetch.count(TODAY)).toBe(before + 1))
  })

  it('socket down: "Reconnecting…" and a look every 30 s, until it is back', async () => {
    const { fetch } = await openToday()
    await socket.emit('connect')
    expect(screen.getByText('Connected').className).toContain('text-status-success')
    await socket.emit('disconnect')
    expect(screen.getByText('Reconnecting…').className).toContain('text-status-warning')
    const before = fetch.count(TODAY)
    await pass(61_000)
    expect(fetch.count(TODAY)).toBeGreaterThanOrEqual(before + 2)
    const down = fetch.count(TODAY)
    await socket.emit('connect')
    expect(screen.getByText('Connected')).toBeTruthy()
    expect(fetch.count(TODAY)).toBe(down + 1) // what we missed
  })

  it('the server says no: a new try after 30 s with a new token', async () => {
    const { fetch } = await openToday()
    socket.active = false
    await socket.emit('connect_error')
    expect(socket.connect).not.toHaveBeenCalled()
    await pass(31_000)
    expect(socket.connect).toHaveBeenCalledTimes(1)
    const cb = vi.fn()
    await act(async () => { socket.options.auth(cb); socket.options.auth(cb) })
    await waitFor(() => expect(cb.mock.calls).toEqual([[{ token: 't1' }], [{ token: 't1' }]]))
    expect(fetch.count('GET /auth/socket-token')).toBe(2)
  })

  it('a burst of events never runs two requests at once, and ends with a fresh one', async () => {
    let answers = []
    const { fetch } = await openToday({ [TODAY]: [ok(todayData()), () => new Promise((r) => answers.push(r))] })
    await socket.emit('booking.created', { ...MEERA, date: '2026-12-14' })
    await socket.emit('booking.updated', {})
    await socket.emit('booking.updated', {})
    expect(fetch.count(TODAY)).toBe(2)
    await act(async () => answers[0](await ok(todayData())()))
    await waitFor(() => expect(fetch.count(TODAY)).toBe(3))
  })

  it('a failed look keeps the last day on the screen and tries again, also while "live"', async () => {
    const { fetch } = await openToday({ [TODAY]: [ok(todayData()), ok(todayData()), offline, ok(todayData())] })
    await socket.emit('connect')
    await socket.emit('booking.updated', {})
    await screen.findByText('Reconnecting…')
    expect(screen.getByRole('button', { name: /Priya Shah/ })).toBeTruthy()
    const before = fetch.count(TODAY)
    await pass(31_000)
    expect(fetch.count(TODAY)).toBeGreaterThan(before)
    expect(screen.getByText('Connected')).toBeTruthy()
  })

  it('new booking → Toast, "View" opens it; the same day again → silence', async () => {
    await openToday({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [PRIYA, MEERA, NEEL] }))], 'GET /owner/bookings/neel': ok(detail(NEEL)) })
    expect(toast()).toBe('')
    await socket.emit('booking.created', { ...NEEL, date: '2026-12-14' })
    await waitFor(() => expect(toast()).toContain('New booking · Neel K. · 4:00 pm with Shreya'))
    await press('View')
    expect(await screen.findByRole('dialog', { name: 'Neel K.' })).toBeTruthy()
    await socket.emit('booking.updated', {})
    expect(toast()).toBe('')
  })

  it('new booking for another day: also a Toast, with the day', async () => {
    await openToday()
    await socket.emit('booking.created', { ...NEEL, date: '2026-12-16' })
    expect(toast()).toContain('New booking · Neel K. · Wed 16 Dec, 4:00 pm')
  })

  it('a Toast waits while the drawer is open', async () => {
    await openToday({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [PRIYA, MEERA, NEEL] }))], 'GET /owner/bookings/priya': ok(detail(PRIYA)) })
    await press(/Priya Shah/)
    await socket.emit('booking.created', { ...NEEL, date: '2026-12-14' })
    await screen.findByText('Neel K.')
    expect(toast()).toBe('')
    await press('Close')
    expect(toast()).toContain('Neel K.')
  })

  it('status changes are said to screen readers, politely', async () => {
    await openToday({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [{ ...PRIYA, status: 'in_chair' }] }))] })
    await socket.emit('booking.updated', {})
    await waitFor(() => expect(announced()).toBe('Priya Shah: In chair. Meera K., 1:00 pm: cancelled or moved to another day'))
    expect(document.querySelector('main > [role=status]').getAttribute('aria-live')).toBe('polite')
  })

  it('a new day has no "new" bookings', () => {
    expect(changesSince(todayData(), todayData({ date: '2026-12-15', shreya: [NEEL], ravi: [] }))).toEqual({ created: [], changed: [] })
  })

  it('the server closes the connection ("log out everywhere") → looked at at once, so the login opens', async () => {
    const { router } = await openToday({ [TODAY]: [ok(todayData()), ok(todayData()), loggedOut], 'GET /auth/me': [ok(meData()), loggedOut] })
    await socket.emit('connect')
    socket.active = false // Socket.io: closed by the server, no reconnect by itself
    await socket.emit('disconnect')
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner/login'))
  })

  it('logged out meanwhile → login; leaving the page closes the socket', async () => {
    const { router } = await openToday({ [TODAY]: [ok(todayData()), loggedOut], 'GET /auth/me': [ok({ owner: { email: 'a' }, salon: { name: 'G', timezone: 'Asia/Kolkata' } }), loggedOut] })
    await socket.emit('booking.updated', {})
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner/login'))
    await waitFor(() => expect(socket.disconnect).toHaveBeenCalled())
  })
})

describe('warnings', () => {
  const setup = (gaps, staff = []) => ({ 'GET /owner/salon': ok({ setupGaps: gaps }), 'GET /owner/staff': ok({ staff }) })
  const person = (name, weeklyHours = [], isActive = true) => ({ name, weeklyHours, isActive })
  const warning = async () => (await screen.findByText("Customers can't book right now")).parentElement.textContent
  const link = (name) => screen.getByRole('link', { name }).getAttribute('href')

  it('every gap has its reason and its page, in the order of the setup', async () => {
    await openToday(setup(['openingHours', 'services', 'staff']))
    expect(await warning()).toContain('Your salon has no opening hours, no service is shown online and you have no stylist yet, so your booking link shows no times.')
    expect([link('Set opening hours'), link('Show a service online'), link('Add a stylist')]).toEqual(['/owner/settings', '/owner/services', '/owner/staff'])
  })

  it('names the stylist without hours', async () => {
    await openToday(setup(['staff'], [person('Old', [], false), person('Ravi', [{}]), person('Shreya')]))
    expect(await warning()).toContain('Shreya has no working hours')
    expect(link('Add hours for Shreya')).toBe('/owner/staff')
  })

  it('stylists with hours that still do not fit', async () => {
    await openToday(setup(['staff'], [person('Ravi', [{}])]))
    expect(await warning()).toContain("No stylist's hours and services fit your opening hours")
  })

  it('every service hidden: the stylists are not to blame', async () => {
    await openToday(setup(['services', 'staff'], [person('Ravi', [{}])]))
    expect(await warning()).toContain('No service is shown online, so your booking link')
    expect(screen.queryByRole('link', { name: 'Check your stylists' })).toBeNull()
  })

  it('no gap, no warning', async () => {
    await openToday()
    expect(screen.queryByText("Customers can't book right now")).toBeNull()
  })

  const refund = { bookingId: 'r1', customer: 'Priya Shah', amountPaise: 20000, tries: 5 }
  const broken = (over) => ok(detail(card('r1', 'Priya Shah', '16:00', '17:00', 'cancelled'), { refund: { status: 'needs_attention', amountPaise: 20000, tries: 5 }, ...over }))

  it('refund banner → booking → try again → the banner is gone', async () => {
    const { fetch } = await openToday({
      [TODAY]: [ok(todayData({ refunds: [refund] })), ok(todayData())],
      'GET /owner/bookings/r1': broken(), 'POST /owner/bookings/r1/retry-refund': ok({ refund: { status: 'pending', amountPaise: 20000 } }),
    })
    expect(screen.getByText('Automatic refund of ₹200 to Priya Shah failed 5 times.')).toBeTruthy()
    await press('Open booking')
    await screen.findByText('Refund of ₹200 did not go through')
    await press('Try refund again')
    expect(fetch.count('POST /owner/bookings/r1/retry-refund')).toBe(1)
    expect(document.activeElement.textContent).toBe('Refund of ₹200 is on its way')
    expect(screen.queryByRole('button', { name: 'Try refund again' })).toBeNull()
    await waitFor(() => expect(screen.queryByText('1 refund needs attention')).toBeNull())
  })

  it('refused again: said, and the button stays. A late payment has no visit', async () => {
    await openToday({ [TODAY]: ok(todayData({ refunds: [refund] })), 'GET /owner/bookings/r1': broken({ status: 'expired' }), 'POST /owner/bookings/r1/retry-refund': ok({ refund: { status: 'needs_attention', amountPaise: 20000 } }) })
    await press('Open booking')
    await screen.findByText(/Paid after the hold ended/)
    await press('Try refund again')
    expect(screen.getByRole('alert').textContent).toContain('refused again')
    expect(screen.getByRole('button', { name: 'Try refund again' })).toBeTruthy()
  })

  it('several refunds: one button each', async () => {
    await openToday({ [TODAY]: ok(todayData({ refunds: [refund, { ...refund, bookingId: 'r2', customer: 'Aman' }] })) })
    expect(screen.getByText('2 refunds need attention')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open booking · Aman' })).toBeTruthy()
  })
})

describe('O4 drawer', () => {
  const PATCH = 'PATCH /owner/bookings/priya/status'
  const inChair = detail({ ...PRIYA, status: 'in_chair' })
  const buttons = () => within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent || b.getAttribute('aria-label'))

  it('shows the booking, and opens as a modal: the browser then traps the focus', async () => {
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    await openToday({ 'GET /owner/bookings/priya': ok(detail(PRIYA)) })
    await press(/Priya Shah/)
    const text = (await screen.findByRole('dialog', { name: 'Priya Shah' })).textContent
    expect(modal).toHaveBeenCalled()
    for (const part of ['98250 12345 · 3rd visit', 'Today · 10:30 am – 12:15 pm · Shreya', 'Hair spa₹900', '₹200 paid · ₹1,419 to collect']) expect(text).toContain(part)
    expect(screen.getByRole('link', { name: 'Call Priya Shah' }).getAttribute('href')).toBe('tel:+919825012345')
    modal.mockRestore()
  })

  it.each([
    [['waiting', 'in_chair', 'no_show', 'move', 'cancel'], ['Close', 'Check in', 'Start', 'Move to…', 'No-show', 'Cancel booking']],
    [['in_chair', 'move', 'cancel'], ['Close', 'Start', 'Move to…', 'Cancel booking']],
    [['completed'], ['Close', 'Complete']],
    [[], ['Close']],
  ])('allowedActions %j → %j', async (allowedActions, expected) => {
    await openToday({ 'GET /owner/bookings/priya': ok(detail(PRIYA, { allowedActions })) })
    await press(/Priya Shah/)
    await screen.findByRole('dialog', { name: 'Priya Shah' })
    expect(buttons()).toEqual(expected)
  })

  it.each([[0, 'booked', 'First visit'], [1, 'booked', '2nd visit'], [3, 'completed', '3rd visit']])('%i finished visits, now %s → %s', async (visitCount, status, words) => {
    await openToday({ 'GET /owner/bookings/priya': ok(detail(PRIYA, { visitCount, status, allowedActions: [] })) })
    await press(/Priya Shah/)
    expect((await screen.findByRole('dialog', { name: 'Priya Shah' })).textContent).toContain(`98250 12345 · ${words}`)
  })

  it('walk-in without a phone: no line about visits', async () => {
    await openToday({ 'GET /owner/bookings/priya': ok(detail(PRIYA, { visitCount: null, customer: { name: 'Walk-in' } })) })
    await press(/Priya Shah/)
    expect((await screen.findByRole('dialog', { name: 'Walk-in' })).textContent).not.toMatch(/visit/i)
    expect(screen.queryByRole('link', { name: /Call/ })).toBeNull()
  })

  it('Start: sent once also for a double tap, said aloud, next action offered, Today read again', async () => {
    const sent = vi.fn(ok(inChair))
    const { fetch } = await openToday({ 'GET /owner/bookings/priya': [ok(detail(PRIYA)), ok(inChair)], [PATCH]: sent })
    await press(/Priya Shah/)
    await screen.findByRole('button', { name: 'Start' })
    const before = fetch.count(TODAY)
    await press('Start')
    await press('Complete') // the second tap of a double tap lands on the next button
    expect(sent.mock.calls).toEqual([[{ status: 'in_chair' }]])
    expect(within(screen.getByRole('dialog')).getAllByRole('status')[0].textContent).toBe('Priya Shah: In chair')
    expect(document.activeElement.textContent).toContain('In chair')
    expect(fetch.count(TODAY)).toBe(before + 1)
    await pass(600)
    await press('Complete')
    expect(sent).toHaveBeenCalledTimes(2)
  })

  it('changed on another phone: says so and shows how it is now', async () => {
    await openToday({ 'GET /owner/bookings/priya': [ok(detail(PRIYA)), ok(inChair)], [PATCH]: refuse(409, 'INVALID_STATUS', 'A completed booking cannot become in chair') })
    await press(/Priya Shah/)
    await screen.findByRole('button', { name: 'Start' })
    await press('Start')
    expect(await screen.findByRole('button', { name: 'Complete' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('cannot become')
  })

  it('a live change while it is open is read again', async () => {
    await openToday({ [TODAY]: [ok(todayData()), ok(todayData({ shreya: [{ ...PRIYA, status: 'in_chair' }, MEERA], ravi: [RAHUL, ANJALI] }))], 'GET /owner/bookings/priya': [ok(detail(PRIYA)), ok(inChair)] })
    await press(/Priya Shah/)
    await screen.findByRole('button', { name: 'Start' })
    await socket.emit('booking.updated', {})
    expect(await screen.findByRole('button', { name: 'Complete' })).toBeTruthy()
  })

  it('closing gives the focus back to the card; loading errors can be retried', async () => {
    await openToday({ 'GET /owner/bookings/priya': [offline, ok(detail(PRIYA))] })
    await press(/Priya Shah/)
    await press('Retry')
    await screen.findByRole('dialog', { name: 'Priya Shah' })
    await press('Close')
    await pass(10)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement.id).toBe('booking-priya')
  })
})
