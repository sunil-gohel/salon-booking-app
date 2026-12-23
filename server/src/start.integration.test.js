// The real start file in its own process: the demo salon is ready before the first request is answered.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { TEST_ENV } from './test/harness.js'

let mongod, child
beforeAll(async () => { mongod = await MongoMemoryServer.create() }, 120_000)
afterEach(() => { child?.kill() })
afterAll(async () => { await mongod?.stop() })

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)) })
})

/** Starts the API and waits until it takes requests. */
async function start(db) {
  const port = await freePort()
  child = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: { PATH: process.env.PATH, ...TEST_ENV, PORT: String(port), DEMO_MODE: 'true', MONGODB_URI: mongod.getUri(db) },
  })
  let log = ''
  await new Promise((resolve, reject) => {
    const read = (chunk) => { log += chunk; if (log.includes('API running')) resolve() }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('exit', () => reject(new Error(`stopped: ${log}`)))
  })
  return { log, get: (path) => fetch(`http://127.0.0.1:${port}/api${path}`) }
}

it('an empty database: the very first request already finds the demo salon', async () => {
  const { log, get } = await start('empty')
  expect(log.indexOf('Demo salon is ready')).toBeGreaterThan(-1)
  expect(log.indexOf('Demo salon is ready')).toBeLessThan(log.indexOf('API running'))
  expect((await get('/salons/glow-unisex')).status).toBe(200)
}, 30_000)

it('the demo cannot be made: the API starts all the same', async () => {
  const other = await mongoose.createConnection(mongod.getUri('taken')).asPromise()
  await other.collection('salons').createIndex({ slug: 1 }, { unique: true })
  await other.collection('salons').insertOne({ slug: 'glow-unisex' }) // the address belongs to another salon
  await other.close()
  const { log, get } = await start('taken')
  expect(log).toContain('Demo salon: ')
  expect(log).not.toContain('is ready')
  expect((await get('/health')).status).toBe(200)
}, 30_000)
