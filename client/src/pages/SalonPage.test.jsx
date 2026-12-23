import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSalonCache } from '../lib/salon.js'
import { answer, missing, never, offline, ok, openPage, salonData } from '../test/salon.jsx'

beforeAll(() => Promise.all([import('./SalonPage.jsx'), import('./BookPage.jsx')])) // lazy pages do not load under fake timers
beforeEach(clearSalonCache)
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const URL = '/s/glow-studio'

describe('C2 salon page', () => {
  it('name, open now, address, call, prices, and one way to book', async () => {
    const f = answer(ok())
    await openPage(URL)
    expect(await screen.findByRole('heading', { level: 1, name: 'Glow Studio' })).toBeTruthy()
    expect(f.mock.calls[0][0]).toBe('/api/salons/glow-studio')
    expect(screen.getByText('Open now · Closes 9:00 pm').className).toContain('text-status-success')
    expect(screen.getByText('12 CG Road, Navrangpura, Ahmedabad')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call Glow Studio' }).getAttribute('href')).toBe('tel:+919800000000')
    expect(screen.getByRole('link', { name: 'Book now' }).getAttribute('href')).toBe('/s/glow-studio/book')
    expect(screen.queryByRole('img')).toBeNull()
    const rows = within(screen.getByRole('list', { name: 'Services' })).getAllByRole('listitem')
    expect(rows).toHaveLength(3) // the wireframe shows three, the rest is one tap away
    expect(rows[0].textContent).toContain('Haircut')
    expect(rows[0].querySelector('[aria-hidden]').textContent).toBe('45 min')
    expect(within(rows[0]).getByText('₹500')).toBeTruthy()
    expect(within(rows[0]).getByText('45 minutes, rupees 500')).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Directions/ }).getAttribute('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Glow Studio, 12 CG Road, Navrangpura, Ahmedabad')}`)
    expect(screen.getByRole('link', { name: 'See all 4 services' }).getAttribute('href')).toBe('/s/glow-studio/book')
  })

  it('closed: not green; no phone: no call button; first photo only', async () => {
    answer(ok(salonData({ openNow: { isOpen: false, label: 'Closed now · Opens tomorrow 10:00 am' }, phone: undefined, photos: ['https://img.test/1.jpg', 'https://img.test/2.jpg'] })))
    await openPage(URL)
    expect((await screen.findByText('Closed now · Opens tomorrow 10:00 am')).className).not.toContain('text-status-success')
    expect(screen.queryByRole('link', { name: /Call/ })).toBeNull()
    expect(screen.getByRole('link', { name: /^Directions/ })).toBeTruthy()
    const photos = screen.getAllByRole('img')
    expect(photos.map((p) => p.getAttribute('src'))).toEqual(['https://img.test/1.jpg'])
    fireEvent.error(photos[0]) // dead link: no broken picture
    expect(screen.queryByRole('img')).toBeNull()
  })

  const good = async (settings) => {
    clearSalonCache()
    answer(ok(salonData({ settings: { bookingWindowDays: 14, cancellationHours: 2, advance: { enabled: true, amountPaise: 20000 }, payAtSalonAllowed: true, ...settings } })))
    await openPage(URL)
    const lines = within(await screen.findByRole('list', { name: 'Good to know' })).getAllByRole('listitem').map((li) => li.textContent)
    cleanup()
    return lines
  }
  it.each([
    [{}, ['Book in 4 steps. No app, no login.', 'Free cancellation until 2 hours before.', '₹200 advance now, or pay at the salon.']],
    [{ cancellationHours: 1, payAtSalonAllowed: false }, ['Book in 4 steps. No app, no login.', 'Free cancellation until 1 hour before.', '₹200 advance now, the rest at the salon.']],
    [{ cancellationHours: 0, advance: { enabled: false, amountPaise: 20000 } }, ['Book in 4 steps. No app, no login.', 'Free cancellation until your visit starts.', 'Pay online, or pay at the salon.']],
    [{ payAtSalonAllowed: false, advance: undefined }, ['Book in 4 steps. No app, no login.', 'Free cancellation until 2 hours before.', 'Pay online when you book.']],
  ])('"Good to know" follows the settings of the salon %#', async (settings, lines) => {
    expect(await good(settings)).toEqual(lines)
  })

  it('no address, no phone: no empty row of buttons', async () => {
    answer(ok(salonData({ address: undefined, phone: undefined })))
    await openPage(URL)
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('link', { name: /Directions|Call/ })).toBeNull()
  })

  it('no services: says so and offers the phone instead of booking', async () => {
    answer(ok({ ...salonData(), categories: [] }))
    await openPage(URL)
    expect(await screen.findByText('No services to book online yet')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call Glow Studio' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Book now' })).toBeNull()
    expect(screen.queryByText('Good to know')).toBeNull()
  })
})

// The same four states wrap C2 and C3.
describe.each([['C2', URL], ['C3', `${URL}/book`]])('%s while there is no salon to show', (_, url) => {
  it('loading: a skeleton, and after 3 seconds the friendly line about waking up', async () => {
    vi.useFakeTimers()
    answer(never)
    await openPage(url)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByRole('status').textContent).toBe('Loading…')
    expect(document.querySelector('[data-skeleton]')).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(2900))
    expect(screen.queryByText(/Waking up/)).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(200))
    expect(screen.getByRole('status').textContent).toBe("Waking up the salon's booking page… this can take up to a minute")
  })

  it('404: "Salon not found", without a retry', async () => {
    answer(missing)
    await openPage(url)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Salon not found')
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Go to SalonBook' }).getAttribute('href')).toBe('/')
  })

  it('no connection: banner, and Retry really asks again', async () => {
    const f = answer(offline, ok())
    await openPage(url)
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load the salonCheck your internet and try again.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/Glow Studio/)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(f).toHaveBeenCalledTimes(2)
  })
})
