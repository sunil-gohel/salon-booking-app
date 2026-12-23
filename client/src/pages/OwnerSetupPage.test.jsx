// O2 · Set up your salon
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, fakeClock, meData, openOwner, pass, salonData, setWide, sheetName, tap, toastText, top, type } from '../test/owner.jsx'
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
  await waitFor(() => expect(screen.queryByRole('heading', { level: 2 })).toBeTruthy())
  return { fetch, router }
}
const title = () => screen.getByRole('heading', { level: 2 }).textContent
const url = (router) => router.state.location.pathname + router.state.location.search
async function save(name = 'Save') { await pass(600); await tap(name); await pass(10) }

describe('where it opens', () => {
  it.each([
    ['a new salon', { }, 1, 'Your salon'],
    ['no hours', { salon: { ...READY, openingHours: [] }, gaps: ['openingHours', 'staff'], services: [CUT] }, 1, 'Your salon'],
    ['phone and hours there, no service', { salon: READY, gaps: ['services', 'staff'] }, 2, 'Add your services'],
    ['no stylist', { salon: READY, gaps: ['staff'], services: [CUT] }, 3, 'Staff & hours'],
    ['all there', { salon: READY, gaps: [], services: [CUT], staff: [RAVI] }, 4, 'Go live'],
    ['live', { salon: {}, gaps: [], services: [CUT], staff: [RAVI] }, 4, 'You are live'],
    ['a step in the address', { path: '/owner/setup?step=3' }, 3, 'Staff & hours'],
    ['a wrong one', { path: '/owner/setup?step=9' }, 1, 'Your salon'],
  ])('%s', async (_, options, step, heading) => {
    const { router } = await openSetup(options)
    await waitFor(() => expect(title()).toBe(heading))
    expect(url(router)).toBe(`/owner/setup?step=${step}`)
    expect(within(screen.getByRole('navigation', { name: 'Setup progress' })).getByText(`Step ${step} of 4`)).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Salon' })).toBeNull() // no menu
  })
})

describe('the steps', () => {
  it('back, skip, Do this later, and the focus on the heading', async () => {
    const { router } = await openSetup({ 'GET /owner/today': ok({ date: '2026-12-14', refunds: [], stats: {}, staff: [] }) })
    expect(document.activeElement).toBe(document.body)
    await tap('Skip for now')
    expect([title(), document.activeElement.textContent]).toEqual(['Add your services', 'Add your services'])
    await tap('Back to Salon')
    expect(title()).toBe('Your salon')
    await router.navigate(-1)
    await waitFor(() => expect(title()).toBe('Add your services'))
    expect(screen.getByRole('link', { name: 'Do this later' }).getAttribute('href')).toBe('/owner')
    await tap('Back to Salon')
    await tap('Back to Today')
    await waitFor(() => expect(url(router)).toBe('/owner'))
  })

  it('1 Salon: phone and opening hours, both saved at once by the sheets of the settings, then Continue', async () => {
    const { fetch } = await openSetup()
    await tap('Add phone and address')
    expect(sheetName()).toBe('Salon details')
    type('Phone', '98250 12345')
    await save()
    expect(fetch.count('PATCH /owner/salon')).toBe(1)
    expect(title()).toBe('Your salon') // no jump by itself
    expect(screen.getByRole('button', { name: /^Glow Studio98250 12345/ })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 })) // its button is gone
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull() // no hours yet
    await tap('Set opening hours')
    expect(sheetName()).toBe('Opening hours')
    await save()
    expect(screen.getByRole('button', { name: /^Opening hoursMon–Sun 10 am – 8 pm/ })).toBeTruthy()
    await tap('Continue')
    expect(title()).toBe('Add your services')
  })

  it('2 Services: the sheet of O7; with stylists there already it says what is next', async () => {
    await openSetup({ path: '/owner/setup?step=2', staff: [RAVI], 'POST /owner/services': ok({ service: CUT }) })
    await tap('Add your first service')
    type('Service name', 'Haircut')
    type('Category', 'Hair')
    type('Duration', '45')
    type('Price', '500')
    await save('Save service')
    expect(toastText()).toBe('Haircut added. Now choose who does it')
    expect(screen.getByRole('button', { name: /^Haircut45 min · ₹500/ })).toBeTruthy()
    expect(document.activeElement.textContent).toBe('Add another service')
    await tap('Staff')
    expect(title()).toBe('Staff & hours')
  })

  it('3 Staff & hours: only the staff; a new stylist gets the opening hours and every service shown online', async () => {
    const sent = vi.fn(ok({ staff: RAVI }))
    await openSetup({ path: '/owner/setup?step=3', salon: { ...READY, openingHours: salonData().salon.openingHours.map((h) => ({ ...h, closed: false })) }, services: [CUT, { ...CUT, id: 'ker', name: 'Keratin', isActive: false }], 'POST /owner/staff': sent })
    expect(screen.queryByText(/opening hours/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeTruthy()
    await tap('Add your first stylist')
    type(/name/i, 'Ravi')
    await save('Add stylist')
    expect(sent.mock.calls[0][0]).toMatchObject({ name: 'Ravi', serviceIds: ['cut'] })
    expect(sent.mock.calls[0][0].weeklyHours).toHaveLength(7)
    expect(screen.queryByText(/Cannot be booked yet/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy()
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
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  })
})

describe('4 Go live', () => {
  const GO = 'POST /owner/salon/go-live'
  const missing = (...gaps) => refuse(409, 'SETUP_INCOMPLETE', 'missing', { missing: gaps })
  const buttons = () => within(document.querySelector('main')).getAllByRole('button').map((b) => b.textContent).filter(Boolean)
  const SHREYA = { ...RAVI, id: 'shreya', name: 'Shreya', weeklyHours: [] }

  it('409: the main button does what is missing, and then it is "Go live" again', async () => {
    const { fetch } = await openSetup({
      path: '/owner/setup?step=4', salon: READY, services: [CUT], staff: [SHREYA], [GO]: missing('staff'),
      'GET /owner/salon': [ok(salonData(READY, ['staff'])), ok(salonData(READY, []))],
      'PATCH /owner/staff/shreya': ok({ staff: { ...SHREYA, weeklyHours: RAVI.weeklyHours } }),
    })
    await tap('Go live')
    expect(document.activeElement.textContent).toBe('Almost there')
    expect(screen.getByText('Almost there').parentElement.textContent).toBe('Almost thereShreya has no working hours. Customers can book once this is done.')
    expect(buttons()).toEqual(['Add hours for Shreya'])
    await tap('Add hours for Shreya')
    expect(sheetName()).toBe('Edit Shreya')
    await save('Save changes')
    expect(screen.queryByText('Almost there')).toBeNull()
    expect(buttons()).toEqual(['Go live'])
    expect(document.activeElement.textContent).toBe('Go live')
    expect(fetch.count(GO)).toBe(1) // going live stays the decision of the owner
  })

  it('409 with several things: the first one is the main button, the others are below; one done, the next is first', async () => {
    const { fetch } = await openSetup({
      path: '/owner/setup?step=4', [GO]: missing('openingHours', 'services', 'staff'),
      'GET /owner/salon': [ok(salonData(NEW, ALL)), ok(salonData(READY, ['services', 'staff']))],
    })
    await tap('Go live')
    expect(buttons()).toEqual(['Set opening hours', 'Add a service', 'Add a stylist'])
    await tap('Set opening hours')
    expect(sheetName()).toBe('Opening hours')
    await save()
    expect(buttons()).toEqual(['Add a service', 'Add a stylist'])
    expect(fetch.count(GO)).toBe(1)
    await tap('Add a stylist')
    expect(sheetName()).toBe('Add stylist')
  })

  it.each([
    ['every service hidden', { services: [{ ...CUT, isActive: false }], staff: [RAVI] }, ['services', 'staff'], 'Show a service online', 2],
    ['hours and services of the stylists do not fit', { services: [CUT], staff: [{ ...RAVI, serviceIds: [] }] }, ['staff'], 'Check your stylists', 3],
  ])('409, %s: to the list of that step', async (_, options, gaps, action, step) => {
    const { router } = await openSetup({ path: '/owner/setup?step=4', salon: READY, ...options, [GO]: missing(...gaps) })
    await tap('Go live')
    expect(buttons()).toEqual([action])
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
    expect(buttons()).toEqual(['Go live'])
  })

  it('offline, then live: link, QR code and WhatsApp at once', async () => {
    const live = salonData({}, [])
    const { fetch } = await openSetup({ salon: READY, gaps: [], services: [CUT], staff: [RAVI], [GO]: [offline, ok({ salon: live.salon, bookingLink: live.bookingLink })] })
    await waitFor(() => expect(title()).toBe('Go live'))
    expect(screen.queryByText(live.bookingLink)).toBeNull()
    await tap('Go live')
    expect(screen.getByText('Could not go live')).toBeTruthy()
    await tap('Go live')
    expect(fetch.count(GO)).toBe(2)
    expect([title(), document.activeElement.textContent]).toEqual(['You are live', 'You are live'])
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
