import { render, screen } from '@testing-library/react'
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from './routes.jsx'
import { answer, manageData, ok } from './test/salon.jsx'

afterEach(() => vi.unstubAllGlobals())

const open = async (path) => {
  answer(path.startsWith('/m/') ? ok(manageData()) : ok())
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  return (await screen.findByRole('heading', { level: 1 })).textContent
}

describe('routes', () => {
  it.each([
    ['/s/glow-studio', 'Glow Studio'],
    ['/s/glow-studio/book', 'Choose services'],
    ['/m/some.token', 'Booking confirmed'],
    ['/owner/login', 'Log in'],
    ['/owner', 'Today'],
    ['/', 'Salon Booking'],
    ['/nothing/here', 'Page not found'],
  ])('%s → %s', async (path, heading) => {
    expect(await open(path)).toBe(heading)
  })

  it('slug and token reach the page as params', () => {
    expect(matchRoutes(routes, '/s/glow-studio/book').at(-1).params).toEqual({ slug: 'glow-studio' })
    expect(matchRoutes(routes, '/m/abc.def').at(-1).params).toEqual({ token: 'abc.def' })
  })
})
