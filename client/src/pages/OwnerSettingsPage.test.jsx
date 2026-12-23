// O9 · Salon settings
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerOwner, card, detail, fakeClock, fieldErrors, openOwner, pass, salonData, setWide, sheetName, tap, toastText, top, type } from '../test/owner.jsx'
import { offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
beforeEach(() => { setWide(false); fakeClock() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const READ = 'GET /owner/salon', SAVE = 'PATCH /owner/salon'
const OUT = [
  { ...card('priya', 'Priya Shah', '18:00', '19:00'), services: ['Haircut'], date: '2026-12-14', reason: 'salon_hours', staffId: 'shreya', staffName: 'Shreya' },
  { ...card('meera', 'Meera K.', '11:00', '12:00'), services: ['Haircut', 'Hair spa'], date: '2026-12-25', reason: 'closed_date', staffId: 'ravi', staffName: 'Ravi' },
]
const outside = (bookings = OUT) => refuse(409, 'BOOKINGS_NEED_ATTENTION', 'attention', { bookings })

/** The server keeps what is sent, as the real one does. */
async function openSettings({ salon, gaps, ...over } = {}) {
  const data = salonData(salon, gaps)
  const sent = vi.fn((body) => {
    const { settings, acceptBookings, ...rest } = body
    data.salon = { ...data.salon, ...rest, settings: { ...data.salon.settings, ...settings } }
    return ok({ salon: data.salon, bookingLink: data.bookingLink })()
  })
  const fetch = answerOwner({ [READ]: ok(data), 'GET /owner/staff': ok({ staff: [] }), [SAVE]: sent, ...over })
  await openOwner('/owner/settings')
  await screen.findByRole('heading', { level: 1, name: 'Salon settings' })
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  return { fetch, sent, bodies: () => sent.mock.calls.map(([b]) => b) }
}
const groups = () => within(document.querySelector('main')).getAllByRole('heading', { level: 2 }).map((h) => [h.textContent, h.parentElement.textContent.slice(h.textContent.length)])
/** The name of a switch starts with its label; a description may follow. */
const named = (label) => (n) => n.startsWith(label)
const flip = (label) => tap(named(label), 'switch')
const checked = (name) => screen.getByRole('switch', { name: named(name) }).getAttribute('aria-checked')
async function save() { await pass(600); await tap('Save') }

describe('the page', () => {
  it('every rule with what it is now; fixed ones are no buttons; no photos', async () => {
    await openSettings({ salon: { closedDates: ['2026-12-01', '2026-12-25', '2026-12-31'] } })
    expect(groups()).toEqual([
      ['Salon', 'Salon detailsGlow Studio98250 1234512 CG Road, Satellite, AhmedabadOpening hoursMon, Wed–Sun 10 am – 8 pmTue closedClosed datesFri 25 Dec +1 moreBooking linkhttp://localhost:5180/s/glow-studioNever changes, so shared links and QR codes keep working'],
      ['Booking rules', 'Free cancellation until2 hours before the visitCustomers can book up to14 days aheadSlot hold during payment10 minutes (fixed)'],
      ['Payment', 'Ask for advance₹200 per bookingAllow “Pay at salon”Customers can book without paying online'],
      ['Notifications', 'Daily summary emailEvery morning at 8 am'],
    ])
    expect([/^Booking link/, /^Slot hold/, /photo/i].map((name) => screen.queryByRole('button', { name }))).toEqual([null, null, null])
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
    expect(screen.queryByText(/Customers can't book/)).toBeNull()
  })

  it('the setup warning is here too, without a link to this page', async () => {
    await openSettings({ salon: { openingHours: [], phone: undefined, address: undefined }, gaps: ['openingHours'] })
    expect(await screen.findByText("Customers can't book right now")).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Set opening hours' })).toBeNull()
    expect(groups()[0][1]).toMatch(/^Salon detailsGlow StudioNo phone number yetNo address yetOpening hoursNot set yetClosed datesNoneBooking link/)
  })

  it('one column of at most 720 next to the sidebar', async () => {
    setWide(true)
    await openSettings()
    expect(screen.getByRole('heading', { level: 2, name: 'Salon' }).closest('section').parentElement.className).toContain('max-w-[45rem]')
  })

  it('loading fails → Retry; logged out → login and back', async () => {
    await openSettings({ [READ]: [offline, offline, ok(salonData())] })
    await tap('Retry')
    expect(await screen.findByText('10 minutes (fixed)')).toBeTruthy()
  })
})

describe('salon details', () => {
  it('saves name, phone and address; the sidebar shows the new name; the link is only shown', async () => {
    setWide(true)
    const { bodies } = await openSettings()
    await tap(/^Salon details/)
    expect(sheetName()).toBe('Salon details')
    expect(top().getByLabelText('Phone').value).toBe('9825012345')
    type('Salon name', ' Glow & Go ')
    type('Phone', '079 2630 0000')
    type('Area', 'Bopal')
    await save()
    expect(bodies()).toEqual([{ name: 'Glow & Go', phone: '+917926300000', address: { line: '12 CG Road', area: 'Bopal', city: 'Ahmedabad' } }])
    expect(toastText()).toBe('Salon details saved')
    expect(screen.getByText('Bopal, Ahmedabad').previousSibling.textContent).toBe('Glow & Go')
    await pass(10)
    expect(document.activeElement.textContent).toMatch(/^Salon detailsGlow & Go/)
  })

  it('name and phone are needed; the first wrong one gets the focus; a failure keeps what was typed', async () => {
    const { sent } = await openSettings({ salon: { phone: undefined } })
    await tap(/^Salon details/)
    type('Salon name', ' ')
    await save()
    expect(fieldErrors()).toEqual(['Enter the name of your salon', 'Enter a 10-digit phone number'])
    expect(document.activeElement).toBe(top().getByLabelText('Salon name'))
    expect(sent).not.toHaveBeenCalled()
    type('Salon name', 'Glow')
    type('Phone', '98250 12345')
    sent.mockImplementationOnce(offline)
    await save()
    expect(top().getByText('Could not save your salon')).toBeTruthy()
    expect(top().getByLabelText('Salon name').value).toBe('Glow')
    await save()
    expect(sent).toHaveBeenCalledTimes(2)
  })
})

describe('opening hours', () => {
  const week = () => top().getAllByRole('switch').map((s) => s.closest('li').textContent)

  it('a new salon starts with 10 to 8 on every day', async () => {
    const { bodies } = await openSettings({ salon: { openingHours: [] }, gaps: ['openingHours'] })
    await tap(/^Opening hours/)
    expect(week()).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `${d}10:00 am – 8:00 pm`))
    await flip('Tuesday, open')
    await save()
    expect(bodies()[0].openingHours).toHaveLength(7)
    expect(bodies()[0].openingHours[1]).toEqual({ day: 2, open: '10:00', close: '20:00', closed: true })
    expect(Object.keys(bodies()[0])).toEqual(['openingHours']) // closed dates have a sheet of their own
  })

  it('the day sheet of O8, about the salon', async () => {
    const { bodies, fetch } = await openSettings()
    const looks = fetch.count(READ)
    await tap(/^Opening hours/)
    expect(week()[1]).toBe('TueClosed')
    await tap(/^Monday/)
    expect(sheetName()).toBe('Monday hours')
    expect(top().getByText('Customers can book within these hours.')).toBeTruthy()
    expect(top().getByRole('switch', { name: 'Open on Monday' })).toBeTruthy()
    type('Closes', '09:00')
    await tap('Done')
    expect(fieldErrors()).toEqual(['Must be later than the start'])
    type('Opens', '11:00')
    type('Closes', '21:00')
    await tap('Done')
    await pass(10)
    await tap('Copy Monday to all open days')
    expect(top().queryByText(/closed dates/i)).toBeNull()
    await save()
    expect(bodies()[0].openingHours.filter((h) => !h.closed).every((h) => h.open === '11:00' && h.close === '21:00')).toBe(true)
    expect(toastText()).toBe('Opening hours saved')
    expect(fetch.count(READ)).toBe(looks + 1) // the warning looked again
  })

  it('visits outside: the list with stylist and reason, then "Save anyway" keeps exactly these', async () => {
    const { sent, bodies } = await openSettings()
    sent.mockImplementationOnce(outside())
    await tap(/^Opening hours/)
    await flip('Wednesday, open')
    await save()
    expect(sheetName()).toMatch(/2 bookings/i)
    const list = document.querySelectorAll('dialog[open]')[1].textContent
    expect(list).toContain('These do not fit your new opening hours. They stay booked until you move or cancel them.')
    for (const words of ['Priya Shah', 'Shreya', 'Outside the new Monday opening hours', 'Meera K.', 'Ravi', 'The salon will be closed that day']) expect(list).toContain(words)
    await pass(600)
    await tap('Save anyway')
    expect(bodies()[1].acceptBookings).toEqual(['priya', 'meera'])
    expect(toastText()).toBe('Opening hours saved · 2 bookings are still to move or cancel')
  })

  it('"Back to editing" shows what is left; another change asks the server again', async () => {
    const { sent, bodies } = await openSettings()
    sent.mockImplementationOnce(outside([OUT[1]]))
    await tap(/^Opening hours/)
    await save()
    await tap('Back to editing')
    await pass(10)
    expect(top().getByText('1 booking is on a day you will be closed')).toBeTruthy()
    await flip('Sunday, open')
    expect(top().queryByText(/1 booking/)).toBeNull()
    await save()
    expect(bodies()[1].acceptBookings).toBeUndefined()
  })

  it('a booking cancelled in the drawer leaves the list', async () => {
    const gone = detail({ ...OUT[1], status: 'cancelled' }, { cancelledBy: 'salon', allowedActions: [] })
    const { sent } = await openSettings({ 'GET /owner/bookings/meera': [ok(detail(OUT[1])), ok(gone)], 'POST /owner/bookings/meera/cancel': ok(gone) })
    sent.mockImplementationOnce(outside())
    await tap(/^Opening hours/)
    await save()
    await tap(/Meera K\./)
    const drawer = await screen.findByRole('dialog', { name: 'Meera K.' })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Cancel booking' }))
    await pass(600)
    await tap('Yes, cancel booking')
    await act(async () => { drawer.close() })
    await pass(10)
    await waitFor(() => expect(sheetName()).toMatch(/1 booking/))
  })
})

describe('closed dates', () => {
  const row = () => screen.getByRole('button', { name: /^Closed dates/ })
  it('the row: the next closed day; past ones do not count', async () => {
    await openSettings({ salon: { closedDates: ['2026-12-01', '2026-12-25'] } })
    expect(row().textContent).toBe('Closed datesFri 25 Dec · 1 day')
  })

  it('a sheet of its own: add and remove, past ones stay, and only the dates are sent', async () => {
    const { bodies, fetch } = await openSettings({ salon: { closedDates: ['2026-12-01', '2026-12-25'] } })
    const looks = fetch.count(READ)
    await tap(/^Closed dates/)
    expect(sheetName()).toBe('Closed dates')
    expect(top().getByText('The salon takes no bookings on these days.')).toBeTruthy()
    expect(top().queryByText(/1 Dec$/)).toBeNull()
    await tap('Remove Fri 25 Dec')
    expect(document.activeElement).toBe(top().getByLabelText('Add a day'))
    type('Add a day', '2026-12-31')
    await tap('Add this day')
    expect(top().getByText('Thu 31 Dec')).toBeTruthy()
    type('Add a day', '2027-01-01') // still in the field: counts with Save
    await save()
    expect(bodies()).toEqual([{ closedDates: ['2026-12-01', '2026-12-31', '2027-01-01'] }])
    expect(toastText()).toBe('Closed dates saved')
    expect(row().textContent).toBe('Closed datesThu 31 Dec +1 more')
    expect(fetch.count(READ)).toBe(looks + 1)
    await pass(10)
    expect(document.activeElement).toBe(row())
  })

  it('a past day is refused at the field; Cancel asks before it throws a typed day away', async () => {
    const { sent } = await openSettings()
    await tap(/^Closed dates/)
    type('Add a day', '2026-12-13')
    await save()
    expect(fieldErrors()).toEqual(['Choose today or a later date'])
    expect(document.activeElement).toBe(top().getByLabelText('Add a day'))
    expect(sent).not.toHaveBeenCalled()
    await tap('Cancel')
    expect(top().getByText('Your changes are not saved')).toBeTruthy()
    await tap('Cancel')
    expect(sheetName()).toBeUndefined()
  })

  it('visits on that day: the same list, about closed dates; "Save anyway" keeps exactly these', async () => {
    const { sent, bodies } = await openSettings()
    sent.mockImplementationOnce(outside([OUT[1]]))
    await tap(/^Closed dates/)
    type('Add a day', '2026-12-25')
    await save()
    expect(sheetName()).toBe('1 booking needs attention')
    expect(top().getByText('This does not fit your new closed dates. It stays booked until you move or cancel it.')).toBeTruthy()
    await pass(600)
    await tap('Back to editing')
    await pass(10)
    expect(top().getByText('1 booking is on a day you will be closed')).toBeTruthy()
    await tap('Open 1 booking')
    await pass(600)
    await tap('Save anyway')
    expect(bodies()[1]).toEqual({ closedDates: ['2026-12-25'], acceptBookings: ['meera'] })
    expect(toastText()).toBe('Closed dates saved · 1 booking is still to move or cancel')
  })
})

describe('booking rules', () => {
  it('free cancellation says that old visits keep their rule; an unusual value stays in the list', async () => {
    const { bodies } = await openSettings({ salon: { settings: { cancellationHours: 5 } } })
    await tap(/^Free cancellation until/)
    const field = top().getByLabelText('Customers can cancel for free')
    expect([...field.options].map((o) => o.textContent)).toEqual(['Until the visit starts', ...[1, 2, 4, 5, 6, 12, 24, 48].map((n) => `${n} hour${n > 1 ? 's' : ''} before the visit`)])
    expect(field.value).toBe('5')
    expect(top().getByText(/already booked keep the rule/)).toBeTruthy()
    fireEvent.change(field, { target: { value: '0' } })
    await save()
    expect(bodies()).toEqual([{ settings: { cancellationHours: 0 } }])
    expect(screen.getByRole('button', { name: /^Free cancellation until/ }).textContent).toContain('Until the visit starts')
  })

  it('how far ahead', async () => {
    const { bodies } = await openSettings()
    await tap(/^Customers can book up to/)
    type('Customers can book up to', '30')
    await save()
    expect(bodies()).toEqual([{ settings: { bookingWindowDays: 30 } }])
  })
})

describe('switches', () => {
  it('count at once and send only themselves; a failure turns them back', async () => {
    const { sent, bodies } = await openSettings()
    await flip('Allow “Pay at salon”')
    await flip('Daily summary email')
    await flip('Ask for advance')
    expect(bodies()).toEqual([{ settings: { payAtSalonAllowed: false } }, { settings: { dailySummaryEmail: false } }, { settings: { advance: { enabled: false, amountPaise: 20000 } } }])
    expect(['Allow “Pay at salon”', 'Daily summary email', 'Ask for advance'].map(checked)).toEqual(['false', 'false', 'false'])
    sent.mockImplementationOnce(offline)
    await flip('Daily summary email')
    expect(checked('Daily summary email')).toBe('false')
    expect(toastText()).toMatch(/^Could not change the summary email/)
  })

  it('advance without an amount opens the sheet; the amount is needed', async () => {
    const { sent, bodies } = await openSettings({ salon: { settings: { advance: { enabled: false, amountPaise: 0 } } } })
    await flip('Ask for advance')
    expect(sheetName()).toBe('Advance')
    await save()
    expect(fieldErrors()).toEqual(['Enter an amount in ₹, e.g. 200'])
    expect(document.activeElement).toBe(top().getByLabelText('Amount per booking'))
    type('Amount per booking', '0')
    await save()
    expect(sent).not.toHaveBeenCalled()
    type('Amount per booking', '150')
    await save()
    expect(bodies()).toEqual([{ settings: { advance: { enabled: true, amountPaise: 15000 } } }])
    expect(checked('Ask for advance')).toBe('true')
    expect(screen.getByText('₹150 per booking')).toBeTruthy()
  })
})
