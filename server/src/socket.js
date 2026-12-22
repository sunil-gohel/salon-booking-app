// Socket.io for the owner dashboard (docs/08 §4). The browser connects straight to the
// Render URL, where our cookies are not sent, so it shows the 60-second token from endpoint 18.
import { Server } from 'socket.io'
import { readToken } from './lib/auth.js'
import { clientUrl } from './lib/clientUrl.js'
import { salonRoom, setIo } from './services/events.js'

export function attachSocket(httpServer, { register = true } = {}) {
  // CLIENT_URL missing → false: no cross-origin page is allowed at all.
  const io = new Server(httpServer, { cors: { origin: clientUrl() || false } })

  io.use((socket, next) => {
    const p = readToken(socket.handshake.auth?.token, 'socket')
    if (!p?.salonId) return next(new Error('UNAUTHENTICATED'))
    socket.data.salonId = p.salonId
    next()
  })
  // The room comes from the signed token only, never from what the client asks for.
  io.on('connection', (socket) => { socket.join(salonRoom(socket.data.salonId)) })

  if (register) setIo(io)
  return io
}
