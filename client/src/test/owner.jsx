// A fake API and a fake socket for the owner pages. In the test file:
//   vi.mock('socket.io-client', () => import('../test/owner.jsx'))
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { ToastProvider } from '../components/Toast.jsx'
import { routes } from '../routes.jsx'
import { ok, refuse } from './salon.jsx'

export const NOW = '2026-12-14T05:10:00.000Z' // 10:40 am in India, Mon 14 Dec

export const meData = (salon = {}) => ({
  owner: { id: 'o1', name: 'Meera Patel', email: 'meera@example.com' },
  salon: { id: 's1', name: 'Glow Studio', slug: 'glow-studio', isLive: true, timezone: 'Asia/Kolkata', area: 'Satellite', city: 'Ahmedabad', ...salon },
})
export const card = (id, customer, time, end, status = 'booked', over = {}) => ({
  id, customer, time, end, status, serviceLabel: 'Haircut + 1', source: 'online', paidPaise: 20000, dueAtSalonPaise: 141900, ...(status === 'waiting' && { waitingSince: '10:28' }), ...over,
})
export const PRIYA = card('priya', 'Priya Shah', '10:30', '12:15', 'waiting')
export const ANJALI = card('anjali', 'Anjali M.', '10:00', '10:45', 'in_chair', { paidPaise: 50000, dueAtSalonPaise: 0 })
export const MEERA = card('meera', 'Meera K.', '13:00', '13:45', 'booked', { paidPaise: 0, dueAtSalonPaise: 90000 })
export const RAHUL = card('rahul', 'Rahul D.', '09:30', '10:00', 'completed', { paidPaise: 0, dueAtSalonPaise: 20000 })
export function todayData({ shreya = [PRIYA, MEERA], ravi = [RAHUL, ANJALI], refunds = [], date = '2026-12-14', takenPaise = 648000 } = {}) {
  const person = (id, name, role, breaks, bookings) => ({ id, name, role, isActive: true, breaks, bookings })
  const n = shreya.length + ravi.length
  return {
    date, refunds,
    stats: { booked: n, inChair: 1, waiting: 1, toCheckOut: 0, takenPaise, refundsNeedingAttention: refunds.length },
    staff: [person('shreya', 'Shreya', 'Hair & colour', [], shreya), person('ravi', 'Ravi', 'Hair & beard', [{ start: '14:00', end: '15:00' }], ravi)],
  }
}
export const detail = (c, over = {}) => ({
  booking: {
    ...c, customer: { name: c.customer, phone: '+919825012345' }, date: '2026-12-14', staffId: 'shreya', staffName: 'Shreya', totalPaise: 161900,
    items: [{ name: 'Haircut', durationMin: 45, pricePaise: 71900 }, { name: 'Hair spa', durationMin: 60, pricePaise: 90000 }],
    payment: { mode: 'advance', paidPaise: c.paidPaise, dueAtSalonPaise: c.dueAtSalonPaise }, visitCount: 2,
    allowedActions: { booked: ['waiting', 'in_chair', 'move', 'cancel'], waiting: ['in_chair', 'move', 'cancel'], in_chair: ['completed'] }[c.status] ?? [], ...over,
  },
})
export const loggedOut = refuse(401, 'UNAUTHENTICATED', 'Please log in again')
export const done = () => Promise.resolve(new Response(null, { status: 204 }))

/** Answers by "METHOD /path"; an array answers in order, the last one repeats. */
export function answerOwner(over = {}) {
  const answers = {
    'GET /auth/me': ok(meData()), 'GET /auth/socket-token': ok({ token: 't1', expiresIn: 60 }), 'POST /auth/refresh': loggedOut,
    'GET /owner/salon': ok({ setupGaps: [] }), 'GET /owner/today': ok(todayData()), ...over,
  }
  const f = vi.fn((url, { method = 'GET', body } = {}) => {
    const key = `${method} ${url.replace(/^\/api/, '')}`
    const a = answers[key]
    if (!a) throw new Error(`No answer for ${key}`)
    return (Array.isArray(a) ? (a.length > 1 ? a.shift() : a[0]) : a)(body && JSON.parse(body))
  })
  vi.stubGlobal('fetch', f)
  f.count = (key) => f.mock.calls.filter(([url, { method = 'GET' } = {}]) => `${method} ${url.replace(/^\/api/, '')}` === key).length
  return f
}

export const socket = {
  handlers: {}, connected: false, active: true, options: null,
  on(name, f) { this.handlers[name] = f },
  off() { this.handlers = {} },
  connect: vi.fn(),
  disconnect: vi.fn(),
  /** What the server or the network does. */
  emit(name, payload) { this.connected = name === 'connect' || (name === 'disconnect' || name === 'connect_error' ? false : this.connected); return act(async () => { this.handlers[name]?.(payload) }) },
}
export const io = vi.fn((url, options) => { Object.assign(socket, { options, connected: false, active: true, handlers: {} }); return socket })

export const setWide = (wide) => vi.stubGlobal('matchMedia', () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }))

export async function openOwner(path = '/owner') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  await act(async () => { render(<ToastProvider><RouterProvider router={router} /></ToastProvider>) })
  return router
}
