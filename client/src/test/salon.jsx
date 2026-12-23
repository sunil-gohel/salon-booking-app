// A fake API for page tests: the Glow Studio answer as in docs/08, and the real routes around it.
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { routes } from '../routes.jsx'

export const HAIRCUT = 'a1', COLOUR = 'a2', BEARD = 'b1', KERATIN = 'b2'
export const salonData = (over = {}) => ({
  salon: {
    name: 'Glow Studio', slug: 'glow-studio', address: { line: '12 CG Road', area: 'Navrangpura', city: 'Ahmedabad' },
    phone: '+919800000000', timezone: 'Asia/Kolkata', openNow: { isOpen: true, label: 'Open now · Closes 9:00 pm' }, settings: { bookingWindowDays: 14, cancellationHours: 2, advance: { enabled: true, amountPaise: 20000 }, payAtSalonAllowed: true }, photos: [], ...over,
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
  staff: [
    { id: 'shreya', name: 'Shreya', role: 'Senior stylist', serviceIds: [HAIRCUT, COLOUR] },
    { id: 'ravi', name: 'Ravi', role: 'Stylist', serviceIds: [HAIRCUT, BEARD] },
  ],
})

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
export const ok = (data = salonData()) => () => Promise.resolve(json(data))
export const missing = () => Promise.resolve(json({ error: { code: 'NOT_FOUND', message: 'Salon not found', details: {} } }, 404))
export const refuse = (status, code, message = 'No', details = {}) => () => Promise.resolve(json({ error: { code, message, details } }, status))
export const offline = () => Promise.reject(new TypeError('Failed to fetch'))
export const never = () => new Promise(() => {})

/** Answers in order; the last one repeats. Returns the mock, to count the requests. */
export function answer(...answers) {
  const f = vi.fn(() => (answers.length > 1 ? answers.shift() : answers[0])())
  vi.stubGlobal('fetch', f)
  return f
}

/** GET /salons/:slug/availability/next: 10:30 am today with Shreya, tomorrow 12 pm with Ravi. */
const slot = (date, utc, staffId, staffName) => ({ date, start: `${date}T${utc}:00.000Z`, staffId, staffName })
export const SHREYA_TODAY = slot('2026-12-14', '05:00', 'shreya', 'Shreya')
export const RAVI_TOMORROW = slot('2026-12-15', '06:30', 'ravi', 'Ravi')
export const nextData = (over = {}) => ({
  today: '2026-12-14', any: SHREYA_TODAY, staff: [{ staffId: 'shreya', next: SHREYA_TODAY }, { staffId: 'ravi', next: RAVI_TOMORROW }], ...over,
})

/** Answers by address. Each one gets the query; an array answers in order, the last one repeats. */
export function answerAll({ salon = ok(), next = ok(nextData()), days = ok(daysData()), day = (q) => ok(dayData({ date: q.get('date') }))(), book, manage, demoPay } = {}) {
  const f = vi.fn((url, { body, method, headers } = {}) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost')
    const a = pathname.endsWith('/next') ? next : pathname.endsWith('/days') ? days : pathname.endsWith('/availability') ? day
      : pathname.includes('/manage/') ? manage : pathname.endsWith('/demo/complete') ? demoPay : pathname.endsWith('/bookings') ? book : salon
    return (Array.isArray(a) ? (a.length > 1 ? a.shift() : a[0]) : a)(searchParams, body && JSON.parse(body), method, headers)
  })
  vi.stubGlobal('fetch', f)
  return f
}
export const answerBoth = (salon, ...next) => answerAll({ salon, next })

/** GET …/availability/days: Mon 14 and Thu 17 open, Tue 15 closed, Wed 16 full. */
export const daysData = (over = {}) => ({
  totalMin: 105,
  days: [['14', 'open', 5], ['15', 'closed', 0], ['16', 'full', 0], ['17', 'open', 1]]
    .map(([d, status, free]) => ({ date: `2026-12-${d}`, status: over[d] ?? status, free: over[d] && over[d] !== 'open' ? 0 : free })),
})

/** GET …/availability for one day; India is UTC+5:30. */
const slotAt = (date, time, [staffId, staffName] = ['shreya', 'Shreya']) => ({ time, start: new Date(`${date}T${time}:00+05:30`).toISOString(), staffId, staffName })
export function dayData({ date = '2026-12-14', times = ['10:30', '11:15', '12:30', '14:00', '17:00'], ...over } = {}) {
  const slots = times.map((t) => slotAt(date, t, t === '14:00' ? ['ravi', 'Ravi'] : undefined))
  const group = (name, from, to) => ({ name, slots: slots.filter((s) => s.time >= from && s.time < to) })
  return {
    date, status: times.length ? 'open' : 'full', totalMin: 105, totalPaise: 200000,
    groups: [group('Morning', '00', '12'), group('Afternoon', '12', '17'), group('Evening', '17', '24')], ...over,
  }
}

export async function openPage(...paths) {
  const router = createMemoryRouter(routes, { initialEntries: paths })
  await act(async () => { render(<RouterProvider router={router} />) })
  return router
}

/** GET /manage/:token. `minutes` = what is left of the hold. */
export function manageData({ status = 'booked', minutes = 9.7, can = {}, payment = {}, ...over } = {}) {
  const now = Date.now()
  return {
    booking: {
      id: 'x1', status, staffId: 'shreya', staffName: 'Shreya', serviceIds: [HAIRCUT, COLOUR], customer: { name: 'Priya Shah' },
      items: [{ name: 'Haircut', durationMin: 45, pricePaise: 50000 }, { name: 'Hair colour', durationMin: 60, pricePaise: 150000 }],
      start: '2026-12-14T05:00:00.000Z', end: '2026-12-14T06:45:00.000Z', totalPaise: 200000,
      payment: { mode: 'at_salon', paidPaise: 0, dueAtSalonPaise: 200000, ...payment },
      ...(status === 'held' && { holdExpiresAt: new Date(now + minutes * 60_000).toISOString() }),
    },
    salon: { name: 'Glow Studio', slug: 'glow-studio', phone: '+919800000000', address: { line: '12 CG Road', area: 'Navrangpura', city: 'Ahmedabad' }, timezone: 'Asia/Kolkata', cancellationHours: 2 },
    can: { payAtSalon: status === 'held', confirm: status === 'booked', cancel: status === 'booked', rebook: false, refund: false, ...can },
    cancelCutoff: '2026-12-14T03:00:00.000Z', confirmedByCustomer: false, now: new Date(now).toISOString(), ...over,
  }
}
