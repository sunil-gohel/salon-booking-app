// O1 · Forgot password: ask for a link, choose a new password
import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/Toast.jsx'
import { routes } from '../routes.jsx'
import { answerOwner, done, loggedOut, openOwner } from '../test/owner.jsx'
import { offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
afterEach(() => vi.unstubAllGlobals())

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const follow = (name) => act(async () => { fireEvent.click(screen.getByRole('link', { name })) })
const h1 = () => screen.getByRole('heading', { level: 1 }).textContent
const url = ({ state: { location: l } }) => l.pathname + l.search + l.hash
const sent = (fetch, path) => fetch.mock.calls.filter(([u]) => u.endsWith(path)).map(([, { body }]) => JSON.parse(body))
async function open(path, over) {
  const fetch = answerOwner({ 'GET /auth/me': loggedOut, ...over })
  const router = await openOwner(path)
  await screen.findByRole('heading', { level: 1 })
  return { fetch, router }
}

const FORGOT = 'POST /auth/forgot-password', RESET = 'POST /auth/reset-password'
const MESSAGE = 'If this email has an account, we sent a link'

describe('asking for a link', () => {
  it('from the login, with the email that is typed there already; not from the sign up', async () => {
    const { router } = await open('/owner/login')
    type('Email', 'meera@example.com')
    await follow('Forgot password?')
    await waitFor(() => expect(h1()).toBe('Forgot your password?'))
    expect(url(router)).toBe('/owner/forgot-password')
    expect(screen.getByLabelText('Email').value).toBe('meera@example.com')
    await follow('Back to log in')
    await waitFor(() => expect(h1()).toBe('Welcome back'))
    await follow('Sign up')
    await waitFor(() => expect(h1()).toBe('Get your salon online'))
    expect(screen.queryByRole('link', { name: 'Forgot password?' })).toBeNull()
  })

  it('says the same sentence for everybody, with the focus on it; asking again is possible', async () => {
    const { fetch } = await open('/owner/forgot-password', { [FORGOT]: ok({ message: MESSAGE }) })
    type('Email', ' meera@example.com ')
    const button = screen.getByRole('button', { name: 'Send link' })
    await act(async () => { fireEvent.submit(button.form); fireEvent.submit(button.form) })
    expect(sent(fetch, '/forgot-password')).toEqual([{ email: 'meera@example.com' }])
    expect(document.activeElement.textContent).toBe(MESSAGE)
    expect(screen.getByText('It works once and for 30 minutes. Nothing there? Look in your spam folder.')).toBeTruthy()
    await press('Send again')
    expect(fetch.count(FORGOT)).toBe(2)
  })

  it('no email: said at the field, no request', async () => {
    const { fetch } = await open('/owner/forgot-password')
    type('Email', 'meera')
    await press('Send link')
    expect(screen.getByText('Enter an email like name@example.com')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Email'))
    expect(fetch.count(FORGOT)).toBe(0)
  })

  it.each([['no network', offline, 'No connection'], ['too many', refuse(429, 'RATE_LIMITED', 'Too many tries. Please wait a few minutes.'), 'Please wait a few minutes']])('%s: says so, and never that a link was sent', async (_, answer, text) => {
    await open('/owner/forgot-password', { [FORGOT]: [ok({ message: MESSAGE }), answer] })
    type('Email', 'meera@example.com')
    await press('Send link')
    await press('Send again')
    expect(screen.getByRole('alert').textContent).toContain(text)
    expect(screen.queryByText(MESSAGE)).toBeNull()
  })
})

it.each([['/owner/login', 'Welcome back'], ['/owner/signup', 'Get your salon online'], ['/owner/forgot-password', 'Forgot your password?'], ['/owner/reset-password', 'Choose a new password']])('%s: the logo is on top and leads to Home', async (path, title) => {
  await open(path)
  expect(h1()).toBe(title)
  const logo = document.querySelector('main').firstElementChild
  expect([logo.textContent, logo.getAttribute('href'), logo.querySelector('img').alt]).toEqual(['SalonBook', '/', ''])
})

describe('the new password', () => {
  const TOKEN = 'a_token-1'
  const LINK = `/owner/reset-password#token=${TOKEN}`

  it('takes the token out of the address at once, and out of the history', async () => {
    const { router } = await open(LINK)
    await waitFor(() => expect(url(router)).toBe('/owner/reset-password'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(JSON.stringify(router.state.location)).not.toContain(TOKEN) // not in the state either
    expect(h1()).toBe('Choose a new password')
    expect(screen.getByLabelText('New password').autocomplete).toBe('new-password')
    expect(document.body.innerHTML).not.toContain(TOKEN)
  })

  it('in the real address bar, also when React runs everything twice', async () => {
    window.history.replaceState(null, '', LINK)
    const before = window.history.length
    const fetch = answerOwner({ 'GET /auth/me': loggedOut, [RESET]: done })
    const router = createBrowserRouter(routes)
    await act(async () => { render(<StrictMode><ToastProvider><RouterProvider router={router} /></ToastProvider></StrictMode>) })
    await screen.findByLabelText('New password')
    expect([window.location.pathname, window.location.hash, window.history.length]).toEqual(['/owner/reset-password', '', before])
    type('New password', 'brand-new-pass')
    await press('Save new password')
    expect(sent(fetch, '/reset-password')).toEqual([{ token: TOKEN, password: 'brand-new-pass' }])
    router.dispose()
    window.history.replaceState(null, '', '/')
  })

  it('saved: to the login, which says so until the next try', async () => {
    const { fetch, router } = await open(LINK, { [RESET]: done, 'POST /auth/login': refuse(401, 'INVALID_CREDENTIALS', 'x') })
    type('New password', 'brand-new-pass')
    const button = screen.getByRole('button', { name: 'Save new password' })
    await act(async () => { fireEvent.submit(button.form); fireEvent.submit(button.form) })
    expect(fetch.count(RESET)).toBe(1)
    await waitFor(() => expect(url(router)).toBe('/owner/login'))
    expect(screen.getByText('Password changed')).toBeTruthy()
    expect(document.activeElement.textContent).toBe('Password changed')
    type('Email', 'meera@example.com'); type('Password', 'wrong')
    await press('Log in')
    expect(screen.queryByText('Password changed')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('Email or password is wrong')
  })

  it('a link that is not good any more: one message, no form, and the way to a new one', async () => {
    const { router } = await open(LINK, { [RESET]: refuse(400, 'RESET_LINK_INVALID', 'x') })
    type('New password', 'brand-new-pass')
    await press('Save new password')
    expect(document.activeElement.textContent).toBe('This link does not work any more')
    const said = screen.getByRole('alert').textContent
    expect(said).not.toMatch(/not changed/) // the answer of a save that worked can get lost
    expect(screen.getByRole('link', { name: 'Back to log in' })).toBeTruthy()
    expect(screen.queryByLabelText('New password')).toBeNull()
    await follow('Send a new link')
    await waitFor(() => expect(url(router)).toBe('/owner/forgot-password'))
    // No token at all, e.g. after a reload: the same words.
    await act(async () => { await router.navigate('/owner/reset-password') })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(said))
    expect(screen.getByRole('link', { name: 'Send a new link' })).toBeTruthy()
  })

  it('the next link from the email in the same tab works again', async () => {
    const { fetch, router } = await open(LINK, { [RESET]: [refuse(400, 'RESET_LINK_INVALID', 'x'), done] })
    type('New password', 'brand-new-pass')
    await press('Save new password')
    await act(async () => { await router.navigate('/owner/reset-password#token=newer') })
    expect(url(router)).toBe('/owner/reset-password')
    type('New password', 'brand-new-pass')
    await press('Save new password')
    expect(sent(fetch, '/reset-password').map((b) => b.token)).toEqual([TOKEN, 'newer'])
  })

  it('the rules of sign up, before sending; a failure keeps the form and the link', async () => {
    const { fetch } = await open(LINK, { [RESET]: [offline, refuse(400, 'VALIDATION_ERROR', 'x', { fields: ['password'] }), done] })
    type('New password', '1234567')
    await press('Save new password')
    expect(screen.getByText('Use 8 to 72 characters')).toBeTruthy()
    expect(fetch.count(RESET)).toBe(0)
    type('New password', 'brand-new-pass')
    await press('Save new password')
    expect(screen.getByRole('alert').textContent).toContain('No connection')
    await press('Save new password')
    expect(document.activeElement).toBe(screen.getByLabelText('New password'))
    await press('Save new password')
    expect(await screen.findByText('Password changed')).toBeTruthy()
  })
})
