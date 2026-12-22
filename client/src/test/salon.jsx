// A fake API for page tests: the Glow Studio answer as in docs/08, and the real routes around it.
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { routes } from '../routes.jsx'

export const HAIRCUT = 'a1', COLOUR = 'a2', BEARD = 'b1', KERATIN = 'b2'
export const salonData = (over = {}) => ({
  salon: {
    name: 'Glow Studio', slug: 'glow-studio', address: { line: '12 CG Road', area: 'Navrangpura', city: 'Ahmedabad' },
    phone: '+919800000000', timezone: 'Asia/Kolkata', openNow: { isOpen: true, label: 'Open now · Closes 9 pm' }, settings: {}, photos: [], ...over,
  },
  categories: [
    { name: 'Hair', services: [
      { id: HAIRCUT, name: 'Haircut', durationMin: 45, pricePaise: 50000, staffNames: ['Shreya', 'Ravi'] },
      { id: COLOUR, name: 'Hair colour', durationMin: 60, pricePaise: 150000, staffNames: ['Shreya'] },
    ] },
    { name: 'Grooming', services: [
      { id: BEARD, name: 'Beard trim', durationMin: 15, pricePaise: 15000, staffNames: ['Ravi'] },
      { id: KERATIN, name: 'Keratin', durationMin: 90, pricePaise: 350000, staffNames: [] },
    ] },
  ],
  staff: [],
})

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
export const ok = (data = salonData()) => () => Promise.resolve(json(data))
export const missing = () => Promise.resolve(json({ error: { code: 'NOT_FOUND', message: 'Salon not found', details: {} } }, 404))
export const offline = () => Promise.reject(new TypeError('Failed to fetch'))
export const never = () => new Promise(() => {})

/** Answers in order; the last one repeats. Returns the mock, to count the requests. */
export function answer(...answers) {
  const f = vi.fn(() => (answers.length > 1 ? answers.shift() : answers[0])())
  vi.stubGlobal('fetch', f)
  return f
}

export async function openPage(...paths) {
  const router = createMemoryRouter(routes, { initialEntries: paths })
  await act(async () => { render(<RouterProvider router={router} />) })
  return router
}
