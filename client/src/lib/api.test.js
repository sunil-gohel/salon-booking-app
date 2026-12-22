import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api } from './api.js'

// A fake server: `routes[path]` is a list of answers, used in order; the last one repeats.
const json = (status, body) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('no JSON'); return body } })
const unauthenticated = json(401, { error: { code: 'UNAUTHENTICATED', message: 'Please log in' } })
let routes, calls
beforeEach(() => {
  routes = {}
  calls = []
  vi.stubGlobal('fetch', async (url, init) => {
    calls.push({ url, ...init })
    await Promise.resolve()
    const list = routes[url]
    const answer = list.length > 1 ? list.shift() : list[0]
    if (answer instanceof Error || answer instanceof DOMException) throw answer
    return typeof answer === 'function' ? answer() : answer
  })
})
const refreshes = () => calls.filter((c) => c.url === '/api/auth/refresh').length
const failure = (p) => p.then(() => { throw new Error('should have failed') }, (e) => e)

describe('requests', () => {
  it('always sends cookies, and JSON bodies as JSON', async () => {
    routes['/api/bookings'] = [json(201, { ok: 1 })]
    routes['/api/auth/me'] = [json(200, { owner: {} })]
    expect(await api.post('/bookings', { a: 1 })).toEqual({ ok: 1 })
    await api.get('/auth/me')
    expect(calls[0]).toMatchObject({ method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{"a":1}' })
    expect(calls[1]).toMatchObject({ method: 'GET', credentials: 'include' })
    expect(calls[1].body).toBeUndefined()
  })

  it('204 gives null', async () => {
    routes['/api/auth/logout'] = [json(204)]
    expect(await api.post('/auth/logout')).toBeNull()
  })
})

describe('errors always have { code, message, details }', () => {
  it('the API error as it is', async () => {
    routes['/api/bookings'] = [json(409, { error: { code: 'SLOT_TAKEN', message: 'Just booked', details: { nearby: [1] } } })]
    const e = await failure(api.post('/bookings', {}))
    expect(e).toBeInstanceOf(ApiError)
    expect(e).toMatchObject({ status: 409, code: 'SLOT_TAKEN', message: 'Just booked', details: { nearby: [1] } })
  })

  it('no network, and an HTML page from a sleeping server', async () => {
    routes['/api/x'] = [new TypeError('Failed to fetch')]
    routes['/api/y'] = [json(502)]
    routes['/api/z'] = [json(200)]
    expect(await failure(api.get('/x'))).toMatchObject({ code: 'NETWORK_ERROR', details: {} })
    expect(await failure(api.get('/y'))).toMatchObject({ code: 'BAD_RESPONSE', status: 502, details: {} })
    expect(await failure(api.get('/z'))).toMatchObject({ code: 'BAD_RESPONSE' })
  })

  it('an aborted request stays an AbortError (the screen is gone, nothing to show)', async () => {
    routes['/api/x'] = [new DOMException('stop', 'AbortError')]
    expect((await failure(api.get('/x', { signal: new AbortController().signal }))).name).toBe('AbortError')
  })
})

describe('401 UNAUTHENTICATED → refresh once, then the same request again', () => {
  it('repeats the original request with its body', async () => {
    routes['/api/owner/walk-ins'] = [unauthenticated, json(201, { id: 1 })]
    routes['/api/auth/refresh'] = [json(200, { ok: true })]
    expect(await api.post('/owner/walk-ins', { start: 'now' })).toEqual({ id: 1 })
    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ['POST', '/api/owner/walk-ins', '{"start":"now"}'],
      ['POST', '/api/auth/refresh', undefined],
      ['POST', '/api/owner/walk-ins', '{"start":"now"}'],
    ])
  })

  it('two requests with 401 at the same time share one refresh', async () => {
    routes['/api/a'] = [unauthenticated, json(200, 'a')]
    routes['/api/b'] = [unauthenticated, json(200, 'b')]
    routes['/api/auth/refresh'] = [json(200, { ok: true })]
    expect(await Promise.all([api.get('/a'), api.get('/b')])).toEqual(['a', 'b'])
    expect(refreshes()).toBe(1)
  })

  it('a slow request whose 401 comes after the refresh does not refresh again', async () => {
    let answerSlow
    routes['/api/slow'] = [() => new Promise((r) => { answerSlow = () => r(unauthenticated) }), json(200, 'slow')]
    routes['/api/a'] = [unauthenticated, json(200, 'a')]
    routes['/api/auth/refresh'] = [json(200, { ok: true })]
    const slow = api.get('/slow')
    await api.get('/a')
    answerSlow()
    expect(await slow).toBe('slow')
    expect(refreshes()).toBe(1)
  })

  it('a later expiry refreshes again', async () => {
    routes['/api/a'] = [unauthenticated, json(200, 1), unauthenticated, json(200, 2)]
    routes['/api/auth/refresh'] = [json(200, { ok: true })]
    expect([await api.get('/a'), await api.get('/a')]).toEqual([1, 2])
    expect(refreshes()).toBe(2)
  })

  it('never loops: still 401 after the refresh, or the refresh itself is refused', async () => {
    routes['/api/a'] = [unauthenticated]
    routes['/api/auth/refresh'] = [json(200, { ok: true }), unauthenticated]
    expect((await failure(api.get('/a'))).code).toBe('UNAUTHENTICATED')
    expect(calls).toHaveLength(3)
    expect((await failure(api.get('/a'))).code).toBe('UNAUTHENTICATED')
    expect(calls).toHaveLength(5)
  })

  it('refresh fails for another reason (offline): that error, so nobody is sent to the login page', async () => {
    routes['/api/a'] = [unauthenticated]
    routes['/api/auth/refresh'] = [new TypeError('Failed to fetch')]
    expect((await failure(api.get('/a'))).code).toBe('NETWORK_ERROR')
  })

  it('a wrong password is also a 401, but no reason to refresh', async () => {
    routes['/api/auth/login'] = [json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong email or password' } })]
    expect((await failure(api.post('/auth/login', {}))).code).toBe('INVALID_CREDENTIALS')
    expect(refreshes()).toBe(0)
  })
})
