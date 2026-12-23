// O2 · Set up your salon
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortLink } from '../lib/share.js'
import { answerOwner, fakeClock, fieldErrors, meData, openOwner, pass, salonData, setWide, sheetName, tap, toastText, top, type } from '../test/owner.jsx'
import { offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => { setWide(false); fakeClock() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const NEW = { isLive: false, openingHours: [], phone: undefined, address: undefined }
const READY = { isLive: false }
const ALL = ['openingHours', 'services', 'staff']
const CUT = { id: 'cut', name: 'Haircut', category: 'Hair', durationMin: 45, pricePaise: 50000, isActive: true }
const RAVI = { id: 'ravi', name: 'Ravi', role: '', isActive: true, serviceIds: ['cut'], weeklyHours: [{ day: 1, start: '10:00', end: '19:00' }], breaks: [], leaves: [] }

async function openSetup({ salon = NEW, gaps = ALL, services = [], staff = [], path = '/owner/setup', ...over } = {}) {
  const data = salonData(salon, gaps)
  const fetch = answerOwner({
    'GET /auth/me': ok(meData({ isLive: false })), 'GET /owner/salon': ok(data), 'GET /owner/services': ok({ services }), 'GET /owner/staff': ok({ staff }),
    'PATCH /owner/salon': (body) => ok({ salon: { ...data.salon, ...body } })(), ...over,
  })
  const router = await openOwner(path)
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return { fetch, router }
}
const T = { 1: 'Where can customers find you?', 2: 'What do you offer?', 3: 'Who works here?', 4: 'Ready to take bookings' }
const title = () => screen.getByRole('heading', { level: 2 }).textContent
const url = (router) => router.state.location.pathname + router.state.location.search
async function save(name = 'Save') { await pass(600); await tap(name); await pass(10) }

describe('where it opens', () => {
  it.each([
    ['a new salon', { }, 1],
    ['no hours', { salon: { ...READY, openingHours: [] }, gaps: ['openingHours', 'staff'], services: [CUT] }, 1],
    ['phone and hours there, no service', { salon: READY, gaps: ['services', 'staff'] }, 2],
    ['no stylist', { salon: READY, gaps: ['staff'], services: [CUT] }, 3],
    ['all there', { salon: READY, gaps: [], services: [CUT], staff: [RAVI] }, 4],
    ['a step in the address', { path: '/owner/setup?step=3' }, 3],
    ['a wrong one', { path: '/owner/setup?step=9' }, 1],
  ])('%s', async (_, options, step) => {
    const { router } = await openSetup(options)
    await waitFor(() => expect(title()).toBe(T[step]))
    expect(url(router)).toBe(`/owner/setup?step=${step}`)
    expect(within(screen.getByRole('navigation', { name: 'Setup progress' })).getByText(`Step ${step} of 4`)).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Salon' })).toBeNull() // no menu
  })

  it('live: "You\'re live!" without the steps', async () => {
    await openSetup({ salon: {}, gaps: [], services: [CUT], staff: [RAVI] })
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("You're live!"))
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})

describe('the steps', () => {
  it('back, skip, Do this later, and the focus on the heading', async () => {
    const { router } = await openSetup({ path: '/owner/setup?step=2', 'GET /owner/today': ok({ date: '2026-12-14', refunds: [], stats: {}, staff: [] }) })
    expect(document.activeElement).toBe(document.body)
    expect(screen.getAllByRole('button').map((b) => b.textContent).filter(Boolean)).toEqual(['Add your first service', 'Skip for now'])
    await tap('Skip for now')
    expect([title(), document.activeElement.textContent]).toEqual([T[3], T[3]])
    await tap('Back to Services')
    expect(title()).toBe(T[2])
    await router.navigate(-1)
    await waitFor(() => expect(title()).toBe(T[3]))
    expect(screen.getByRole('link', { name: 'Do this later' }).getAttribute('href')).toBe('/owner')
    await tap('Back to Services')
    await tap('Back to Salon')
    await tap('Back to Today')
    await waitFor(() => expect(url(router)).toBe('/owner'))
  })

  const SAVE = 'PATCH /owner/salon'
  const saving = (sent) => ({ [SAVE]: (body) => { sent(body); return ok({ salon: { ...salonData(NEW).salon, ...body } })() } })
  const ADDRESS = { line: '', area: 'Satellite', city: '' }

  it('1 Salon: the fields are on the page; Continue saves them with the hours it shows', async () => {
    const sent = vi.fn()
    await openSetup(saving(sent))
    expect(screen.getByRole('button', { name: /^Opening hours/ }).textContent).toBe('Opening hoursEvery day · 10 am – 8 pm')
    expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull()
    await tap('Continue')
    expect(fieldErrors()).toEqual(['Enter a 10-digit phone number'])
    expect(document.activeElement).toBe(screen.getByLabelText('Phone'))
    type('Phone', '98250 12345')
    type('Area', ' Satellite ')
    await tap('Continue')
    expect(sent.mock.calls).toHaveLength(1)
    expect(sent.mock.calls[0][0]).toMatchObject({ name: 'Glow Studio', phone: '+919825012345', address: ADDRESS })
    expect(sent.mock.calls[0][0].openingHours).toHaveLength(7)
    expect(sent.mock.calls[0][0].openingHours.every((h) => h.open === '10:00' && h.close === '20:00' && !h.closed)).toBe(true)
    await waitFor(() => expect([title(), document.activeElement.textContent]).toEqual([T[2], T[2]]))
    await tap('Back to Salon')
    expect(screen.getByLabelText('Phone').value).toBe('98250 12345')
    await tap('Continue') // nothing changed: nothing to send
    expect(title()).toBe(T[2])
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('1 Salon: the sheet of the opening hours keeps what is typed; then only the fields are sent', async () => {
    const sent = vi.fn()
    await openSetup(saving(sent))
    type('Phone', '98250 12345')
    await tap(/^Opening hours/)
    expect(sheetName()).toBe('Opening hours')
    await tap('Sunday, open', 'switch')
    await save('Save hours')
    expect(screen.getByRole('button', { name: /^Opening hours/ }).textContent).toBe('Opening hoursMon–Sat 10 am – 8 pm · Sun closed')
    expect(screen.getByLabelText('Phone').value).toBe('98250 12345')
    await tap('Continue')
    expect(sent.mock.calls.map(([b]) => Object.keys(b))).toEqual([['openingHours'], ['name', 'phone', 'address']])
  })

  it('1 Salon: nothing typed, but the hours are new: Continue still saves them', async () => {
    const sent = vi.fn()
    await openSetup({ ...saving(sent), salon: { ...READY, openingHours: [] } })
    await tap('Continue')
    expect(sent.mock.calls[0]?.[0].openingHours).toHaveLength(7)
    await waitFor(() => expect(title()).toBe(T[2]))
  })

  it('1 Salon, Do this later: what is typed is saved too, but not hours that nobody confirmed', async () => {
    const sent = vi.fn()
    const { router } = await openSetup(saving(sent))
    type('Phone', '98250 12345')
    await tap('Do this later')
    await waitFor(() => expect(url(router)).toBe('/owner'))
    expect(sent.mock.calls.map(([b]) => Object.keys(b))).toEqual([['name', 'phone', 'address']])
  })

  it('1 Salon, saving fails: said, the text stays; the second "Do this later" leaves anyway', async () => {
    const { router, fetch } = await openSetup({ [SAVE]: offline })
    type('Phone', '98250 12345')
    await tap('Continue')
    expect(document.activeElement.textContent).toBe('Could not save your salon')
    expect([title(), screen.getByLabelText('Phone').value]).toEqual([T[1], '98250 12345'])
    await tap('Do this later')
    await waitFor(() => expect(url(router)).toBe('/owner'))
    expect(fetch.count(SAVE)).toBe(1)
  })

  it('1 Salon, Do this later with a wrong number: not saved, but not held back', async () => {
    const { router, fetch } = await openSetup()
    type('Phone', '98')
    await tap('Do this later')
    await waitFor(() => expect(url(router)).toBe('/owner'))
    expect(fetch.count(SAVE)).toBe(0)
  })

  it('2 Services: the sheet of O7; with stylists there already it says what is next', async () => {
    await openSetup({ path: '/owner/setup?step=2', staff: [RAVI], 'POST /owner/services': ok({ service: CUT }) })
    expect(screen.getByText('Start with the 3 that people ask for most.')).toBeTruthy()
    await tap('Add your first service')
    type('Service name', 'Haircut')
    type('Category', 'Hair')
    type('Duration', '45')
    type('Price', '500')
    await save('Save service')
    expect(toastText()).toBe('Haircut added. Now choose who does it')
    expect(screen.getByRole('button', { name: /^Haircut/ }).textContent).toBe('Haircut45 min · ₹500')
    expect(document.activeElement.textContent).toBe('Add another service')
    expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull()
    await tap('Continue')
    expect(title()).toBe(T[3])
  })

  it('3 Staff: only the staff; a new stylist gets the opening hours and every service shown online', async () => {
    const sent = vi.fn(ok({ staff: RAVI }))
    await openSetup({ path: '/owner/setup?step=3', salon: { ...READY, openingHours: salonData().salon.openingHours.map((h) => ({ ...h, closed: false })) }, services: [CUT, { ...CUT, id: 'ker', name: 'Keratin', isActive: false }], 'POST /owner/staff': sent })
    expect(screen.queryByText(/opening hours/i)).toBeNull()
    expect(screen.getByText('Work alone? Then add only yourself.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeTruthy()
    await tap('Add your first stylist')
    type(/name/i, 'Ravi')
    await save('Add stylist')
    expect(sent.mock.calls[0][0]).toMatchObject({ name: 'Ravi', serviceIds: ['cut'] })
    expect(sent.mock.calls[0][0].weeklyHours).toHaveLength(7)
    expect(screen.queryByText(/Cannot be booked yet/)).toBeNull()
    await tap('Continue')
    expect(title()).toBe(T[4])
  })

  it('3 without opening hours: a new stylist would start without hours, so back to step 1 first', async () => {
    const { router } = await openSetup({ path: '/owner/setup?step=3', services: [CUT] })
    expect(screen.queryByRole('button', { name: 'Add your first stylist' })).toBeNull()
    await tap('Go to opening hours')
    expect(url(router)).toBe('/owner/setup?step=1')
  })

  it('a stylist without a service shown online cannot be booked', async () => {
    await openSetup({ path: '/owner/setup?step=3', salon: READY, services: [CUT], staff: [{ ...RAVI, serviceIds: [] }] })
    expect(screen.getByText(/Cannot be booked yet/)).toBeTruthy()
  })
})

describe('4 Go live', () => {
  const GO = 'POST /owner/salon/go-live'
  const missing = (...gaps) => refuse(409, 'SETUP_INCOMPLETE', 'missing', { missing: gaps })
  const buttons = () => within(document.querySelector('main')).getAllByRole('button').map((b) => b.textContent).filter(Boolean)
  const SHREYA = { ...RAVI, id: 'shreya', name: 'Shreya', weeklyHours: [] }

  it('a summary that opens the steps', async () => {
    const { router } = await openSetup({ salon: READY, gaps: [], services: [CUT, { ...CUT, id: 'x', isActive: false }], staff: [RAVI, { ...RAVI, id: 'old', name: 'Old', isActive: false }, { ...RAVI, id: 'neha', name: 'Neha' }] })
    await waitFor(() => expect(title()).toBe(T[4]))
    expect(buttons()).toEqual(['SalonGlow Studio · Mon, Wed–Sun 10 am – 8 pm · Tue closed', 'Services1 shown online', 'StaffRavi, Neha', 'Go live'])
    await tap(/^Services/)
    expect(url(router)).toBe('/owner/setup?step=2')
  })

  it('a summary of nothing says so', async () => {
    await openSetup({ path: '/owner/setup?step=4' })
    expect(buttons().slice(0, 3)).toEqual(['SalonGlow Studio · No opening hours yet', 'ServicesNone shown online yet', 'StaffNobody here yet'])
  })

  it('409: the main button does what is missing, and then it is "Go live" again', async () => {
    const { fetch } = await openSetup({
      path: '/owner/setup?step=4', salon: READY, services: [CUT], staff: [SHREYA], [GO]: missing('staff'),
      'GET /owner/salon': [ok(salonData(READY, ['staff'])), ok(salonData(READY, []))],
      'PATCH /owner/staff/shreya': ok({ staff: { ...SHREYA, weeklyHours: RAVI.weeklyHours } }),
    })
    await tap('Go live')
    expect([title(), document.activeElement.textContent]).toEqual(['Almost there', 'Almost there'])
    expect(screen.getByText('1 thing left before you go live').parentElement.textContent).toContain('Customers would see no free times right now.')
    expect(buttons()).toEqual(['Add hours for ShreyaWithout hours there are no free times', 'Add hours for Shreya'])
    await tap('Add hours for Shreya')
    expect(sheetName()).toBe('Edit Shreya')
    await save('Save changes')
    expect(title()).toBe(T[4])
    expect(['Go live', T[4]]).toContain(document.activeElement.textContent) // the button that opened the sheet, or the new heading: never lost
    expect(buttons().at(-1)).toBe('Go live')
    expect(fetch.count(GO)).toBe(1) // going live stays the decision of the owner
  })

  it('409 with several things: a row for each, the first one is also the main button; one done, the next is first', async () => {
    const { fetch } = await openSetup({
      path: '/owner/setup?step=4', [GO]: missing('openingHours', 'services', 'staff'),
      'GET /owner/salon': [ok(salonData(NEW, ALL)), ok(salonData(READY, ['services', 'staff']))],
    })
    await tap('Go live')
    expect(screen.getByText('3 things left before you go live')).toBeTruthy()
    expect(buttons()).toEqual(['Set opening hoursWithout hours there are no free times', 'Add a serviceCustomers have nothing to choose yet', 'Add a stylistCustomers book the time of a stylist', 'Set opening hours'])
    await tap('Set opening hours')
    expect(sheetName()).toBe('Opening hours')
    await save('Save hours')
    expect(screen.getByText('2 things left before you go live')).toBeTruthy()
    expect(buttons().at(-1)).toBe('Add a service')
    expect(fetch.count(GO)).toBe(1)
    await tap(/^Add a stylist/)
    expect(sheetName()).toBe('Add stylist')
  })

  it('leaving the step and coming back asks again', async () => {
    await openSetup({ path: '/owner/setup?step=4', salon: READY, services: [CUT], staff: [SHREYA], [GO]: missing('staff') })
    await tap('Go live')
    expect(title()).toBe('Almost there')
    await tap('Back to Staff & hours')
    await tap('Continue')
    expect(title()).toBe(T[4])
  })

  it.each([
    ['every service hidden', { services: [{ ...CUT, isActive: false }], staff: [RAVI] }, ['services', 'staff'], 'Show a service online', 2],
    ['hours and services of the stylists do not fit', { services: [CUT], staff: [{ ...RAVI, serviceIds: [] }] }, ['staff'], 'Check your stylists', 3],
  ])('409, %s: to the list of that step', async (_, options, gaps, action, step) => {
    const { router } = await openSetup({ path: '/owner/setup?step=4', salon: READY, ...options, [GO]: missing(...gaps) })
    await tap('Go live')
    expect(buttons().at(-1)).toBe(action)
    await tap(action)
    expect(url(router)).toBe(`/owner/setup?step=${step}`)
  })

  it('what is left cannot be read again: "Go live" asks the server anyway', async () => {
    await openSetup({
      path: '/owner/setup?step=4', salon: READY, services: [CUT], staff: [SHREYA], [GO]: missing('staff'),
      'GET /owner/salon': [ok(salonData(READY, ['staff'])), offline], 'PATCH /owner/staff/shreya': ok({ staff: SHREYA }),
    })
    await tap('Go live')
    await tap('Add hours for Shreya')
    await save('Save changes')
    expect(buttons().at(-1)).toBe('Go live')
  })

  it('offline, then live: link, QR code and WhatsApp at once', async () => {
    const live = salonData({}, [])
    const { fetch } = await openSetup({ salon: READY, gaps: [], services: [CUT], staff: [RAVI], [GO]: [offline, ok({ salon: live.salon, bookingLink: live.bookingLink })] })
    await waitFor(() => expect(title()).toBe(T[4]))
    expect(screen.queryByText(shortLink(live.bookingLink))).toBeNull()
    await tap('Go live')
    expect(document.activeElement.textContent).toBe('Could not go live')
    await tap('Go live')
    expect(fetch.count(GO)).toBe(2)
    expect([screen.getByRole('heading', { level: 1 }).textContent, document.activeElement.textContent]).toEqual(["You're live!", "You're live!"])
    expect(screen.getByText('Customers can book now').closest('[role=status]').textContent).toContain('Send your link to your first customers.')
    expect(screen.getByText(shortLink(live.bookingLink), { selector: 'main p' })).toBeTruthy()
    expect(screen.queryByText(/Instagram/)).toBeNull()
    expect((await screen.findAllByRole('img', { name: /^QR code/ })).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Share on WhatsApp' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to Today' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Do this later' })).toBeNull()
  })
})

it('Today of a salon that is not live leads back to the setup', async () => {
  answerOwner({ 'GET /owner/salon': ok(salonData(READY, [])) })
  await openOwner('/owner')
  expect(await screen.findByText('Everything is ready. Go live, then customers can book.')).toBeTruthy()
  expect(top().getByRole('link', { name: 'Finish setup' }).getAttribute('href')).toBe('/owner/setup')
})
