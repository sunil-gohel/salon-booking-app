import { render, screen } from '@testing-library/react'
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from './routes.jsx'
import { ToastProvider } from './components/Toast.jsx'
import { answerOwner, loggedOut, salonData } from './test/owner.jsx'
import { answer, manageData, ok } from './test/salon.jsx'

vi.mock('socket.io-client', () => import('./test/owner.jsx'))

afterEach(() => vi.unstubAllGlobals())

const open = async (path) => {
  if (path.startsWith('/owner')) answerOwner(/login|signup|password/.test(path) ? { 'GET /auth/me': loggedOut } : { 'GET /owner/services': ok({ services: [] }), 'GET /owner/staff': ok({ staff: [] }), 'GET /owner/salon': ok(salonData()) })
  else answer(path.startsWith('/m/') ? ok(manageData()) : ok())
  render(<ToastProvider><RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} /></ToastProvider>)
  return (await screen.findByRole('heading', { level: 1 })).textContent
}

describe('routes', () => {
  it.each([
    ['/s/glow-studio', 'Glow Studio'],
    ['/s/glow-studio/book', 'Choose services'],
    ['/m/some.token', 'Your booking'],
    ['/owner/login', 'Welcome back'],
    ['/owner/signup', 'Get your salon online'],
    ['/owner/forgot-password', 'Forgot your password?'],
    ['/owner/reset-password', 'Choose a new password'],
    ['/owner/services', 'Services'],
    ['/owner/staff', 'Staff'],
    ['/owner/settings', 'Settings'],
    ['/owner/share', 'Share your link'],
    ['/owner/setup', 'Set up your salon'],
    ['/', 'Online booking for small salons'],
    ['/nothing/here', 'Page not found'],
  ])('%s → %s', async (path, heading) => {
    expect(await open(path)).toBe(heading)
  })

  it('/owner → Today, with the date', async () => {
    expect(await open('/owner')).toMatch(/^Today · /)
  })

  it('slug and token reach the page as params', () => {
    expect(matchRoutes(routes, '/s/glow-studio/book').at(-1).params).toEqual({ slug: 'glow-studio' })
    expect(matchRoutes(routes, '/m/abc.def').at(-1).params).toEqual({ token: 'abc.def' })
  })
})
