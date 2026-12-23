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
    ['phone there, no service', { salon: { ...NEW, phone: '+919825012345' } }, 2, 'Add your services'],
    ['no hours', { salon: { ...READY, openingHours: [] }, gaps: ['openingHours', 'staff'], services: [CUT] }, 3, 'Staff & hours'],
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

  it('1 Salon: the sheet of the settings saves at once, then Continue', async () => {
    const { fetch } = await openSetup()
    await tap('Add phone and address')
    expect(sheetName()).toBe('Salon details')
    type('Phone', '98250 12345')
    await save()
    expect(fetch.count('PATCH /owner/salon')).toBe(1)
    expect(title()).toBe('Your salon') // no jump by itself
    expect(screen.getByRole('button', { name: /^Glow Studio98250 12345/ })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 })) // its button is gone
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

  it('3 Staff & hours: hours first; a new stylist gets them and every service shown online', async () => {
    const sent = vi.fn(ok({ staff: RAVI }))
    await openSetup({ path: '/owner/setup?step=3', services: [CUT, { ...CUT, id: 'ker', name: 'Keratin', isActive: false }], 'POST /owner/staff': sent })
    expect(screen.queryByText('No stylists yet')).toBeNull()
    await tap('Set opening hours')
    await save()
    expect(screen.getByText('Mon–Sun 10 am – 8 pm')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeTruthy()
    await tap('Add your first stylist')
    type(/name/i, 'Ravi')
    await save('Add stylist')
    expect(sent.mock.calls[0][0]).toMatchObject({ name: 'Ravi', serviceIds: ['cut'] })
    expect(sent.mock.calls[0][0].weeklyHours).toHaveLength(7)
    expect(screen.queryByText(/Cannot be booked yet/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy()
  })

  it('a stylist without a service shown online cannot be booked', async () => {
    await openSetup({ path: '/owner/setup?step=3', salon: READY, services: [CUT], staff: [{ ...RAVI, serviceIds: [] }] })
    expect(screen.getByText(/Cannot be booked yet/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  })
})

describe('4 Go live', () => {
  const GO = 'POST /owner/salon/go-live'
  it('409: what is missing, with the way there', async () => {
    const { router } = await openSetup({ path: '/owner/setup?step=4', [GO]: refuse(409, 'SETUP_INCOMPLETE', 'missing', { missing: ['services', 'staff'] }) })
    await tap('Go live')
    expect(document.activeElement.textContent).toBe('Almost there')
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Add a service that is shown online', 'Add a stylist whose hours and services can be booked', 'Do this later'])
    await tap('Add a service that is shown online', 'link')
    expect(url(router)).toBe('/owner/setup?step=2')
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
