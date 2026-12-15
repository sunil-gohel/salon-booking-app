import express from 'express'
import { isDBConnected } from './db.js'
import { publicRouter } from './routes/public.js'
import { errorHandler, notFound } from './lib/errors.js'

// Builds the Express app without starting it, so tests can import it
// without opening a port.
export function createApp() {
  const app = express()
  app.use(express.json({ limit: '20kb' }))

  // Lets the client (and cron-job.org) check that the API is awake.
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, db: isDBConnected() })
  })

  app.use('/api', publicRouter)

  app.use('/api', () => { throw notFound('No such endpoint') })
  app.use(errorHandler)
  return app
}
