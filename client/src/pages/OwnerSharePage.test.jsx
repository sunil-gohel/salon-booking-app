// O10 · Share link
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { qrOf, whatsappUrl } from '../lib/share.js'
import { answerOwner, loggedOut, meData, openOwner, salonData, setWide, tap, toastText } from '../test/owner.jsx'
import { ok } from '../test/salon.jsx'

const LINK = 'http://localhost:5180/s/glow-studio', SHORT = 'localhost:5180/s/glow-studio'
const SHREYA = { id: 'shreya', name: 'Shreya', isActive: true, weeklyHours: [], serviceIds: [] }
vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => setWide(false))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function openShare(salon, gaps, over) {
  const fetch = answerOwner({ 'GET /owner/salon': ok(salonData(salon, gaps)), 'GET /owner/staff': ok({ staff: [] }), 'GET /owner/services': ok({ services: [] }), ...over })
  await openOwner('/owner/share')
  await screen.findByRole('heading', { level: 1, name: 'Share your link' })
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return fetch
}

describe('live', () => {
  it('link, QR code and WhatsApp; nobody outside is asked for the code', async () => {
    const fetch = await openShare()
    expect(screen.getByText(SHORT, { selector: 'main p' })).toBeTruthy()
    expect((await screen.findAllByRole('img', { name: `QR code for ${LINK}` })).length).toBeGreaterThan(0)
    expect([...document.querySelector('main').querySelectorAll('p:not(.sr-only), a, button')].map((x) => x.textContent).filter(Boolean)).toEqual([
      'Customers book from this link. No app, no login.', SHORT, 'Copy', 'Share on WhatsApp', 'Scan to book · Glow Studio', 'Print QR poster', 'Put the poster at your reception and add the link to your Instagram bio.',
    ])
    const whatsapp = screen.getByRole('link', { name: 'Share on WhatsApp' })
    expect([whatsapp.href, whatsapp.target, whatsapp.rel]).toEqual([`https://wa.me/?text=${encodeURIComponent(`Book your visit at Glow Studio: ${LINK}`)}`, '_blank', 'noopener noreferrer'])
    expect(fetch.mock.calls.every(([url]) => url.startsWith('/api/'))).toBe(true)
  })

  it('Copy says so; without a clipboard it says what to do', async () => {
    await openShare()
    const writeText = vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('no'))
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await tap('Copy link')
    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(toastText()).toBe('Link copied')
    await tap('Copy link')
    expect(toastText()).toMatch(/^Could not copy/)
  })

  it('the poster: only on paper, A4, next to the app; the button prints', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    await openShare({ name: 'Glow & Go' })
    fireEvent.click(await screen.findByRole('button', { name: 'Print QR poster' }))
    expect(print).toHaveBeenCalledTimes(1)
    const poster = document.querySelector('body > .print\\:block')
    expect(poster.classList.contains('hidden')).toBe(true)
    expect([...poster.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Glow & Go', 'Scan to book your visit', SHORT, 'Pick a service, a stylist and a time. No app needed.'])
    expect(poster.querySelector('svg path').getAttribute('d')).toBe((await qrOf(LINK)).path)
    expect(poster.querySelector('style').textContent).toMatch(/@media print .*size: A4.*#root \{ display: none/)
  })

  it('live with a gap: the warning, and the link stays', async () => {
    await openShare({}, ['openingHours'])
    expect(await screen.findByText("Customers can't book right now")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy()
  })
})

describe('not live yet', () => {
  const links = () => screen.getAllByRole('link').filter((l) => l.closest('main')).map((l) => [l.textContent, l.getAttribute('href')])
  it('what is missing, each with its step, and no link, QR code or WhatsApp', async () => {
    await openShare({ isLive: false }, ['services', 'staff'], { 'GET /owner/staff': ok({ staff: [SHREYA] }), 'GET /owner/services': ok({ services: [{ id: 'cut', isActive: false }] }) })
    expect(screen.getByText('Your booking page is not live yet').parentElement.textContent).toContain('Finish setup first, so customers do not open an empty page.')
    await screen.findByRole('link', { name: /^Add hours for Shreya/ })
    expect(links()).toEqual([
      ['Show a service onlineAll services are hidden right now', '/owner/setup?step=2'], ['Add hours for ShreyaWithout hours there are no free times', '/owner/setup?step=3'], ['Finish setup', '/owner/setup'],
    ])
    expect([screen.queryByRole('img'), screen.queryByText(SHORT), screen.queryByRole('button', { name: /Copy|Print/ })]).toEqual([null, null, null])
  })

  it('everything there: go live first', async () => {
    await openShare({ isLive: false }, [])
    expect(screen.getByText('Everything is ready. Go live, then share your link.')).toBeTruthy()
    await waitFor(() => expect(links()).toEqual([['Finish setup', '/owner/setup']]))
  })

  it('logged out meanwhile → login', async () => {
    await openShare({ isLive: false }, ['staff'], { 'GET /owner/staff': loggedOut, 'GET /auth/me': [ok(meData()), loggedOut] }).catch(() => {})
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back'))
  })
})

it('the QR code has a quiet zone of 4 and differs by link', async () => {
  const [a, b] = await Promise.all([qrOf(LINK), qrOf(`${LINK}-2`)])
  expect(a.path).toMatch(/^M4 4h1v1h-1z/)
  expect(a.path).not.toBe(b.path)
  expect(whatsappUrl('A&B', LINK)).toContain('A%26B')
})
