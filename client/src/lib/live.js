// Keeps O3 fresh (docs/08 §4). An event only says "something changed": the page then reads
// /owner/today again, so the numbers always come from one place. Without the socket: every 30 s.
import { io } from 'socket.io-client'
import { api } from './api.js'

export const POLL_MS = 30_000

/** Empty = this page's own address (the dev server passes /socket.io on). In production: the API's address. */
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined

/** @returns {{ load: () => void, stop: () => void }} */
export function watchToday({ onData, onError, onLive, onCreated }) {
  let stopped = false
  let loading = false
  let again = false
  let failed = false
  let retry

  // Never two at once: an older answer could arrive last. Many events = one more request.
  async function load() {
    if (loading) { again = true; return }
    loading = true
    try {
      const data = await api.get('/owner/today')
      failed = false
      if (!stopped) onData(data)
    } catch (err) {
      failed = true
      if (!stopped) onError(err)
    }
    loading = false
    if (again && !stopped) { again = false; load() }
  }

  // A function: the token lives 60 seconds, so every reconnect needs a new one.
  // Without a token the server refuses, and we try again below.
  const auth = (cb) => { api.get('/auth/socket-token').then(({ token }) => cb({ token }), () => cb({})) }
  const socket = io(SOCKET_URL, { auth })
  const down = () => {
    onLive(false)
    // Socket.io reconnects by itself after a lost connection, but not after the server said no.
    if (!socket.active) { clearTimeout(retry); retry = setTimeout(() => socket.connect(), POLL_MS) }
  }
  socket.on('connect', () => { onLive(true); load() }) // also catches up on what we missed
  socket.on('disconnect', () => {
    down()
    if (!socket.active) load() // closed by the server: "log out everywhere". The 401 opens the login.
  })
  socket.on('connect_error', down)
  socket.on('booking.created', (card) => { load(); onCreated(card) })
  socket.on('booking.updated', load)

  const poll = setInterval(() => { if (!socket.connected || failed) load() }, POLL_MS)
  const onShow = () => { if (document.visibilityState === 'visible') load() } // phones freeze pages in the background
  document.addEventListener('visibilitychange', onShow)
  load()

  return {
    load,
    stop() {
      stopped = true
      clearInterval(poll)
      clearTimeout(retry)
      document.removeEventListener('visibilitychange', onShow)
      socket.off()
      socket.disconnect()
    },
  }
}
