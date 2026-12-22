import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

/**
 * Reads one or more owner addresses together, for a page: { services: […], staff: […] }.
 * @param {string} paths  "/owner/staff /owner/services"
 */
export function useOwnerData(paths, onLoggedOut) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const stop = new AbortController()
    Promise.all(paths.split(' ').map((p) => api.get(p, { signal: stop.signal }))).then(
      (answers) => { if (!stop.signal.aborted) setData(Object.assign({}, ...answers)) },
      (err) => {
        if (stop.signal.aborted) return
        if (err.code === 'UNAUTHENTICATED') onLoggedOut()
        else setError(err)
      },
    )
    return () => stop.abort()
  }, [paths, attempt, onLoggedOut])
  const retry = useCallback(() => { setError(null); setAttempt((n) => n + 1) }, [])
  return { data, setData, error, retry }
}

/** The list with this one replaced, or added at the end. */
export const withSaved = (list, item) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])
