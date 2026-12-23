// O6 · Bookings
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, card, detail, NOW, openOwner, setWide } from '../test/owner.jsx'
import { offline, ok } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => {
  setWide(false)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(NOW), shouldAdvanceTime: true })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const LIST = 'GET /owner/bookings?'
const row = (id, name, time, over = {}) => {
  const { customer, ...b } = card(id, name, time, '23:00', over.status)
  return { ...b, customer: { name: customer, phone: '+919825012345' }, date: '2026-12-14', staffId: 'ravi', staffName: 'Ravi', services: ['Haircut'], ...over }
}
const PRIYA = row('priya', 'Priya Shah', '10:30', { end: '12:15', services: ['Haircut', 'Hair spa'] })
const MEERA = row('meera', 'Meera K.', '13:00', { date: '2026-12-16', end: '13:45', paidPaise: 0, dueAtSalonPaise: 90000 })
const list = (bookings, over = {}) => ok({ bookings, total: bookings.length, page: 1, hasAny: true, ...over })
const many = (from, n) => Array.from({ length: n }, (_, i) => row(`b${from + i}`, `Guest ${from + i}`, '11:00'))

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const chip = (name) => act(async () => { fireEvent.click(screen.getByRole('radio', { name })) })
const type = (label, value) => act(async () => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) })
const status = () => document.querySelector('main [role=status]').textContent
const names = () => [...document.querySelectorAll('[id^=booking-]')].map((b) => b.id.slice(8))
const url = (router) => router.state.location.search
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()
/** Every query the list was asked with, without the page number of a first page. */
const asked = (f) => f.mock.calls.map(([u]) => decodeURIComponent(u)).filter((u) => u.startsWith('/api/owner/bookings?')).map((u) => u.slice(20).replace(/&?page=1$/, ''))

/** `answers`: by the query, e.g. { 'q=pri&page=1': … }; anything else gets `rest`. */
async function openBookings(search = '', answers = {}, rest = list([PRIYA, MEERA]), over = {}) {
  const f = answerOwner({ 'GET /owner/staff': ok({ staff: [{ id: 'ravi', name: 'Ravi', isActive: true }, { id: 'neha', name: 'Neha', isActive: false }] }), ...over })
  const others = f.getMockImplementation()
  f.mockImplementation((u, options) => {
    if (!u.startsWith('/api/owner/bookings?')) return others(u, options)
    const a = answers[decodeURIComponent(u.slice(20))] ?? rest
    return (Array.isArray(a) ? (a.length > 1 ? a.shift() : a[0]) : a)()
  })
  const router = await openOwner(`/owner/bookings${search}`)
  await screen.findByRole('heading', { level: 1, name: 'Bookings' })
  await waitFor(() => expect(screen.queryByText('Loading bookings…')).toBeNull())
  return { f, router }
}

describe('O6 list', () => {
  it('from today on, by day; time, customer, services, stylist, status as a word, money', async () => {
    const { f } = await openBookings()
    expect(asked(f)).toEqual([''])
    expect(status()).toBe('2 bookings')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Today · Mon 14 Dec', 'Wed 16 Dec'])
    const [priya, meera] = names().map((id) => document.getElementById(`booking-${id}`))
    expect(priya.textContent).toBe('10:30 – 12:15 · RaviStatus: BookedPriya ShahHaircut + Hair spa₹200 paid · ₹1,419 to collect')
    expect(meera.textContent).toContain('Pay at salon · ₹900')
    expect(priya.getAttribute('aria-label')).toBe('Priya Shah, 10:30 am to 12:15 pm with Ravi, Booked')
  })

  it('cancelled: what happened to the money; another year is named', async () => {
    const c = (id, over) => row(id, id, '11:00', { status: 'cancelled', ...over })
    await openBookings('', {}, list([
      c('a', { refund: { status: 'processed', amountPaise: 15000 } }), c('b', { refund: { status: 'failed', amountPaise: 15000 } }), c('c', { refund: { status: 'needs_attention', amountPaise: 15000 } }), c('d'), c('e', { paidPaise: 0, date: '2027-01-02' }),
    ]))
    expect(names().map((id) => document.getElementById(`booking-${id}`).lastChild.textContent)).toEqual(['₹150 refunded', 'Refund of ₹150 on its way', 'Refund of ₹150 needs you', '₹200 kept', 'Nothing paid'])
    expect(screen.getByRole('heading', { name: 'Sat 2 Jan 2027' })).toBeTruthy()
  })

  it('1440: a table; a click anywhere in the row opens the drawer', async () => {
    setWide(true)
    await openBookings('', {}, undefined, { 'GET /owner/bookings/meera': ok(detail(card('meera', 'Meera K.', '13:00', '13:45'))) })
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Date & time', 'Customer', 'Services', 'Stylist', 'Status', 'Paid'])
    const rows = screen.getAllByRole('row').slice(1).map((r) => [...r.children].map((c) => c.textContent))
    expect(rows).toEqual([
      ['Today · Mon 14 Dec'], ['10:30 am – 12:15 pm', 'Priya Shah', 'Haircut + Hair spa', 'Ravi', 'Status: Booked', '₹200 of ₹1,619'],
      ['Wed 16 Dec'], ['1:00 pm – 1:45 pm', 'Meera K.', 'Haircut', 'Ravi', 'Status: Booked', '₹0 of ₹900'],
    ])
    expect(screen.getByRole('button', { name: 'Meera K.' }).tagName).toBe('BUTTON')
    await act(async () => { fireEvent.click(screen.getByText('1:00 pm – 1:45 pm')) })
    expect(await screen.findByRole('dialog', { name: 'Meera K.' })).toBeTruthy()
  })

  it('tablet: still the list', async () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query.includes('768'), addEventListener() {}, removeEventListener() {} }))
    await openBookings()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('does not load → Retry', async () => {
    await openBookings('', {}, [offline, list([PRIYA])])
    expect(screen.getByRole('alert').textContent).toContain('Could not load your bookings')
    await press('Try again')
    expect(names()).toEqual(['priya'])
  })
})

describe('search', () => {
  it('waits 300 ms, then the address and one request', async () => {
    const { f, router } = await openBookings('', { 'q=priya&page=1': list([PRIYA]) })
    await type('Search', 'pri')
    await pass(200)
    await type('Search', 'priya ')
    await pass(250)
    expect(url(router)).toBe('')
    await pass(100)
    expect(url(router)).toBe('?q=priya')
    expect(asked(f)).toEqual(['', 'q=priya'])
    expect(status()).toBe('1 booking')
    expect(screen.getByLabelText('Search').value).toBe('priya ') // the space stays while typing
  })

  it('Enter does not wait; another filter takes the waiting search along', async () => {
    const { f, router } = await openBookings()
    await type('Search', 'priya')
    await act(async () => { fireEvent.submit(screen.getByRole('search')) })
    expect(url(router)).toBe('?q=priya')
    await type('Search', 'meera')
    await type('Status', 'waiting')
    expect(url(router)).toBe('?q=meera&status=waiting')
    await pass(400)
    expect(asked(f)).toEqual(['', 'q=priya', 'q=meera&status=waiting'])
  })

  it('leaving the page while it waits: stays left; "Bookings" in the menu starts afresh', async () => {
    setWide(true)
    const { router } = await openBookings('?q=meera')
    expect(screen.getByLabelText('Search').value).toBe('meera')
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Bookings' })) })
    expect(screen.getByLabelText('Search').value).toBe('')
    await type('Search', 'pri')
    await act(async () => { await router.navigate('/owner/share') })
    await pass(500)
    expect(router.state.location.pathname + url(router)).toBe('/owner/share')
  })

  it('four digits or more look like a phone number: searched, but not in the address', async () => {
    const { f, router } = await openBookings('?q=meera')
    await type('Search', '98 25'); await pass(350)
    expect(url(router)).toBe('')
    await chip('Today')
    expect(url(router)).toBe('?date=today')
    await type('Search', 'priya'); await pass(350)
    expect(url(router)).toBe('?date=today&q=priya')
    await type('Search', '123'); await pass(350)
    expect(url(router)).toBe('?date=today&q=123')
    const today = 'from=2026-12-14&to=2026-12-14'
    expect(asked(f)).toEqual(['q=meera', 'q=98+25', `q=98+25&${today}`, `q=priya&${today}`, `q=123&${today}`])
  })

  it('a phone number: Clear filters and "Bookings" in the menu drop it; an old bookmark loses it', async () => {
    setWide(true)
    const { f, router } = await openBookings('?q=9825012345', {}, list([]))
    expect([url(router), screen.getByLabelText('Search').value]).toEqual(['', '9825012345'])
    expect(asked(f)).toEqual(['q=9825012345'])
    expect(screen.getByText(/^Nothing for "9825012345"/)).toBeTruthy()
    await press('Clear filters')
    expect(asked(f)).toEqual(['q=9825012345', ''])
    await type('Search', '9825'); await pass(350)
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Bookings' })) })
    expect(screen.getByLabelText('Search').value).toBe('')
    expect(asked(f).at(-1)).toBe('')
  })

  it('an old answer that arrives late does not win', async () => {
    let late
    await openBookings('', { 'q=pri&page=1': () => new Promise((r) => { late = () => r(list([MEERA])()) }), 'q=priya&page=1': list([PRIYA]) })
    await type('Search', 'pri'); await pass(350)
    expect(status()).toBe('Loading bookings…')
    expect(names()).toEqual([]) // skeletons; the filters stay
    expect(screen.getByLabelText('Search').value).toBe('pri')
    await type('Search', 'priya'); await pass(350)
    await act(async () => { late(); await late })
    expect(names()).toEqual(['priya'])
    expect(status()).toBe('1 booking')
  })
})

describe('filters', () => {
  it.each([
    ['Today', 'today', 'from=2026-12-14&to=2026-12-14'],
    ['Tomorrow', 'tomorrow', 'from=2026-12-15&to=2026-12-15'],
    ['This week', 'week', 'from=2026-12-14&to=2026-12-20'],
  ])('%s: in the address as a word; a second tap changes nothing; the focus stays; back to Upcoming', async (name, word, query) => {
    const { f, router } = await openBookings()
    screen.getByRole('radio', { name }).focus()
    await chip(name)
    expect(url(router)).toBe(`?date=${word}`)
    expect(screen.getByRole('radio', { name }).checked).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('radio', { name }))
    await chip(name)
    expect(url(router)).toBe(`?date=${word}`)
    await chip('Upcoming')
    expect(url(router)).toBe('')
    expect(asked(f)).toEqual(['', query, ''])
  })

  it('Upcoming is the first and the default; an unknown word means it too', async () => {
    await openBookings('?date=someday')
    expect(screen.getAllByRole('radio').map((r) => [r.closest('label').textContent, r.checked])).toEqual([['Upcoming', true], ['Today', false], ['Tomorrow', false], ['This week', false], ['Pick dates', false]])
  })

  it('"This week" on a Sunday began six days ago', async () => {
    vi.setSystemTime(new Date('2026-12-20T05:00:00Z'))
    const { f } = await openBookings('?date=week')
    expect(asked(f)).toEqual(['from=2026-12-14&to=2026-12-20'])
  })

  it('own dates: from today at first; the wrong way round is said; only one date filter at a time', async () => {
    const { f, router } = await openBookings('?date=today')
    await chip('Pick dates')
    expect(screen.getByLabelText('From').value).toBe('2026-12-14')
    await type('From', '2026-12-01')
    await type('To', '2026-11-30')
    expect(screen.getByLabelText('To').getAttribute('aria-invalid')).toBe('true')
    await type('To', '2026-12-05')
    expect(asked(f).at(-1)).toBe('from=2026-12-01&to=2026-12-05')
    await chip('Tomorrow')
    expect(url(router)).toBe('?date=tomorrow')
    expect(screen.queryByLabelText('From')).toBeNull()
  })

  it('stylist and status; all of them back after a refresh; nonsense in the address is ignored', async () => {
    const { f, router } = await openBookings()
    expect([...screen.getByLabelText('Stylist').options].map((o) => o.text)).toEqual(['All stylists', 'Ravi', 'Neha (not working here)'])
    await type('Stylist', 'ravi')
    await type('Status', 'no_show')
    expect(url(router)).toBe('?staff=ravi&status=no_show')
    expect(asked(f).at(-1)).toBe('staffId=ravi&status=no_show')
  })
  it('opened with filters', async () => {
    const { f } = await openBookings('?q=pri&date=custom&from=2026-12-01&to=oops&staff=neha&status=held')
    expect(asked(f)).toEqual(['q=pri&from=2026-12-01&staffId=neha'])
    expect(['Search', 'From', 'Stylist', 'Status'].map((l) => screen.getByLabelText(l).value)).toEqual(['pri', '2026-12-01', 'neha', ''])
  })
})

describe('nothing there', () => {
  const none = list([])
  it('no match → Clear filters, the focus goes to the search', async () => {
    const { router } = await openBookings('?q=zz&date=custom&from=2026-12-01&status=waiting', { 'page=1': list([PRIYA]) }, none)
    expect(status()).toBe('0 bookings')
    expect(screen.getByRole('heading', { name: 'No bookings match' })).toBeTruthy()
    await press('Clear filters')
    expect(url(router)).toBe('')
    expect(screen.getByLabelText('Search').value).toBe('')
    expect(document.activeElement).toBe(screen.getByLabelText('Search'))
    expect(names()).toEqual(['priya'])
  })

  it.each([
    ['?q=Kavita&date=today&staff=ravi', 'Nothing for "Kavita" with Ravi today. Try another day, or clear the filters.'],
    ['?date=week&status=in_chair', 'Nothing in chair this week. Try another day, or clear the filters.'],
    ['?q=Kavita', 'Nothing for "Kavita" from today on. Pick dates to see earlier ones, or clear the filters.'],
  ])('says what was looked for: %s', async (search, text) => {
    await openBookings(search, {}, none)
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('no booking at all, also with a filter → the booking link', async () => {
    await openBookings('?status=waiting', {}, list([], { hasAny: false }))
    expect(screen.getByRole('heading', { name: 'No bookings yet' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Share your booking link' }).getAttribute('href')).toBe('/owner/share')
    expect([screen.queryByRole('search'), screen.queryByRole('radiogroup'), status()]).toEqual([null, null, ''])
  })

  it('only old ones: says so', async () => {
    await openBookings('', {}, none)
    expect(screen.getByRole('heading', { name: 'No bookings from today on' })).toBeTruthy()
  })
})

describe('Load more', () => {
  const page = (bookings, total) => list(bookings, { total })
  it('the next 20 below; the focus on the first new one; no button at the end', async () => {
    const { f } = await openBookings('', { 'page=1': page(many(1, 20), 25), 'page=2': page(many(21, 5), 25) })
    expect(status()).toBe('25 bookings')
    expect(screen.getByText('Showing 20 of 25')).toBeTruthy()
    await press('Load more')
    expect(names()).toHaveLength(25)
    expect(screen.queryByText(/^Showing/)).toBeNull()
    expect(document.activeElement.id).toBe('booking-b21')
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
    expect(asked(f)).toEqual(['', 'page=2'])
  })

  it('no connection: the list stays, try again', async () => {
    await openBookings('', { 'page=1': page(many(1, 20), 25), 'page=2': [offline, page(many(21, 5), 25)] })
    await press('Load more')
    expect(screen.getByRole('alert').textContent).toContain('Could not load more bookings')
    expect(names()).toHaveLength(20)
    await press('Load more')
    expect(names()).toHaveLength(25)
  })

  it('the pages shifted meanwhile: none twice, none missing', async () => {
    // The first one was cancelled: b21 is now on page 1, which we have already read.
    await openBookings('', { 'page=1': [page(many(1, 20), 25), page(many(2, 20), 24)], 'page=2': page(many(22, 4), 24) })
    await press('Load more')
    expect(names()).toEqual(many(2, 24).map((b) => b.id))
  })

  it('one more and one less: the total is the same, still none twice', async () => {
    const NEW = row('new', 'New', '09:00')
    await openBookings('', { 'page=1': [page(many(1, 20), 25), page([NEW, ...many(1, 19)], 25)], 'page=2': page(many(20, 5), 25) })
    await press('Load more')
    expect(names()).toEqual(['new', ...many(1, 24).map((b) => b.id)])
  })
})

describe('the drawer', () => {
  const CARD = card('priya', 'Priya Shah', '10:30', '12:15')
  const ONE = 'GET /owner/bookings/priya'

  it('opens O4; closed again: the focus is on the row, nothing is read again', async () => {
    const { f } = await openBookings('', {}, undefined, { [ONE]: ok(detail(CARD)) })
    await press(/Priya Shah/)
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    await act(async () => { drawer.close() })
    await pass(10)
    expect(document.activeElement.id).toBe('booking-priya')
    expect(asked(f)).toHaveLength(1)
  })

  it('a change there: all loaded pages again; a row that is gone gives the focus to the title', async () => {
    const waiting = detail({ ...CARD, status: 'waiting' })
    const { f } = await openBookings('?status=booked', {
      'status=booked&page=1': [list([PRIYA, ...many(1, 19)], { total: 22 }), list(many(1, 20), { total: 21 })],
      'status=booked&page=2': [list(many(20, 2), { total: 22 }), list(many(21, 1), { total: 21 })],
    }, undefined, { [ONE]: [ok(detail(CARD)), ok(waiting)], 'PATCH /owner/bookings/priya/status': ok(waiting) })
    await press('Load more')
    await press(/Priya Shah/)
    const drawer = await screen.findByRole('dialog', { name: 'Priya Shah' })
    await act(async () => { fireEvent.click(await within(drawer).findByRole('button', { name: 'Check in' })) })
    expect(asked(f)).toHaveLength(4)
    await act(async () => { drawer.close() })
    await pass(10)
    expect(names()).toEqual(many(1, 21).map((b) => b.id))
    expect(document.activeElement.textContent).toBe('Bookings')
  })

  it('"Add walk-in" opens the walk-in sheet, and gives the focus back', async () => {
    await openBookings('', {}, undefined, { 'GET /owner/services': ok({ services: [] }) })
    await press('Add walk-in')
    const sheet = await screen.findByRole('dialog')
    await act(async () => { sheet.close() })
    expect(document.activeElement.textContent).toBe('Add walk-in')
    expect(toast()).toBe('')
  })
})
