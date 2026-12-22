// Socket.io for the owner dashboard (docs/08 §4). The browser connects straight to the
// Render URL, where our cookies are not sent, so it shows the 60-second token from endpoint 18.
import { Server } from 'socket.io'
import { ownerOf, readToken } from './lib/auth.js'
import { clientUrl } from './lib/clientUrl.js'
import { ownerRoom, salonRoom, setIo } from './services/events.js'

export function attachSocket(httpServer, { register = true } = {}) {
  // CLIENT_URL missing → false: no cross-origin page is allowed at all.
  const io = new Server(httpServer, { cors: { origin: clientUrl() || false } })

  io.use(async (socket, next) => {
    try {
      const owner = await ownerOf(readToken(socket.handshake.auth?.token, 'socket'))
      if (!owner) return next(new Error('UNAUTHENTICATED'))
      socket.data.rooms = [salonRoom(owner.salonId), ownerRoom(owner._id)]
      next()
    } catch (err) {
      console.error(`Socket login failed: ${err.message}`)
      next(new Error('UNAUTHENTICATED')) // the client tries again after a while
    }
  })
  // The rooms come from the owner the signed token belongs to, never from what the client asks for.
  io.on('connection', (socket) => { socket.join(socket.data.rooms) })

  if (register) setIo(io)
  return io
}
