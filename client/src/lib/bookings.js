// O6 Bookings: the filters in the address bar, and the list they give.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { formatDate, formatDayWord, formatPaise } from './format.js'
import { paymentLine } from './today.js'
import { statusWord } from '../components/StatusPill.jsx'

export const PAGE = 20 // the API's page size
export const LIST_STATUSES = ['booked', 'waiting', 'in_chair', 'completed', 'no_show', 'cancelled']

export const addDays = (date, n) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10)
const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text ?? '')

/** The days a date filter means. "This week" is Monday to Sunday, so the days already gone are in it. */
function daysOf(params, today) {
  switch (params.get('date')) {
    case 'today': return { from: today, to: today }
    case 'tomorrow': return { from: addDays(today, 1), to: addDays(today, 1) }
    case 'week': {
      const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7))
      return { from: monday, to: addDays(monday, 6) }
    }
    case 'custom': return { from: params.get('from'), to: params.get('to') }
    default: return {} // the API: from today on
  }
}

/** Address bar → query of the API. A word like "today" stays in the address, so a bookmark never gets old. */
export function apiQuery(params, today) {
  const { from, to } = daysOf(params, today)
  const status = params.get('status')
  return new URLSearchParams(Object.entries({
    q: params.get('q')?.trim(),
    from: isDate(from) && from, to: isDate(to) && to,
    staffId: params.get('staff'), status: LIST_STATUSES.includes(status) && status,
  }).filter(([, value]) => value)).toString()
}

/** "Today · Mon 14 Dec", "Wed 16 Dec"; the year only when it is another one. */
export function dayTitle(date, today) {
  const word = formatDayWord(date, today)
  const day = `${formatDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`
  return word === formatDate(date) ? day : `${word} · ${day}`
}

/** Bookings by time → [[date, bookings], …] */
export function byDay(bookings) {
  const days = new Map()
  for (const b of bookings) days.set(b.date, [...(days.get(b.date) ?? []), b])
  return [...days]
}

/** What happened to the money, also for cancelled bookings. */
export function moneyLine(b) {
  if (b.status !== 'cancelled') return paymentLine(b)
  if (b.refund) {
    const amount = formatPaise(b.refund.amountPaise)
    if (b.refund.status === 'processed') return `${amount} refunded`
    return `Refund of ${amount} ${b.refund.status === 'needs_attention' ? 'needs you' : 'on its way'}`
  }
  return b.paidPaise ? `${formatPaise(b.paidPaise)} kept` : 'Nothing paid'
}

/** The table is about what is paid: "₹200 of ₹1,619". */
export function paidOf(b) {
  if (!['booked', 'waiting', 'in_chair'].includes(b.status)) return moneyLine(b)
  const total = formatPaise(b.paidPaise + b.dueAtSalonPaise)
  return b.dueAtSalonPaise ? `${formatPaise(b.paidPaise)} of ${total}` : `${total} · paid in full`
}

const DAYS = { today: ' today', tomorrow: ' tomorrow', week: ' this week', custom: ' on these days' }
/** What was looked for: 'Nothing for "Kavita" with Ravi today. Try another day, or clear the filters.' */
export function nothingFound({ q, staffName, status, date }) {
  const what = [status && ` ${statusWord(status).toLowerCase()}`, q && ` for "${q}"`, staffName && ` with ${staffName}`, DAYS[date] ?? ' from today on'].filter(Boolean).join('')
  return `Nothing${what}. ${date in DAYS ? 'Try another day' : 'Pick dates to see earlier ones'}, or clear the filters.`
}

const unique = (bookings) => [...new Map(bookings.map((b) => [b.id, b])).values()]

/**
 * The list for one query, page by page. `loading`: the list belongs to the query before.
 * @returns {{ list: { bookings: object[], total: number, hasAny: boolean } | null, loading: boolean, error, moreError, busyMore: boolean, more, reload }}
 */
export function useBookings(query, onLoggedOut) {
  const [list, setList] = useState(null) // { query, pages, bookings, total, hasAny }
  const [failed, setFailed] = useState(null) // { query, error, more }
  const [busyMore, setBusyMore] = useState(false)
  const running = useRef(null)

  /** Pages first…last; older requests are stopped, so an old answer can never win. */
  const read = useCallback(async (first, last, before = { bookings: [] }) => {
    running.current?.abort()
    const stop = running.current = new AbortController()
    const get = (page) => api.get(`/owner/bookings?${query ? `${query}&` : ''}page=${page}`, { signal: stop.signal })
    const pages = (from) => Promise.all(Array.from({ length: last - from + 1 }, (_, i) => get(from + i)))
    try {
      let answers = await pages(first)
      let bookings = unique([...before.bookings, ...answers.flatMap((a) => a.bookings)])
      // Someone booked or cancelled meanwhile, so the pages shifted: one would be missing. Read all of them again.
      const now = answers.at(-1).total
      if (first > 1 && (now !== before.total || bookings.length < Math.min(now, last * PAGE))) {
        answers = await pages(1)
        bookings = unique(answers.flatMap((a) => a.bookings))
      }
      if (stop.signal.aborted) return
      const { total, hasAny } = answers.at(-1)
      setList({ query, pages: last, bookings, total, hasAny })
      setFailed(null)
    } catch (error) {
      if (stop.signal.aborted) return
      if (error.code === 'UNAUTHENTICATED') onLoggedOut()
      else setFailed({ query, error, more: first > 1 })
    }
    setBusyMore(false)
  }, [query, onLoggedOut])

  useEffect(() => {
    read(1, 1)
    return () => { running.current.abort(); setBusyMore(false) }
  }, [read])

  const mine = failed?.query === query ? failed : null
  const current = list?.query === query
  return {
    list,
    loading: !current && !mine,
    error: mine && !mine.more ? mine.error : null,
    moreError: mine?.more ? mine.error : null,
    busyMore,
    more: () => { setFailed(null); setBusyMore(true); read(list.pages + 1, list.pages + 1, list) },
    reload: () => { setFailed(null); read(1, current ? list.pages : 1) },
  }
}
