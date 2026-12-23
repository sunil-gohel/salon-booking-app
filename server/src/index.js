import { createServer } from 'node:http'
import { createApp } from './app.js'
import { connectDB } from './db.js'
import { envProblems } from './lib/env.js'
import { isDemoMode, readyDemo } from './services/demoSalon.js'
import { attachSocket } from './socket.js'

const PORT = process.env.PORT || 4100

const problems = envProblems()
if (problems.length) {
  console.error(`The server did not start:\n${problems.map((p) => `- ${p}`).join('\n')}\nLocal: server/.env. On Render: Environment.`)
  process.exit(1)
}

try {
  await connectDB(process.env.MONGODB_URI)
} catch (err) {
  // The message can hold parts of MONGODB_URI (host, or a password with an "@" in it): the kind of error is enough.
  console.error(`Could not connect to MongoDB (${err.name}). Check MONGODB_URI and Network Access in Atlas.`)
  process.exit(1)
}

// Before the first request: a visitor who wakes the server after midnight must not see the demo salon
// while it is rebuilt (it is not live then, so the page would say "Salon not found").
// A demo that fails is no reason to keep the other salons closed.
if (isDemoMode()) await readyDemo().then(() => console.log('Demo salon is ready'), (err) => console.error(`Demo salon: ${err.message}`))

// One http server for both: Express answers /api and /jobs, Socket.io answers /socket.io.
const server = createServer(createApp())
attachSocket(server)
server.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`))
