import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSalonCache } from '../lib/salon.js'
import { answer, answerBoth, BEARD, COLOUR, HAIRCUT, KERATIN, nextData, ok, openPage, salonData } from '../test/salon.jsx'

beforeEach(clearSalonCache)
afterEach(() => vi.unstubAllGlobals())
const URL = '/s/glow-studio/book'
const box = (name) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) })
const next = () => screen.getByRole('button', { name: 'Continue' })
const search = (r) => r.state.location.search
const open = async (...paths) => { const r = await openPage(...paths); await screen.findByRole('heading', { name: 'Choose services' }); return r }

describe('C3 choose services', () => {
  it('step 1 of 4, services grouped by category', async () => {
    answer(ok())
    await open(URL)
    expect(screen.getByText('Glow Studio · Navrangpura')).toBeTruthy()
    expect(screen.getByText('Step 1 of 4')).toBeTruthy()
    const names = (group) => within(screen.getByRole('group', { name: group })).getAllByRole('checkbox').length
    expect([names('Hair'), names('Grooming')]).toEqual([2, 2])
  })

  it('nothing chosen: Continue is off and the footer says what to do', async () => {
    answer(ok())
    const r = await open(URL)
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getAllByText('Pick at least 1 service').length).toBeGreaterThan(0)
    fireEvent.click(next())
    expect(search(r)).toBe('')
  })

  it('choosing adds up time and price, and lives in the URL', async () => {
    answer(ok())
    const r = await open(URL)
    fireEvent.click(box('Hair colour'))
    await waitFor(() => expect(box('Hair colour').checked).toBe(true))
    expect(screen.getByText('1 service · 1h')).toBeTruthy()
    fireEvent.click(box('Haircut'))
    await waitFor(() => expect(search(r)).toBe(`?services=${HAIRCUT},${COLOUR}`))
    expect(screen.getByText('2 services · 1h 45m')).toBeTruthy()
    expect(screen.getByText('₹2,000')).toBeTruthy()
    expect(screen.getByText('2 services, 1 hour 45 minutes, rupees 2000')).toBeTruthy()
    fireEvent.click(box('Hair colour'))
    await waitFor(() => expect(search(r)).toBe(`?services=${HAIRCUT}`))
    fireEvent.click(box('Haircut'))
    await waitFor(() => expect(search(r)).toBe(''))
  })

  it('two quick taps both count', async () => {
    answer(ok())
    const r = await open(URL)
    await act(async () => { box('Haircut').click(); box('Beard trim').click() })
    expect(search(r)).toBe(`?services=${HAIRCUT},${BEARD}`)
  })

  it('a refresh restores the choice; unknown and unavailable ids are ignored', async () => {
    answer(ok())
    await open(`${URL}?services=${BEARD},gone,${KERATIN},${BEARD}`)
    expect(box('Beard trim').checked).toBe(true)
    expect(screen.getByText('1 service · 15 min')).toBeTruthy()
    expect(box('Keratin').checked).toBe(false)
    expect(screen.getByText('Not available right now')).toBeTruthy()
  })

  it('Continue goes on, and back returns to the same choice (not one tap at a time)', async () => {
    answerBoth(ok(), ok(nextData()))
    const r = await open('/s/glow-studio', URL)
    fireEvent.click(box('Haircut'))
    await waitFor(() => expect(box('Haircut').checked).toBe(true))
    fireEvent.click(box('Beard trim'))
    await waitFor(() => expect(box('Beard trim').checked).toBe(true))
    fireEvent.click(next())
    await waitFor(() => expect(search(r)).toBe(`?services=${HAIRCUT},${BEARD}&staff=any&step=stylist`))
    expect(await screen.findByRole('heading', { name: 'Choose a stylist' })).toBeTruthy()
    await act(() => r.navigate(-1))
    expect(box('Haircut').checked && box('Beard trim').checked).toBe(true)
    await act(() => r.navigate(-1))
    expect(r.state.location.pathname).toBe('/s/glow-studio')
  })

  it('a later step without a choice falls back to the services', async () => {
    answer(ok())
    await open(`${URL}?step=stylist`)
  })

  it('C2 → C3 → C2 asks the server once', async () => {
    const f = answer(ok())
    const r = await openPage('/s/glow-studio')
    fireEvent.click(await screen.findByRole('link', { name: 'Book now' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Back to salon' }))
    await screen.findByRole('link', { name: 'Book now' })
    expect(r.state.location.pathname).toBe('/s/glow-studio')
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('no services: empty state with the phone, no footer', async () => {
    answer(ok({ ...salonData(), categories: [] }))
    await open(URL)
    expect(screen.getByText('No services to book online yet')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call Glow Studio' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  })
})
