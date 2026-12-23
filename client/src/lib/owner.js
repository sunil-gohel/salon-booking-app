import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router'
import { nowIn } from './format.js'

/** Where to go after the login. Only our own owner pages: `next` comes from the address bar. */
export function safeNext(next) {
  return next && /^\/owner(?=$|[/?])/.test(next) && !/^\/owner\/(login|signup|forgot-password|reset-password)/.test(next) ? next : '/owner'
}
export const loginUrl = ({ pathname, search }) => {
  const from = safeNext(pathname + search)
  return from === '/owner' ? '/owner/login' : `/owner/login?next=${encodeURIComponent(from)}`
}

// From "tablet" on: sidebar and a column per stylist. Below: one list, the menu behind a button.
const minWidth = (query) => {
  const watch = (cb) => {
    const list = window.matchMedia?.(query)
    list?.addEventListener('change', cb)
    return () => list?.removeEventListener('change', cb)
  }
  return () => useSyncExternalStore(watch, () => window.matchMedia?.(query).matches ?? false)
}
export const useWide = minWidth('(min-width: 768px)')
/** From "desktop" on: room for a table (O6). */
export const useDesktop = minWidth('(min-width: 1440px)')

/** The menu sheet that led here is gone, and the focus with it. On the heading, a screen reader says the new page. */
export function useFocusAfterMenu(heading) {
  const { key, state } = useLocation()
  useEffect(() => { if (state?.fromMenu) heading.current?.focus({ preventScroll: true }) }, [heading, key, state])
}

const TICK_MS = 15_000
/** The salon's clock, running. @returns {{ date: string, clock: string }} "2026-12-14", "10:40" */
export function useSalonClock(timeZone) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), TICK_MS)
    return () => clearInterval(timer)
  }, [])
  const { date, minutes } = nowIn(timeZone)
  const two = (n) => String(n).padStart(2, '0')
  return { date, clock: `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}` }
}
