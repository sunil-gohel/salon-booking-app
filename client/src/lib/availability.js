import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { SLOW_AFTER } from './salon.js'

/**
 * Free times from the API (docs/08 §3.2–3.3b). Never cached: times go quickly.
 * @param {string|null} path  after `/salons/:slug/availability`, e.g. "/next?serviceIds=…"; null = nothing to ask
 * @returns {{ data?: object, error?: Error, slow: boolean, reload: () => void }} no data and no error = loading.
 *   slow = loading for 3 seconds already: the free server is waking up.
 *   reload() keeps the old data on the screen until the new one is there (and if it does not come).
 */
export function useAvailability(slug, path) {
  const [round, setRound] = useState(0)
  const [result, setResult] = useState({})
  const url = path === null ? null : `/salons/${encodeURIComponent(slug)}/availability${path}`

  useEffect(() => {
    if (!url) return
    const stop = new AbortController()
    api.get(url, { signal: stop.signal })
      .then((data) => ({ url, data }), (error) => ({ url, error }))
      .then((next) => {
        if (stop.signal.aborted) return
        setResult((old) => (next.error && old.url === url && old.data ? old : next))
      })
    return () => stop.abort()
  }, [url, round])

  const reload = useCallback(() => {
    setResult((old) => (old.error ? {} : old)) // after an error: back to loading
    setRound((n) => n + 1)
  }, [])
  const { data, error } = result.url === url ? result : {} // an answer for another question does not count

  const loading = Boolean(url) && !data && !error
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) return
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [loading])
  return { data, error, slow, reload }
}
