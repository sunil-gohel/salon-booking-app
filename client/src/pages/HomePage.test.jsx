// C1 · Home
import { existsSync, readFileSync, statSync } from 'node:fs'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, fakeClock, meData, openOwner, pass, setWide } from '../test/owner.jsx'
import { never, offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => { setWide(false); fakeClock() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const LOGIN = 'POST /auth/demo'
const demo = () => screen.getByRole('button', { name: /Open the owner dashboard|Opening the dashboard…/ })
async function open(answer) {
  const fetch = answerOwner({ [LOGIN]: answer })
  const router = await openOwner('/')
  await screen.findByRole('heading', { level: 1 }) // the page is loaded lazily
  return { fetch, router }
}
const click = () => act(async () => { fireEvent.click(demo()) })
const slow = () => screen.queryByText('Waking up the server')

it('the words, both ways in, and where the links lead', async () => {
  const { fetch } = await open(never)
  expect(screen.getAllByRole('heading').map((h) => `${h.tagName} ${h.textContent}`)).toEqual([
    'H1 Online booking for small salons',
    'H2 Try it in 3 steps', 'H3 Book a visit', 'H3 Open the dashboard', 'H3 Find your booking',
    'H2 What it does', 'H3 No double bookings', 'H3 One link, no login', 'H3 Live for the owner', 'H3 Made for walk-ins too',
    'H2 Run a salon?',
  ])
  expect(screen.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
    ['SalonBook', '/'], ['Log in', '/owner/login'], ['Book as a customer', '/s/glow-unisex'], ['Create your salon', '/owner/signup'],
    ['GitHub (opens in a new tab)', 'https://github.com/sunil-gohel/salon-booking-app'], ['LinkedIn (opens in a new tab)', 'https://www.linkedin.com/in/sunil-gohel-9949ba147/'],
  ])
  expect(fetch).not.toHaveBeenCalled() // nothing is loaded, so nothing waits for a sleeping server
  expect(document.body.textContent).not.toMatch(/password/i)
})

it('pictures: size, alt text and small files that exist', async () => {
  await open(never)
  const images = [...document.querySelectorAll('main img, main source')]
  expect(images).toHaveLength(3)
  for (const image of images) {
    expect([image.getAttribute('width'), image.getAttribute('height')].every((n) => Number(n) > 0)).toBe(true)
    if (image.tagName === 'IMG') expect(image.alt.length).toBeGreaterThan(20)
    for (const file of `${image.getAttribute('srcset')}`.split(', ').map((s) => s.split(' ')[0])) {
      expect(file).toMatch(/\.webp$/)
      expect([file, statSync(`public${file}`).size < 80_000]).toEqual([file, true])
    }
  }
})

describe('"Open the owner dashboard"', () => {
  it('logs in without a password and goes to Today', async () => {
    const { fetch, router } = await open(ok(meData({ isDemo: true })))
    await click()
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner'))
    expect(fetch.mock.calls.find(([url]) => url === '/api/auth/demo')[1].body).toBeUndefined()
  })

  it('two quick taps are one login', async () => {
    const { fetch } = await open(never)
    await act(async () => { fireEvent.click(demo()); fireEvent.click(demo()) })
    expect(fetch.count(LOGIN)).toBe(1)
  })

  it('says that the server wakes up only after 3 seconds without an answer', async () => {
    let answer
    const { router } = await open(() => new Promise((r) => { answer = r }))
    await click()
    expect(demo().getAttribute('aria-busy')).toBe('true')
    await pass(2900)
    expect(slow()).toBeNull()
    await pass(200)
    expect(slow().closest('[role=status]').textContent).toBe('Waking up the serverIt sleeps when nobody is here. This can take a minute.')
    await act(async () => { answer(await ok(meData())()) })
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner'))
  })

  it('fails after a long wait: only the error stays', async () => {
    let answer
    await open(() => new Promise((_, no) => { answer = no }))
    await click()
    await pass(3100)
    expect(slow()).toBeTruthy()
    await act(async () => { answer(new TypeError('Failed to fetch')) })
    await screen.findByText('Could not open the demo')
    expect(slow()).toBeNull()
  })

  it.each([
    ['no internet', offline, 'Check your internet and try again.'],
    ['switched off', refuse(404, 'NOT_FOUND', 'No such endpoint'), 'Check your internet and try again.'],
    ['too many tries', refuse(429, 'RATE_LIMITED', 'Too many tries. Please wait a few minutes.'), 'Too many tries. Please wait a few minutes.'],
  ])('did not open (%s): the message is above the buttons and has the focus; the same button tries again', async (_, failure, message) => {
    const { router } = await open([failure, ok(meData())])
    await click()
    const title = await screen.findByText('Could not open the demo')
    expect(document.activeElement).toBe(title)
    const banner = title.closest('[role=alert]')
    expect(banner.textContent).toBe(`Could not open the demo${message}`)
    expect(banner.nextElementSibling.textContent).toBe('Book as a customer')
    expect(slow()).toBeNull()
    await click()
    await waitFor(() => expect(router.state.location.pathname).toBe('/owner'))
  })
})

it('the card for shared links: title, text and a picture that exists', () => {
  const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
  const meta = (name) => page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content
  expect(page.title).toBe('SalonBook · Online booking for small salons')
  for (const name of ['description', 'og:title', 'og:description', 'og:image:alt']) expect([name, meta(name)?.length > 20]).toEqual([name, true])
  expect(meta('og:image')).toBe('__SITE_URL__/og.jpg') // vite.config.js puts the address in
  expect(existsSync('public/og.jpg')).toBe(true)
  expect(meta('twitter:card')).toBe('summary_large_image')
})
