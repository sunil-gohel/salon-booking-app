// O7 · Services
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, loggedOut, meData, openOwner, setWide } from '../test/owner.jsx'
import { never, offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => setWide(false))
afterEach(() => vi.unstubAllGlobals())

const service = (id, name, category, durationMin, pricePaise, isActive = true) => ({ id, name, category, durationMin, pricePaise, isActive, sortOrder: 0 })
const CUT = service('cut', 'Haircut', 'Hair', 45, 71900), KERATIN = service('ker', 'Keratin', 'Hair', 180, 350000, false)
const FACIAL = service('fac', 'Facial', 'Skin', 20, 90050), TATTOO = service('tat', 'Tattoo', '', 60, 100000)
const LIST = 'GET /owner/services', ADD = 'POST /owner/services', CHANGE = 'PATCH /owner/services/cut', SALON = 'GET /owner/salon'

const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const value = (label) => screen.getByLabelText(label).value
const toast = () => [...document.querySelectorAll('.shadow-toast')].map((t) => t.textContent).join()
const flip = (name) => act(async () => { fireEvent.click(screen.getByRole('switch', { name })) })
const isOn = (name) => screen.getByRole('switch', { name }).getAttribute('aria-checked')
const errors = () => [...document.querySelectorAll('[aria-invalid]')].map((f) => document.getElementById(f.getAttribute('aria-describedby')).textContent)

async function openServices(over, services = [CUT, FACIAL, KERATIN, TATTOO]) {
  const fetch = answerOwner({ [LIST]: ok({ services }), ...over })
  const router = await openOwner('/owner/services')
  await screen.findByRole('heading', { level: 1, name: 'Services' })
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return { fetch, router }
}

describe('O7 list', () => {
  it('grouped by category, without one at the end; time, price and the switch in every row', async () => {
    await openServices()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Hair (2)', 'Skin (1)', 'Other (1)'])
    expect(screen.getAllByRole('listitem').filter((li) => li.querySelector('[role=switch]')).map((li) => li.querySelector('button').firstChild.firstChild.textContent)).toEqual(['Haircut', 'Keratin', 'Facial', 'Tattoo'])
    expect(screen.getByText('45 min · ₹719')).toBeTruthy()
    expect(screen.getByText('180 min · ₹3,500 · Hidden online')).toBeTruthy()
    expect([isOn('Haircut, shown online'), isOn('Keratin, shown online')]).toEqual(['true', 'false'])
    expect(document.body.textContent).toContain('Hidden services stay on old bookings')
    expect(screen.queryByRole('button', { name: /delete|remove/i })).toBeNull()
  })

  it('empty: "Add your first service"; once it is there the focus goes to Add', async () => {
    await openServices({ [ADD]: ok({ service: CUT }) }, [])
    await press('Add your first service')
    type('Service name', 'Haircut'); type('Duration', '45'); type('Price', '719')
    await press('Save service')
    await waitFor(() => expect(document.activeElement.textContent).toBe('Add'))
    expect(screen.queryByText('No services yet')).toBeNull()
  })

  it('loading fails → Retry', async () => {
    await openServices({ [LIST]: [offline, ok({ services: [CUT] })] })
    await press('Retry')
    expect(await screen.findByText('Haircut')).toBeTruthy()
  })

  it('logged out meanwhile → login, and back here afterwards', async () => {
    answerOwner({ [LIST]: loggedOut, 'GET /auth/me': [ok(meData()), loggedOut] })
    const router = await openOwner('/owner/services')
    await waitFor(() => expect(router.state.location.search).toBe('?next=%2Fowner%2Fservices'))
  })
})

describe('shown online', () => {
  it('works at once, is sent once, toast, and the setup warning appears by itself', async () => {
    let answer
    const sent = vi.fn(() => new Promise((resolve) => { answer = () => ok({ service: { ...CUT, isActive: false } })().then(resolve) }))
    await openServices({ [CHANGE]: sent, [SALON]: [ok({ setupGaps: [] }), ok({ setupGaps: ['services'] })] })
    await flip('Haircut, shown online')
    expect(isOn('Haircut, shown online')).toBe('false')
    await flip('Haircut, shown online') // a double tap
    await act(async () => { await answer() })
    expect(sent.mock.calls).toEqual([[{ isActive: false }]])
    expect(toast()).toBe('Haircut is hidden')
    expect(await screen.findByText("Customers can't book right now")).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Show a service online' })).toBeNull() // we are there already
  })

  it('refused: the switch goes back and the toast says so', async () => {
    await openServices({ [CHANGE]: offline })
    await flip('Haircut, shown online')
    expect(isOn('Haircut, shown online')).toBe('true')
    expect(toast()).toContain('Could not change Haircut')
  })
})

describe('add and edit', () => {
  it('all mistakes at once, the focus on the first; each goes away when corrected', async () => {
    const { fetch } = await openServices()
    await press('Add')
    expect(document.activeElement.textContent).toBe('Add service') // the heading: no keyboard over the sheet
    type('Price', '5.999')
    await press('Save service')
    expect(errors()).toEqual(['Enter a name, e.g. Haircut', 'Choose how long it takes', 'Enter a price in ₹, e.g. 500'])
    expect(document.activeElement).toBe(screen.getByLabelText('Service name'))
    type('Service name', 'Spa')
    expect(errors()).toHaveLength(2)
    expect(fetch.count(ADD)).toBe(0)
  })

  it('₹ goes to the server as paise; a known category in its own spelling; then: who does it?', async () => {
    const sent = vi.fn(ok({ service: service('spa', 'Hair spa', 'Hair', 60, 119950) }))
    const { router } = await openServices({ [ADD]: sent, 'GET /owner/staff': ok({ staff: [] }) })
    await press('Add')
    type('Service name', ' Hair spa '); type('Category', '+'); type('New category', 'hair'); type('Duration', '60'); type('Price', '1,199.5')
    expect(isOn(/^Show online/)).toBe('true')
    await flip(/^Show online/)
    await act(async () => { const b = screen.getByRole('button', { name: 'Save service' }); fireEvent.click(b); fireEvent.click(b) })
    expect(sent.mock.calls).toEqual([[{ name: 'Hair spa', category: 'Hair', durationMin: 60, pricePaise: 119950, isActive: false }]])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Hair (3)' })).toBeTruthy()
    expect(toast()).toContain('Hair spa added. Now choose who does it')
    await press('Staff')
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner/staff'))
  })

  it('categories are a Select; a new one can be typed, and must be; steps of 15 minutes', async () => {
    await openServices()
    await press('Add')
    expect(screen.getByLabelText('Category').tagName).toBe('SELECT')
    expect([...screen.getByLabelText('Category').options].map((o) => o.text)).toEqual(['No category', 'Hair', 'Skin', 'New category…'])
    type('Category', 'Skin')
    expect(value('Category')).toBe('Skin')
    expect(screen.queryByLabelText('New category')).toBeNull()
    type('Category', '+')
    expect(document.activeElement).toBe(screen.getByLabelText('New category'))
    type('Service name', 'Gel'); type('Duration', '30'); type('Price', '500')
    await press('Save service')
    expect(document.activeElement).toBe(screen.getByLabelText('New category'))
    expect(screen.getByText('Enter a category, at most 40 letters')).toBeTruthy()
    expect([...screen.getByLabelText('Duration').options].slice(0, 5).map((o) => o.textContent)).toEqual(['Choose', '15 min', '30 min', '45 min', '60 min'])
  })

  it('edit: filled in, an odd duration stays; saved in the list, toast, focus back', async () => {
    const sent = vi.fn(ok({ service: { ...FACIAL, name: 'Gold facial' } }))
    await openServices({ 'PATCH /owner/services/fac': sent })
    await press(/^Edit Facial/)
    expect([value('Service name'), value('Category'), value('Duration'), value('Price')]).toEqual(['Facial', 'Skin', '20', '900.50'])
    type('Service name', 'Gold facial')
    await press('Save service')
    expect(sent.mock.calls).toEqual([[{ name: 'Gold facial', category: 'Skin', durationMin: 20, pricePaise: 90050, isActive: true }]])
    expect(toast()).toBe('Gold facial saved')
    await waitFor(() => expect(document.activeElement.getAttribute('aria-label')).toBe('Edit Gold facial, 20 minutes, rupees 900.50'))
  })

  it("the server's own checks are shown at the fields; other errors in a banner, nothing is lost", async () => {
    await openServices({ [CHANGE]: [refuse(400, 'VALIDATION_ERROR', 'No', { fields: ['pricePaise'] }), offline] })
    await press(/^Edit Haircut/)
    await press('Save service')
    expect(errors()).toEqual(['Enter a price in ₹, e.g. 500'])
    await press('Save service')
    expect(screen.getByRole('alert').textContent).toContain('Could not save the service')
    expect(document.activeElement.textContent).toBe('Could not save the service')
    expect(value('Service name')).toBe('Haircut')
  })

  it('closing with changes asks once, without changes not at all; not while saving', async () => {
    await openServices({ [CHANGE]: never })
    const esc = () => act(async () => { const d = screen.getByRole('dialog'); if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close() })
    await press(/^Edit Haircut/)
    await esc()
    expect(screen.queryByRole('dialog')).toBeNull()
    await press(/^Edit Haircut/)
    type('Service name', 'Cut')
    await esc()
    expect(document.activeElement.textContent).toBe('Your changes are not saved')
    await press('Cancel')
    expect(screen.queryByRole('dialog')).toBeNull()
    await press(/^Edit Haircut/)
    await press('Save service')
    await esc()
    await esc()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
