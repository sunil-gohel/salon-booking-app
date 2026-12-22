import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

const EVERY_MS = 2000
const QUICK_FOR_MS = 30_000
const SLOW_EVERY_MS = 10_000 // at most 72 requests in 10 minutes; the server allows 120
const GIVE_UP_MS = 20 * 60_000

const unpaidYet = ({ booking, latePayment, refund }) => booking.status === 'held' || (booking.status === 'expired' && !latePayment && !refund)
/** The hold is over, by the server's own clock. (The release job may not have run yet: then it still says `held`.) */
export const holdOver = ({ booking, now }) => booking.status !== 'held' || Date.parse(now) >= Date.parse(booking.holdExpiresAt)

/**
 * The booking behind the link. While it waits for a payment it asks again and again:
 * only the signed webhook confirms a payment, and it reaches the server, not this page.
 * @param {boolean} paying  the checkout said "paid": keep asking, slower after 30 seconds
 * @returns phase: 'quick' (every 2 s) | 'slow' (every 10 s) | 'done' (not asking any more)
 *   act(action, body): one of the manage endpoints; the page then shows its answer
 */
export function useBooking(token, paying) {
  const path = `/manage/${encodeURIComponent(token)}`
  const [result, setResult] = useState({})
  const [phase, setPhase] = useState('quick')
  const stop = useRef(() => {})
  const first = useRef(paying)

  const check = useCallback((paid = false) => {
    stop.current()
    let current = true, timer
    stop.current = () => { current = false; clearTimeout(timer) }
    const began = Date.now()
    setPhase('quick')
    const ask = async () => {
      let next
      try { next = { data: await api.get(path) } } catch (error) { next = { error } }
      if (!current) return
      const lost = next.error && next.error.code !== 'NOT_FOUND'
      // The phone's clock may be wrong: remember how far it is from the server's.
      if (next.data) next.clockError = Date.now() - Date.parse(next.data.now)
      setResult((old) => (lost && old.data ? old : next)) // offline for a moment: keep what we know
      const wait = next.data ? (paid ? unpaidYet(next.data) : !holdOver(next.data)) : lost
      const spent = Date.now() - began
      const every = spent + EVERY_MS <= QUICK_FOR_MS ? EVERY_MS : paid && spent < GIVE_UP_MS ? SLOW_EVERY_MS : null
      if (wait && every) timer = setTimeout(ask, every)
      setPhase(!wait || !every ? 'done' : every === EVERY_MS ? 'quick' : 'slow')
    }
    ask()
  }, [path])

  useEffect(() => { check(first.current); return () => stop.current() }, [check])

  const act = async (action, body) => {
    stop.current() // an answer that is still on its way must not undo it
    try {
      const data = await api.post(`${path}/${action}`, body)
      setResult({ data, clockError: result.clockError })
      setPhase('done')
    } catch (error) {
      check() // changed meanwhile: the server knows
      throw error
    }
  }
  return { ...result, phase, check, act }
}

/** One action at a time, also for two taps that come before React has drawn the Loading button. */
export function useAction() {
  const sending = useRef(false)
  const [busy, setBusy] = useState(null)
  const [failure, setFailure] = useState(null)
  const run = (name, action) => async () => {
    if (sending.current) return
    sending.current = true
    setBusy(name)
    setFailure(null)
    try { await action() } catch (err) { setFailure(err.message) }
    sending.current = false
    setBusy(null)
  }
  return { busy, failure, run }
}
