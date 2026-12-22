// O3 Today: the data, how it stays fresh, and what the screen makes of it.
import { useEffect, useRef, useState } from 'react'
import { statusWord } from '../components/StatusPill.jsx'
import { formatClock, formatDate, formatPaise } from './format.js'
import { watchToday } from './live.js'

/** Every booking of the day with the name of its stylist, by time. */
export const allBookings = (data) => data.staff
  .flatMap((s) => s.bookings.map((b) => ({ ...b, staffName: s.name })))
  .sort((a, b) => a.time.localeCompare(b.time))

/** "12:15 pm", or "Wed 16 Dec, 12:15 pm" when that is not today. */
export const dayAndClock = (date, time, today) => `${date === today ? '' : `${formatDate(date)}, `}${formatClock(time)}`

/** After a move. The customer got an email; without an address only the owner can tell them, so that stays until dismissed. */
export function movedToast(b, today) {
  const message = `Moved to ${dayAndClock(b.date, b.time, today)} with ${b.staffName}`
  const { name, phone, email } = b.customer
  if (email || !phone) return { message }
  return { message: `${message}. No email sent, please call ${name}`, actionLabel: 'Call', actionHref: `tel:${phone}`, stays: true }
}

/** What needs the owner first: waiting, in the chair, then those whose time has come. */
export function groupBookings(bookings, clock) {
  const is = (status) => bookings.filter((b) => b.status === status)
  const booked = is('booked')
  return {
    now: [...is('waiting'), ...is('in_chair'), ...booked.filter((b) => b.time <= clock)],
    later: booked.filter((b) => b.time > clock),
    done: bookings.filter((b) => ['completed', 'no_show'].includes(b.status)),
  }
}

export function paymentLine({ status, paidPaise, dueAtSalonPaise, payment }) {
  const paid = paidPaise ?? payment.paidPaise
  const due = dueAtSalonPaise ?? payment.dueAtSalonPaise
  if (status === 'completed') return `${formatPaise(paid + due)} collected`
  if (status === 'no_show') return paid ? `${formatPaise(paid)} advance kept` : 'Nothing paid'
  if (!due) return 'Paid in full'
  return paid ? `${formatPaise(paid)} paid · ${formatPaise(due)} to collect` : `Pay at salon · ${formatPaise(due)}`
}

/** What happened between two answers: new bookings for the Toast, the rest as sentences for the screen reader. */
export function changesSince(before, after) {
  if (!before || before.date !== after.date) return { created: [], changed: [] }
  const old = new Map(allBookings(before).map((b) => [b.id, b]))
  const current = allBookings(after)
  const ids = new Set(current.map((b) => b.id))
  return {
    created: current.filter((b) => !old.has(b.id)),
    changed: [
      ...current.filter((b) => old.has(b.id) && old.get(b.id).status !== b.status).map((b) => `${b.customer}: ${statusWord(b.status)}`),
      ...[...old.values()].filter((b) => !ids.has(b.id)).map((b) => `${b.customer}, ${formatClock(b.time)}: cancelled or moved to another day`),
    ],
  }
}

/**
 * @param {(changes: { created: object[], changed: string[] }) => void} onChanges
 * @param {(card: object) => void} onOtherDay  a new booking that is not on this page
 * @returns {{ data?: object, error?: Error, live: boolean|null, load: () => void }} live: null = first connection still open
 */
export function useToday({ onChanges, onOtherDay, onLoggedOut }) {
  const [state, setState] = useState({})
  const [live, setLive] = useState(null)
  const handlers = useRef(null)
  const watcher = useRef(null)
  useEffect(() => { handlers.current = { onChanges, onOtherDay, onLoggedOut } })

  useEffect(() => {
    let last
    watcher.current = watchToday({
      onData(data) {
        const changes = changesSince(last, data)
        last = data
        setState({ data })
        handlers.current.onChanges(changes)
      },
      onError(error) {
        if (error.code === 'UNAUTHENTICATED') handlers.current.onLoggedOut()
        else setState((s) => ({ ...s, error })) // the last answer stays on the screen
      },
      onLive: setLive,
      onCreated(card) { if (last && card.date !== last.date) handlers.current.onOtherDay(card) },
    })
    return () => watcher.current.stop()
  }, [])

  return { ...state, live, load: () => watcher.current.load() }
}
