import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSalonCache } from '../lib/salon.js'
import { answerAll, COLOUR, dayData, daysData, HAIRCUT, never, offline, ok, openPage } from '../test/salon.jsx'

// 9:30 am on Mon 14 Dec in the salon.
const now = (utc) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(utc) })
beforeEach(() => { clearSalonCache(); now('2026-12-14T04:00:00Z') })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const BASE = `?services=${HAIRCUT},${COLOUR}`
const url = (more = '&staff=shreya', base = BASE) => `/s/glow-studio/book${base}${more}&step=time`
const group = (name) => screen.findByRole('radiogroup', { name })
const names = (el) => within(el).getAllByRole('radio').map((r) => r.closest('label').querySelector('.sr-only:not(input)').textContent)
const time = (name) => screen.findByRole('radio', { name: new RegExp(`^${name}`) })
const next = () => screen.getByRole('button', { name: 'Continue' })
const search = (r) => r.state.location.search
const asked = (f, part) => f.mock.calls.map(([u]) => u).filter((u) => u.includes(part))
async function open(path, answers) {
  const f = answerAll(answers)
  const r = await openPage(path)
  await screen.findByRole('heading', { name: 'Pick date & time' })
  return Object.assign(r, { f })
}
// What someone else's booking looks like for this page: the next answer has no 10:30.
const without = (...gone) => ok(dayData({ times: ['10:30', '11:15', '12:30', '14:00', '17:00'].filter((t) => !gone.includes(t)) }))
const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
const BANNER = 'Just booked — here are nearby times'

describe('C5 pick date & time', () => {
  it('step 3 of 4 with stylist, services and duration in the header', async () => {
    await open(url())
    expect(screen.getByText('Step 3 of 4')).toBeTruthy()
    expect(screen.getByText('Shreya · 2 services · 1h 45m')).toBeTruthy()
    expect(screen.getByText('Only times that fit your 1h 45m visit are shown.')).toBeTruthy()
    expect(await screen.findByText('December 2026')).toBeTruthy()
  })

  it('the strip shows every day; full and closed ones cannot be selected; the first open day is', async () => {
    const r = await open(url())
    const strip = await group('Date')
    expect(names(strip)).toEqual(['Mon 14 Dec, 5 free times', 'Tue 15 Dec, closed', 'Wed 16 Dec, full', 'Thu 17 Dec, 1 free time'])
    const radios = within(strip).getAllByRole('radio')
    expect(radios.map((x) => [x.checked, x.getAttribute('aria-disabled')])).toEqual([[true, null], [false, 'true'], [false, 'true'], [false, null]])
    fireEvent.click(radios[1])
    fireEvent.click(radios[2])
    expect(search(r)).not.toContain('date')
    expect(asked(r.f, '/days')).toEqual([`/api/salons/glow-studio/availability/days?serviceIds=${HAIRCUT},${COLOUR}&staffId=shreya`])
  })

  it('times come in groups; an empty group is not shown', async () => {
    await open(url(), { day: ok(dayData({ times: ['10:30', '11:15', '14:00'] })) })
    expect(names(await group('Morning'))).toEqual(['10:30 am', '11:15 am'])
    expect(names(await group('Afternoon'))).toEqual(['2:00 pm'])
    expect(screen.queryByRole('radiogroup', { name: 'Evening' })).toBeNull()
  })

  it('no time chosen: Continue is off and the footer says what to do', async () => {
    const r = await open(url())
    await time('10:30 am')
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getAllByText('Pick a time').length).toBeGreaterThan(0)
    fireEvent.click(next())
    expect(search(r)).toContain('step=time')
  })

  it('a chosen time: range in the salon\'s clock (this test runs in New York), total from the server, URL, next step', async () => {
    const r = await open(url())
    fireEvent.click(await time('10:30 am'))
    expect(await screen.findByText('Mon 14 Dec · 10:30 am – 12:15 pm')).toBeTruthy()
    expect((await time('10:30 am')).checked).toBe(true)
    expect(screen.getByText('₹2,000')).toBeTruthy()
    expect(screen.getByText('Mon 14 Dec, 10:30 am to 12:15 pm, rupees 2000')).toBeTruthy()
    expect(search(r)).toBe(`${BASE}&staff=shreya&date=2026-12-14&time=10:30&step=time`)
    fireEvent.click(next())
    expect(await screen.findByRole('heading', { name: 'Confirm & pay' })).toBeTruthy()
    expect(search(r)).toBe(`${BASE}&staff=shreya&date=2026-12-14&time=10:30&step=confirm`)
    await act(() => r.navigate(-1))
    expect((await time('10:30 am')).checked).toBe(true)
  })

  it('another day: its own times, and the old time is dropped', async () => {
    const r = await open(url('&staff=shreya&date=2026-12-14&time=10:30'))
    await screen.findByText(/10:30 am – 12:15 pm/)
    fireEvent.click(screen.getByRole('radio', { name: /^Thu 17 Dec/ }))
    await waitFor(() => expect(search(r)).toBe(`${BASE}&staff=shreya&date=2026-12-17&step=time`))
    await waitFor(() => expect(asked(r.f, 'date=2026-12-17')).toHaveLength(1))
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByText(BANNER)).toBeNull()
  })

  it('while the new day loads, the times of the old day are gone', async () => {
    await open(url(), { day: [ok(dayData()), never] })
    await time('10:30 am')
    fireEvent.click(screen.getByRole('radio', { name: /^Thu 17 Dec/ }))
    await waitFor(() => expect(document.querySelector('[data-skeleton]')).toBeTruthy())
    expect(screen.queryByRole('radiogroup', { name: 'Morning' })).toBeNull()
  })

  it('"Any": every time says who it would be', async () => {
    await open(url('&staff=any', `?services=${HAIRCUT}`))
    expect(screen.getByText('Any stylist · 1 service · 45 min')).toBeTruthy()
    expect(names(await group('Afternoon'))).toEqual(['12:30 pm, with Shreya', '2:00 pm, with Ravi'])
  })

  it('a stylist who cannot do these services (old link) counts as "Any"', async () => {
    const r = await open(url('&staff=ravi'))
    expect(screen.getByText('Any stylist · 2 services · 1h 45m')).toBeTruthy()
    expect(asked(r.f, '/days')[0]).toContain('staffId=any')
  })

  describe('someone else takes the chosen time', () => {
    const chosen = '&staff=shreya&date=2026-12-14&time=10:30'

    it('back on the page: banner, the time is struck through, fresh times, Continue off; a new choice clears it', async () => {
      const r = await open(url(chosen), { day: [without(), without('10:30')] })
      await screen.findByText(/10:30 am – 12:15 pm/)
      expect(screen.queryByText(BANNER)).toBeNull()
      await comeBack()
      expect(await screen.findByText(BANNER)).toBeTruthy()
      expect(screen.getByText('Someone was faster. 10:30 am is taken now.')).toBeTruthy()
      expect(names(await group('Morning'))).toEqual(['10:30 am, booked', '11:15 am'])
      expect((await time('10:30 am')).checked).toBe(false)
      expect(next().getAttribute('aria-disabled')).toBe('true')
      expect(screen.getByText('10:30 am was just booked. Pick another time.')).toBeTruthy() // live region
      expect(asked(r.f, '/days')).toHaveLength(2)
      fireEvent.click(await time('11:15 am'))
      await waitFor(() => expect(screen.queryByText(BANNER)).toBeNull())
      expect(names(await group('Morning'))).toEqual(['11:15 am'])
      expect(next().getAttribute('aria-disabled')).toBeNull()
    })

    it('arriving with it (a 409 on "Confirm & pay" sends people back here): the same', async () => {
      await open(url(chosen), { day: without('10:30') })
      expect(await screen.findByText(BANNER)).toBeTruthy()
      expect(names(await group('Morning'))).toEqual(['10:30 am, booked', '11:15 am'])
    })

    it('it was the last one of that day: that day stays, says it is full, and the next one is a tap away', async () => {
      const r = await open(url(chosen), { days: ok(daysData({ 14: 'full' })), day: (q) => ok(dayData({ date: q.get('date'), times: q.get('date') === '2026-12-14' ? [] : ['11:15'] }))() })
      const banner = (await screen.findByText('No free time left on Mon 14 Dec')).closest('[role=status]')
      expect(banner.textContent).toContain('10:30 am was just booked. Try another day.')
      expect(screen.queryByText(BANNER)).toBeNull()
      expect(screen.getByRole('radio', { name: 'Mon 14 Dec, full' }).checked).toBe(true)
      expect(next().getAttribute('aria-disabled')).toBe('true')
      fireEvent.click(screen.getByRole('radio', { name: /^Thu 17 Dec/ }))
      fireEvent.click(await time('11:15 am'))
      await waitFor(() => expect(search(r)).toContain('date=2026-12-17&time=11:15'))
      expect(screen.queryByText(/No free time left/)).toBeNull()
    })

    it('the last time went while the page was open: the chip says "Full" before the strip knows', async () => {
      await open(url(chosen), { day: ok(dayData({ times: [] })) })
      expect(await screen.findByText('No free time left on Mon 14 Dec')).toBeTruthy()
      expect(names(await group('Date'))[0]).toBe('Mon 14 Dec, full')
    })

    it('a time that has simply passed was not "just booked"', async () => {
      now('2026-12-14T05:10:00Z') // 10:40 am in the salon
      await open(url(chosen), { day: without('10:30') })
      await time('11:15 am')
      expect(screen.queryByText(BANNER)).toBeNull()
      expect(screen.queryByText('Booked')).toBeNull()
    })
  })

  it('changing stylist or services drops the time, so it never looks "just booked"', async () => {
    const r = await open(url('&staff=shreya&date=2026-12-14&time=10:30'))
    fireEvent.click(screen.getByRole('button', { name: 'Back to stylists' }))
    await screen.findByRole('heading', { name: 'Choose a stylist' })
    expect(search(r)).toBe(`${BASE}&staff=shreya&step=stylist`)
  })

  it('days load: skeleton; day loads: the strip is there already', async () => {
    await open(url(), { days: never })
    expect(document.querySelector('[data-skeleton]')).toBeTruthy()
    expect(screen.getByText('December 2026')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Later dates' }).disabled).toBe(true)
    expect(next().getAttribute('aria-disabled')).toBe('true')
  })

  it('with a date in the link both requests go out together', async () => {
    const r = await open(url('&staff=shreya&date=2026-12-17'), { days: never })
    expect(asked(r.f, 'date=2026-12-17')).toHaveLength(1)
  })

  it.each([['days', '/days'], ['day', 'date=']])('%s do not load: message and Retry', async (key, part) => {
    const good = key === 'days' ? ok(daysData()) : ok(dayData())
    const r = await open(url(), { [key]: [offline, good] })
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load')
    expect(screen.queryAllByText(/^Only times that fit/)).toHaveLength(key === 'days' ? 0 : 1)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await time('10:30 am')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(asked(r.f, part)).toHaveLength(2)
  })

  it('a failed refresh in the background keeps what is on the screen', async () => {
    await open(url('&staff=shreya&date=2026-12-14&time=10:30'), { days: [ok(daysData()), offline], day: [ok(dayData()), offline] })
    await screen.findByText(/10:30 am – 12:15 pm/)
    await comeBack()
    expect(screen.queryByRole('alert')).toBeNull()
    expect((await time('10:30 am')).checked).toBe(true)
  })

  it('no free day at all: says so, with the phone', async () => {
    await open(url(), { days: ok(daysData({ 14: 'full', 17: 'full' })) })
    expect(await screen.findByText('No time fits 1h 45m in the next 14 days')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Call Glow Studio' })).toBeTruthy()
    expect((await group('Date'))).toBeTruthy()
    expect(next().getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByText(/^Only times that fit/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Change stylist' }))
    expect(await screen.findByRole('heading', { name: 'Choose a stylist' })).toBeTruthy()
  })

  it('no free day with "Any", also from a link to one of them: the services are what can change', async () => {
    const r = await open(url('&staff=any&date=2026-12-14&time=10:30', `?services=${HAIRCUT}`), { days: ok(daysData({ 14: 'full', 17: 'full' })), day: ok(dayData({ times: [] })) })
    expect(await screen.findByText('No time fits 45 min in the next 14 days')).toBeTruthy()
    expect(screen.queryByText(/No free time left/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Change stylist' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Change services' }))
    expect(await screen.findByRole('heading', { name: 'Choose services' })).toBeTruthy()
    expect(search(r)).toBe(`?services=${HAIRCUT}&staff=any`)
  })

  it('the selected day is scrolled to the middle: from the link and after a tap', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(332)
    const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function () { return this.matches('label') ? [...this.parentElement.children].indexOf(this) * 200 : 0 })
    try {
      await open(url('&staff=shreya&date=2026-12-17'))
      const strip = await group('Date')
      expect(strip.scrollLeft).toBe(600 - 166)
      strip.scrollLeft = 0
      fireEvent.click(within(strip).getAllByRole('radio')[0])
      await waitFor(() => expect(strip.scrollLeft).toBe(-166)) // a real browser stops at 0
    } finally { width.mockRestore(); left.mockRestore() }
  })

  it('the arrows scroll the strip without a swipe', async () => {
    await open(url())
    const strip = await group('Date')
    strip.scrollBy = vi.fn()
    fireEvent.click(screen.getByRole('button', { name: 'Later dates' }))
    fireEvent.click(screen.getByRole('button', { name: 'Earlier dates' }))
    expect(strip.scrollBy.mock.calls.map(([o]) => Math.sign(o.left))).toEqual([1, -1])
  })

  it('without services there is nothing to time: back to step 1', async () => {
    answerAll()
    await openPage('/s/glow-studio/book?step=time')
    expect(await screen.findByRole('heading', { name: 'Choose services' })).toBeTruthy()
  })
})
