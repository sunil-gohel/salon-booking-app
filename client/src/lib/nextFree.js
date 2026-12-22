import { useEffect, useState } from 'react'
import { api } from './api.js'

/**
 * The next free time of "any" and of each stylist (docs/08 §3.3b). Never cached: times go quickly.
 * @param {string[]} serviceIds  empty = nothing to ask
 * @returns {{ data?: object, error?: Error, retry: () => void }} no data and no error = loading
 */
export function useNextFree(slug, serviceIds) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  const ids = serviceIds.join(',')
  const key = `${slug} ${ids} ${attempt}` // an answer for other services does not count

  useEffect(() => {
    if (!ids) return
    const stop = new AbortController()
    api.get(`/salons/${encodeURIComponent(slug)}/availability/next?serviceIds=${ids}`, { signal: stop.signal })
      .then((data) => ({ data }), (error) => ({ error }))
      .then((r) => { if (!stop.signal.aborted) setResult({ key, ...r }) })
    return () => stop.abort()
  }, [slug, ids, key])

  const { data, error } = result.key === key ? result : {}
  return { data, error, retry: () => setAttempt((n) => n + 1) }
}
