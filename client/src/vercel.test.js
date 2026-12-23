// @vitest-environment node
// vercel.json cannot be tried without a deploy, so at least its promises are checked here (docs/09).
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const text = readFileSync('vercel.json', 'utf8')
const config = JSON.parse(text)
const headersFor = (path) => Object.fromEntries(config.headers.filter((h) => new RegExp(`^${h.source}$`).test(path)).flatMap((h) => h.headers.map(({ key, value }) => [key, value])))
const csp = Object.fromEntries(headersFor('/')['Content-Security-Policy'].split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]))
const [api] = config.routes
const HOST = new URL(api.dest).host

it('/api goes to Render with the same path, everything else to the app', () => {
  expect('/api/manage/a.b/cancel'.replace(new RegExp(`^${api.src}$`), api.dest)).toBe(`https://${HOST}/api/manage/a.b/cancel`)
  const [page, ...others] = config.rewrites
  expect([others, page.destination]).toEqual([[], '/index.html'])
  const isPage = (path) => new RegExp(`^${page.source}$`).test(path)
  expect(['/', '/s/glow-unisex', '/m/a.b', '/owner/login', '/apis'].filter(isPage)).toHaveLength(5)
  expect(isPage('/api/health')).toBe(false) // an address without an answer must not look like a page
})

it('the Render address is ours and the same everywhere', () => {
  expect(HOST).toBe('salonbook-api-1req.onrender.com') // with -1req: the shorter name belongs to somebody else
  expect(csp['connect-src']).toEqual(["'self'", `https://${HOST}`, `wss://${HOST}`])
  expect(new Set(text.match(/[\w-]+\.onrender\.com/g))).toEqual(new Set([HOST]))
})

it('Vercel proves itself to the API, and the secret is only a name here', () => {
  expect(api.transforms).toEqual([{ type: 'request.headers', op: 'set', target: { key: 'x-origin-secret' }, args: '$ORIGIN_SECRET', env: ['ORIGIN_SECRET'] }])
})

it('security headers on every page; no inline scripts, no frames around the app', () => {
  for (const path of ['/', '/m/a.b', '/owner']) {
    expect(headersFor(path)).toMatchObject({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin' })
    expect(headersFor(path)['Content-Security-Policy']).toBeTruthy()
  }
  expect(csp).toMatchObject({ 'default-src': ["'self'"], 'script-src': ["'self'"], 'frame-ancestors': ["'none'"], 'object-src': ["'none'"], 'base-uri': ["'self'"] })
})

it('answers of the API are never kept by Vercel', () => {
  expect(headersFor('/api/owner/today')['x-vercel-enable-rewrite-caching']).toBe('0')
})
