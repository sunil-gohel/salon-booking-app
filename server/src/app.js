import express from 'express'
import { isDBConnected } from './db.js'

// Builds the Express app without starting it, so tests can import it
// without opening a port.
export function createApp() {
  const app = express()
  app.use(express.json())

  // Lets the client (and cron-job.org) check that the API is awake.
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, db: isDBConnected() })
  })

  return app
}
