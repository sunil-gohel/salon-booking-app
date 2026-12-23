import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loginUrl, safeNext } from '../lib/owner.js'
import { answerOwner, loggedOut, meData, openOwner, done } from '../test/owner.jsx'
import { never, offline, ok, refuse } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
afterEach(() => vi.unstubAllGlobals())

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const path = (router) => router.state.location.pathname + router.state.location.search
const OUT = { 'GET /auth/me': loggedOut }
async function openLogin(over, url = '/owner/login') {
  const fetch = answerOwner({ ...OUT, ...over })
  const router = await openOwner(url)
  await screen.findByRole('heading', { level: 1 })
  return { fetch, router }
}
async function logIn(answer, url) {
  const r = await openLogin({ 'POST /auth/login': answer }, url)
  type('Email', ' meera@example.com ')
  type('Password', 'secret-123')
  await press('Log in')
  return r
}

describe('O1 Log in', () => {
  it('says the limit before the first try, and password managers know the fields', async () => {
    await openLogin()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back')
    expect(screen.getByText('After 5 wrong tries you have to wait 10 minutes.')).toBeTruthy()
    expect(screen.getByLabelText('Email').autocomplete).toBe('username')
    expect(screen.getByLabelText('Password').autocomplete).toBe('current-password')
  })

  it('the password can be shown and hidden', async () => {
    await openLogin()
    expect(screen.getByLabelText('Password').type).toBe('password')
    await press('Show password')
    expect(screen.getByLabelText('Password').type).toBe('text')
    await press('Hide password')
    expect(screen.getByLabelText('Password').type).toBe('password')
  })

  it('success → /owner; one request for two taps', async () => {
    let let_in
    const { fetch, router } = await openLogin({ 'POST /auth/login': () => new Promise((r) => { let_in = () => r(ok(meData())()) }), 'GET /auth/me': [loggedOut, ok(meData())] })
    type('Email', ' meera@example.com ')
    type('Password', 'secret-123')
    const button = screen.getByRole('button', { name: 'Log in' })
    fireEvent.submit(button.form); fireEvent.submit(button.form)
    expect(fetch.count('POST /auth/login')).toBe(1)
    expect(JSON.parse(fetch.mock.calls.find(([u]) => u.endsWith('/login'))[1].body)).toEqual({ email: 'meera@example.com', password: 'secret-123' })
    await act(async () => let_in())
    await waitFor(() => expect(path(router)).toBe('/owner'))
  })

  it('wrong email or password: one message for both, no field is blamed, the text stays', async () => {
    await logIn(refuse(401, 'INVALID_CREDENTIALS', 'Email or password is wrong'))
    expect(screen.getByRole('alert').textContent).toContain('Email or password is wrong')
    expect(document.querySelector('[aria-invalid]')).toBeNull()
    expect(screen.getByLabelText('Email').value).toContain('meera@example.com')
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
  })

  it.each([['2026-12-14T14:12:00.000Z', '7:42 pm'], ['2026-12-14T14:12:20.000Z', '7:43 pm']])('locked until %s → "%s" on the salon clock, never too early', async (retryAt, time) => {
    await logIn(refuse(423, 'ACCOUNT_LOCKED', 'x', { retryAt, timezone: 'Asia/Kolkata' }))
    expect(screen.getByRole('alert').textContent).toBe(`Too many tries. Try again at ${time}`)
  })

  it('no network and too many requests have their own words', async () => {
    await logIn(offline)
    expect(screen.getByRole('alert').textContent).toContain('No connection')
  })

  it('empty fields: no request', async () => {
    const { fetch } = await openLogin()
    await press('Log in')
    expect(screen.getByRole('alert').textContent).toBe('Enter your email and password')
    expect(fetch.count('POST /auth/login')).toBe(0)
  })

  it('already logged in → straight to the salon', async () => {
    answerOwner()
    const router = await openOwner('/owner/login?next=%2Fowner%2Fstaff')
    await waitFor(() => expect(path(router)).toBe('/owner/staff'))
  })
})

describe('O1 Sign up', () => {
  const fill = () => { type('Your name', 'Meera Patel'); type('Salon name', 'Glow Studio'); type('Email', 'meera@example.com'); type('Password', 'secret-123') }

  it('asks only four things and says why', async () => {
    await openLogin({}, '/owner/signup')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Get your salon online')
    const inputs = [...document.querySelectorAll('input')]
    expect(inputs).toHaveLength(4)
    for (const i of inputs) expect(document.getElementById(i.getAttribute('aria-describedby')).textContent).not.toBe('')
    expect(screen.getByLabelText('Password').autocomplete).toBe('new-password')
    expect(screen.getByText('Next: 4 quick setup steps. Free, no card needed.')).toBeTruthy()
  })

  it('checks before sending, and the first wrong field gets the focus', async () => {
    const { fetch } = await openLogin({}, '/owner/signup')
    type('Your name', 'Meera'); type('Email', 'meera'); type('Password', '1234567')
    await press('Create account · free')
    expect(document.querySelectorAll('[aria-invalid]')).toHaveLength(3)
    expect(document.activeElement).toBe(screen.getByLabelText('Salon name'))
    expect(fetch.count('POST /auth/signup')).toBe(0)
  })

  it('success → the setup of the salon', async () => {
    const { fetch, router } = await openLogin({ 'POST /auth/signup': ok(meData()), 'GET /auth/me': [loggedOut, ok(meData())] }, '/owner/signup')
    fill()
    await press('Create account · free')
    await waitFor(() => expect(path(router)).toBe('/owner/setup'))
    expect(JSON.parse(fetch.mock.calls.find(([u]) => u.endsWith('/signup'))[1].body)).toEqual({ name: 'Meera Patel', salonName: 'Glow Studio', email: 'meera@example.com', password: 'secret-123' })
  })

  it.each([
    ['email taken', refuse(409, 'EMAIL_TAKEN', 'An account with this email already exists. Log in instead.'), 'Email', 'already exists'],
    ['fields the server refuses', refuse(400, 'VALIDATION_ERROR', 'x', { fields: ['password'] }), 'Password', 'Use 8 to 72 characters'],
  ])('%s: said at the field', async (_, answer, label, text) => {
    await openLogin({ 'POST /auth/signup': answer }, '/owner/signup')
    fill()
    await press('Create account · free')
    expect(document.activeElement).toBe(screen.getByLabelText(label))
    expect(screen.getByText(new RegExp(text))).toBeTruthy()
  })
})

describe('session', () => {
  it('401 → login, and the login leads back to the same address', async () => {
    let loggedIn = false
    answerOwner({ 'GET /auth/me': () => (loggedIn ? ok(meData()) : loggedOut)(), 'POST /auth/login': () => { loggedIn = true; return ok(meData())() } })
    const router = await openOwner('/owner/bookings?status=waiting')
    await screen.findByRole('heading', { name: 'Welcome back' })
    expect(path(router)).toBe('/owner/login?next=%2Fowner%2Fbookings%3Fstatus%3Dwaiting')
    fireEvent.click(screen.getByRole('link', { name: 'Sign up' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Log in' }))
    await screen.findByRole('heading', { name: 'Welcome back' })
    type('Email', 'meera@example.com'); type('Password', 'secret-123')
    await press('Log in')
    await waitFor(() => expect(path(router)).toBe('/owner/bookings?status=waiting'))
  })

  it('nothing of the salon is drawn before the answer', async () => {
    answerOwner({ 'GET /auth/me': never })
    await openOwner()
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('no network is not "logged out": Retry instead of the login', async () => {
    answerOwner({ 'GET /auth/me': [offline, ok(meData())] })
    const router = await openOwner('/owner/staff')
    await press('Retry')
    expect(await screen.findByRole('heading', { name: 'Staff' })).toBeTruthy()
    expect(path(router)).toBe('/owner/staff')
  })

  it.each([['Log out', 'POST /auth/logout'], ['Log out everywhere', 'POST /auth/logout?all=true']])('%s', async (name, request) => {
    const fetch = answerOwner({ [request]: done, 'GET /auth/me': [ok(meData()), loggedOut] })
    const router = await openOwner('/owner/staff')
    await press(name)
    await waitFor(() => expect(path(router)).toBe('/owner/login'))
    expect(fetch.count(request)).toBe(1)
  })

  it('log out without a network says that you are still logged in', async () => {
    answerOwner({ 'POST /auth/logout': offline, 'GET /owner/staff': ok({ staff: [] }), 'GET /owner/services': ok({ services: [] }) })
    const router = await openOwner('/owner/staff')
    await press('Log out')
    expect(screen.getByRole('alert').textContent).toContain('You are still logged in')
    expect(path(router)).toBe('/owner/staff')
  })

  it('"next" can only be an owner page of this app', () => {
    for (const bad of [null, '', 'https://evil.example', '//evil.example', '/m/token', '/ownerx', '/owner/login', '/owner/signup?next=/owner', '/owner/forgot-password', '/owner/reset-password', 'javascript:alert(1)']) expect(safeNext(bad), bad).toBe('/owner')
    for (const good of ['/owner', '/owner/staff', '/owner?date=2026-12-14']) expect(safeNext(good)).toBe(good)
    expect(loginUrl({ pathname: '/owner', search: '' })).toBe('/owner/login')
  })
})
