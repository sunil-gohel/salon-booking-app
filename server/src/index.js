import { createServer } from 'node:http'
import { createApp } from './app.js'
import { connectDB } from './db.js'
import { isDemoMode, readyDemo } from './services/demoSalon.js'
import { attachSocket } from './socket.js'

const PORT = process.env.PORT || 4100

try {
  await connectDB(process.env.MONGODB_URI)
} catch (err) {
  console.error(`Could not connect to MongoDB: ${err.message}`)
  process.exit(1)
}

// One http server for both: Express answers /api and /jobs, Socket.io answers /socket.io.
const server = createServer(createApp())
attachSocket(server)
server.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`)
  // Render's free server starts again after every sleep: a good moment to look after the demo salon.
  if (isDemoMode()) readyDemo().then(() => console.log('Demo salon is ready'), (err) => console.error(`Demo salon: ${err.message}`))
})
