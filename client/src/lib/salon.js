import { useEffect, useState } from 'react'
import { api } from './api.js'

// One answer of GET /salons/:slug feeds C2, C3 and C4, so going between them costs no request.
// Not forever: prices and "Open now" change. (The server checks prices again when booking.)
const MAX_AGE = 5 * 60_000
export const SLOW_AFTER = 3000 // the free server sleeps when idle and needs up to a minute to wake up
const cache = new Map() // slug → { at, promise, data? }

export const clearSalonCache = () => cache.clear()

const fresh = (slug) => {
  const entry = cache.get(slug)
  return entry && Date.now() - entry.at < MAX_AGE ? entry : undefined
}

export function loadSalon(slug) {
  const known = fresh(slug)
  if (known) return known
  const entry = { at: Date.now() }
  entry.promise = api.get(`/salons/${encodeURIComponent(slug)}`).then(
    (data) => (entry.data = data),
    (error) => {
      if (cache.get(slug) === entry) cache.delete(slug) // so that a retry really asks again
      throw error
    },
  )
  cache.set(slug, entry)
  return entry
}

/** @returns {{ data?: object, error?: Error, slow: boolean, retry: () => void }} no data and no error = loading */
export function useSalon(slug) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  const [slowKey, setSlowKey] = useState(null)
  const key = `${slug} ${attempt}` // an answer for another salon or an earlier attempt does not count

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => setSlowKey(key), SLOW_AFTER)
    loadSalon(slug).promise
      .then((data) => ({ data }), (error) => ({ error }))
      .then((r) => {
        clearTimeout(timer)
        if (current) setResult({ key, ...r })
      })
    return () => { current = false; clearTimeout(timer) }
  }, [slug, key])

  const { data = fresh(slug)?.data, error } = result.key === key ? result : {}
  return { data, error, slow: slowKey === key, retry: () => setAttempt((n) => n + 1) }
}
