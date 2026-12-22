// The only place that talks to the API (docs/08). Same origin, so the login cookies go along.
//   const data = await api.get('/salons/glow-studio')
//   catch (e) → e.code, e.message, e.details  (always, also without a network)

export class ApiError extends Error {
  constructor({ code, message, details = {}, status = 0 }) {
    super(message)
    this.name = 'ApiError'
    this.code = code // docs/08 §1.1, plus NETWORK_ERROR and BAD_RESPONSE from here
    this.details = details
    this.status = status
  }
}

async function send(method, path, { body, signal, headers } = {}) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      signal,
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err // we stopped it ourselves
    throw new ApiError({ code: 'NETWORK_ERROR', message: 'No connection. Check your internet and try again.' })
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => undefined)
  if (res.ok && data !== undefined) return data
  if (data?.error?.code) throw new ApiError({ ...data.error, status: res.status })
  // Not our JSON: usually an HTML page from the host while the free server wakes up.
  throw new ApiError({ code: 'BAD_RESPONSE', message: 'The server did not answer properly. Please try again.', status: res.status })
}

// One refresh at a time: requests that get a 401 together wait for the same one.
let refreshing = null
let refreshCount = 0
function refresh() {
  refreshing ??= send('POST', '/auth/refresh')
    .then(() => { refreshCount += 1 })
    .finally(() => { refreshing = null })
  return refreshing
}

const isLoggedOut = (err) => err.code === 'UNAUTHENTICATED'

async function request(method, path, options) {
  const countBefore = refreshCount
  try {
    return await send(method, path, options)
  } catch (err) {
    if (!isLoggedOut(err)) throw err
    // A refresh that finished while this request was on its way already gave us new cookies.
    if (refreshCount === countBefore) await refresh()
    return send(method, path, options) // once; a second 401 goes to the screen
  }
}

export const api = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
}
