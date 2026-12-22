import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSalonCache } from '../lib/salon.js'
import { answerBoth, BEARD, COLOUR, HAIRCUT, never, nextData, offline, ok, openPage, salonData, SHREYA_TODAY } from '../test/salon.jsx'

beforeEach(clearSalonCache)
afterEach(() => vi.unstubAllGlobals())

const url = (ids, more = '') => `/s/glow-studio/book?services=${ids.join(',')}${more}&step=stylist`
const radio = (name) => screen.getByRole('radio', { name: new RegExp(`^${name}`) })
const line = (name) => radio(name).closest('label').querySelector('[data-description]')?.textContent.replaceAll('\u00a0', ' ')
const next = () => screen.getByRole('button', { name: 'Continue' })
const search = (r) => r.state.location.search
async function open(path, salon = ok(), ...nexts) {
  const f = answerBoth(salon, ...(nexts.length ? nexts : [ok(nextData())]))
  const r = await openPage(path)
  await screen.findByRole('heading', { name: 'Choose a stylist' })
  if (nexts[0] !== never && nexts[0] !== offline) await screen.findByRole('radiogroup')
  return Object.assign(r, { f })
}
const withStaff = (staff) => ok({ ...salonData(), staff })

describe('C4 choose a stylist', () => {
  it('step 2 of 4; "Any" is first and selected, and names who and when', async () => {
    await open(url([HAIRCUT]))
    expect(screen.getByText('Step 2 of 4')).toBeTruthy()
    expect(screen.getByText('Glow Studio · Navrangpura')).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: 'Stylist' })).toBeTruthy()
    expect(screen.getAllByRole('radio')[0]).toBe(radio('Any available stylist'))
    expect(radio('Any available stylist').checked).toBe(true)
    await waitFor(() => expect(line('Any')).toBe('Earliest: Today, 10:30 am · Shreya'))
    expect(radio('Any').closest('label').textContent).toContain('10:30\u00a0am') // never split over two lines
    expect(screen.getByText('Or pick a stylist')).toBeTruthy()
    expect(screen.getByText('1 service · 45 min')).toBeTruthy()
    expect(screen.getByText('₹500')).toBeTruthy()
  })

  it('every stylist shows the next free time, from one request with exactly these services', async () => {
    const { f } = await open(url([HAIRCUT]))
    await waitFor(() => expect(line('Shreya')).toBe('Next free: Today, 10:30 am'))
    expect(line('Ravi')).toBe('Next free: Tomorrow, 12:00 pm')
    expect(f.mock.calls.map(([u]) => u)).toEqual(['/api/salons/glow-studio', `/api/salons/glow-studio/availability/next?serviceIds=${HAIRCUT}`])
  })

  it('who cannot do every service stays visible with the reason, and the helper says how to fix it', async () => {
    const r = await open(url([HAIRCUT, COLOUR]), ok(), ok(nextData({ staff: [{ staffId: 'shreya', next: SHREYA_TODAY }] })))
    expect(line('Ravi')).toBe("Doesn't do Hair colour")
    expect(radio('Ravi').getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Only stylists who can do all your services can be picked. To book Ravi, go back and remove Hair colour.')).toBeTruthy()
    fireEvent.click(radio('Ravi'))
    expect(radio('Any').checked).toBe(true)
    expect(search(r)).not.toContain('staff')
  })

  it('the helper names the stylist who is closest, and nobody who does none of it', async () => {
    const staff = [
      { id: 'neha', name: 'Neha', serviceIds: [] },
      { id: 'asha', name: 'Asha', serviceIds: [BEARD] },
      { id: 'shreya', name: 'Shreya', serviceIds: [HAIRCUT, COLOUR, BEARD] },
      { id: 'ravi', name: 'Ravi', serviceIds: [HAIRCUT, BEARD] },
    ]
    await open(url([HAIRCUT, COLOUR, BEARD]), withStaff(staff))
    expect(line('Neha')).toBe("Doesn't do Haircut, Hair colour or Beard trim")
    expect(line('Asha')).toBe("Doesn't do Haircut or Hair colour")
    expect(screen.getByText(/To book Ravi, go back and remove Hair colour\./)).toBeTruthy()
  })

  it('only stylists who do none of it are blocked: no advice to remove everything', async () => {
    await open(url([COLOUR]))
    expect(screen.getByText('Only stylists who can do all your services can be picked.')).toBeTruthy()
  })

  it('everybody can do it: no helper', async () => {
    await open(url([HAIRCUT]))
    expect(screen.queryByText(/Only stylists who/)).toBeNull()
  })

  it('no free time in the booking window: disabled, with the length of this salon\'s window', async () => {
    const data = salonData({ settings: { bookingWindowDays: 7 } })
    await open(url([HAIRCUT]), ok(data), ok(nextData({ staff: [{ staffId: 'shreya', next: SHREYA_TODAY }, { staffId: 'ravi', next: null }] })))
    await waitFor(() => expect(line('Ravi')).toBe('No free time in the next 7 days'))
    expect(radio('Ravi').getAttribute('aria-disabled')).toBe('true')
    expect(radio('Shreya').getAttribute('aria-disabled')).toBeNull()
  })

  it('the choice lives in the URL, and goes on to the time and back', async () => {
    const r = await open(url([HAIRCUT]))
    const services = `?services=${HAIRCUT}`
    fireEvent.click(radio('Ravi'))
    await waitFor(() => expect(radio('Ravi').checked).toBe(true))
    expect(search(r)).toBe(`${services}&staff=ravi&step=stylist`)
    fireEvent.click(radio('Shreya'))
    await waitFor(() => expect(radio('Shreya').checked).toBe(true))
    fireEvent.click(next())
    expect(await screen.findByRole('heading', { name: 'Pick date & time' })).toBeTruthy()
    expect(search(r)).toBe(`${services}&staff=shreya&step=time`)
    await act(() => r.navigate(-1))
    expect(radio('Shreya').checked).toBe(true)
    fireEvent.click(radio('Any'))
    await waitFor(() => expect(search(r)).toBe(`${services}&staff=any&step=stylist`))
  })

  it('trying several stylists adds nothing to the history: one "back" leaves the page', async () => {
    answerBoth(ok(), ok(nextData()))
    const r = await openPage('/s/glow-studio', url([HAIRCUT]))
    await screen.findByRole('heading', { name: 'Choose a stylist' })
    for (const name of ['Ravi', 'Shreya']) {
      fireEvent.click(radio(name))
      await waitFor(() => expect(radio(name).checked).toBe(true))
    }
    await act(() => r.navigate(-1))
    expect(r.state.location.pathname).toBe('/s/glow-studio')
  })

  it('back to the services keeps the services and the stylist', async () => {
    const r = await open(url([HAIRCUT], '&staff=ravi'))
    fireEvent.click(screen.getByRole('button', { name: 'Back to services' }))
    await screen.findByRole('heading', { name: 'Choose services' })
    expect(screen.getByRole('checkbox', { name: /^Haircut/ }).checked).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /^Beard trim/ }))
    await waitFor(() => expect(search(r)).toBe(`?services=${HAIRCUT},${BEARD}&staff=ravi`))
    fireEvent.click(next())
    await screen.findByRole('heading', { name: 'Choose a stylist' })
    expect(radio('Ravi').checked).toBe(true)
  })

  it.each([['unknown', 'x'], ['cannot do it', 'ravi']])('a link with a stylist who is %s falls back to "Any"', async (_, staff) => {
    const r = await open(url([COLOUR], `&staff=${staff}`))
    expect(radio('Any').checked).toBe(true)
    fireEvent.click(next())
    await waitFor(() => expect(search(r)).toBe(`?services=${COLOUR}&staff=any&step=time`))
  })

  it('while the times load: 4 grey cards, said in words, and Continue is off', async () => {
    const r = await open(url([COLOUR]), ok(), never)
    expect(document.querySelectorAll('[data-skeleton] > *')).toHaveLength(4)
    expect(screen.getByRole('status').textContent).toBe('Finding free times…')
    expect(screen.queryByRole('radio')).toBeNull()
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('1 service · 1h')).toBeTruthy()
    fireEvent.click(next())
    expect(search(r)).toContain('step=stylist')
  })

  it('slow for 3 seconds: the "Waking up" line of the other pages', async () => {
    await open(url([HAIRCUT]), ok(), never)
    vi.useFakeTimers()
    try {
      cleanup() // start again, now with a clock we control
      const r = await openPage(url([HAIRCUT]))
      await act(() => vi.advanceTimersByTimeAsync(2900))
      expect(screen.getByRole('status').textContent).toBe('Finding free times…')
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.getByRole('status').textContent).toContain("Waking up the salon's booking page…")
      expect(r).toBeTruthy()
    } finally { vi.useRealTimers() }
  })

  it('times do not load: it says so, Continue is off, and "Try again" asks only for the times', async () => {
    const r = await open(url([HAIRCUT], '&staff=ravi'), ok(), offline, ok(nextData()))
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't load free timesCheck your internet and try again. Your services are saved.")
    expect(screen.queryByRole('radio')).toBeNull()
    expect(next().getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('radiogroup')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(radio('Ravi').checked).toBe(true)
    expect(next().getAttribute('aria-disabled')).toBeNull()
    expect(r.f.mock.calls.filter(([u]) => !u.includes('/next'))).toHaveLength(1)
  })

  it('no stylist fits: nothing can be picked, Continue is off, and there are two ways out', async () => {
    const r = await open(url([COLOUR, BEARD]))
    expect(line('Any')).toBe('No stylist does all of these together')
    expect(screen.getAllByRole('radio').map((x) => [x.checked, x.getAttribute('aria-disabled')])).toEqual([[false, 'true'], [false, 'true'], [false, 'true']])
    expect(line('Shreya')).toBe("Doesn't do Beard trim")
    expect(screen.getByText('Book these as two visits')).toBeTruthy()
    expect(screen.queryByText(/Only stylists who/)).toBeNull()
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(r.f.mock.calls.filter(([u]) => u.includes('/next'))).toHaveLength(0) // nothing to ask
    expect(screen.getByRole('link', { name: 'Call salon' }).getAttribute('href')).toBe('tel:+919800000000')
    fireEvent.click(screen.getByRole('button', { name: 'Change services' }))
    await screen.findByRole('heading', { name: 'Choose services' })
    expect(screen.getAllByRole('checkbox').filter((c) => c.checked)).toHaveLength(2)
  })

  it('a salon without a phone: no call link and no promise of one', async () => {
    const data = salonData()
    delete data.salon.phone
    await open(url([COLOUR, BEARD]), ok(data))
    expect(screen.queryByRole('link', { name: 'Call salon' })).toBeNull()
    expect(screen.queryByText(/on a call/)).toBeNull()
  })

  it('everybody is full: the same layout, "Fully booked"', async () => {
    await open(url([HAIRCUT], '&staff=ravi'), ok(), ok(nextData({ any: null, staff: [{ staffId: 'shreya', next: null }, { staffId: 'ravi', next: null }] })))
    expect(line('Any')).toBe('No free time in the next 14 days')
    expect(screen.getAllByRole('radio').some((x) => x.checked)).toBe(false)
    expect(screen.getByText('Fully booked')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call salon' })).toBeTruthy()
    expect(next().getAttribute('aria-disabled')).toBe('true')
  })

  it('a new step puts the focus on its heading, so a screen reader says where you are; a fresh page does not', async () => {
    await open(url([HAIRCUT]))
    expect(document.activeElement).toBe(document.body)
    fireEvent.click(screen.getByRole('button', { name: 'Back to services' }))
    const h1 = await screen.findByRole('heading', { name: 'Choose services' })
    expect(document.activeElement).toBe(h1)
  })
})
