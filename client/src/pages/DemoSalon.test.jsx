// The demo salon: the banner on every page of it, and what is switched off, with the reason.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSalonCache } from '../lib/salon.js'
import { answerOwner, fakeClock, meData, openOwner, salonData as ownSalon, setWide, tap } from '../test/owner.jsx'
import { HAIRCUT, answerAll, dayData, ok, openPage, refuse, salonData } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => { setWide(false); fakeClock(); clearSalonCache(); localStorage.clear(); sessionStorage.clear() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const TEXT = "Demo salonDon't enter real details. Everything resets every night."
const banners = () => screen.queryAllByText('Demo salon').map((t) => t.parentElement.textContent)
/** The banner comes before everything else below the header. */
const isFirst = () => {
  const banner = screen.getByText('Demo salon').closest('[role=status]')
  return banner.parentElement.firstElementChild === banner
}
const WHEN = `services=${HAIRCUT}&staff=any&date=2026-12-14&time=10:30`

describe('for customers', () => {
  const PAGES = [['C2', ''], ['C3', '/book'], ['C4', `/book?services=${HAIRCUT}&staff=any&step=stylist`], ['C5', `/book?services=${HAIRCUT}&staff=any&step=time`], ['C7', `/book?${WHEN}&step=confirm`]]
  it.each(PAGES)('%s starts with the banner', async (_, path) => {
    answerAll({ salon: ok(salonData({ isDemo: true })) })
    await openPage(`/s/glow-studio${path}`)
    await screen.findByText('Demo salon')
    expect(banners()).toEqual([TEXT])
    expect(isFirst()).toBe(true)
    expect(screen.queryByRole('button', { name: /close|dismiss/i })).toBeNull()
  })
  it.each(PAGES)('%s of any other salon has none', async (_, path) => {
    answerAll()
    await openPage(`/s/glow-studio${path}`)
    await screen.findByRole('heading', { level: 1 })
    expect(banners()).toEqual([])
  })

  it('C7 says that no email is sent, and does not send the address', async () => {
    const book = vi.fn(() => refuse(400, 'VALIDATION_ERROR')())
    answerAll({ salon: ok(salonData({ isDemo: true, paymentProvider: 'demo' })), book, day: ok(dayData()) })
    await openPage(`/s/glow-studio/book?${WHEN}&step=confirm`)
    expect(await screen.findByText('The demo salon sends no emails')).toBeTruthy()
    await screen.findByRole('button', { name: /^Pay ₹/ })
    const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    type('Name', 'Asha'); type('Mobile number', '98765 43210'); type('Email (optional)', 'asha@example.com')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Pay ₹/ })) })
    await waitFor(() => expect(book).toHaveBeenCalled())
    expect(book.mock.calls[0][1].customer).toEqual({ name: 'Asha', phone: '+919876543210' })
  })
})

describe('for the owner', () => {
  const answers = {
    'GET /auth/me': ok(meData({ isDemo: true })), 'GET /owner/salon': ok(ownSalon()), 'GET /owner/services': ok({ services: [] }), 'GET /owner/staff': ok({ staff: [] }),
    'GET /owner/bookings?from=2026-12-14&page=1': ok({ bookings: [], total: 0, hasAny: true }), 'GET /owner/bookings?from=2026-12-14&to=2026-12-14&page=1': ok({ bookings: [], total: 0, hasAny: true }),
  }
  it.each(['', '/bookings', '/services', '/staff', '/share', '/settings', '/setup?step=1'].flatMap((p) => [[p, false], [p, true]]))('/owner%s starts with the banner (wide: %s)', async (path, wide) => {
    setWide(wide)
    answerOwner(answers)
    await openOwner(`/owner${path}`)
    await screen.findByText('Demo salon')
    expect(banners()).toEqual([TEXT])
    expect(isFirst()).toBe(true)
  })

  it('settings: details, hours and closed dates are only shown, with the reason; the rules can be changed', async () => {
    answerOwner(answers)
    await openOwner('/owner/settings')
    await screen.findByText('Everybody shares the demo salon, so its details, opening hours and closed dates cannot be changed.')
    for (const name of [/^Salon details/, /^Opening hours/, /^Closed dates/]) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByText('Opening hours')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Free cancellation/ })).toBeTruthy()
  })

  it.each([['the settings', '/owner/settings', false], ['the phone menu', '/owner', false], ['the sidebar', '/owner', true]])('%s: "Log out everywhere" is off and says why', async (_, path, wide) => {
    setWide(wide)
    const fetch = answerOwner(answers)
    await openOwner(path)
    await screen.findByText('Demo salon')
    if (path === '/owner' && !wide) await tap('Account menu')
    const all = await screen.findByRole('button', { name: 'Log out everywhere' })
    expect(all.getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(all.getAttribute('aria-describedby'))
    expect(why.textContent).toBe('Everybody shares the demo salon, so “Log out everywhere” is switched off.')
    expect(why.classList.contains('sr-only')).toBe(false)
    await act(async () => { fireEvent.click(all) })
    expect(fetch.count('POST /auth/logout?all=true')).toBe(0)
    expect(within(all.parentElement).getByRole('button', { name: 'Log out' }).getAttribute('aria-disabled')).toBeNull()
  })
})
