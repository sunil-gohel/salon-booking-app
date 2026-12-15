import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { TimeBlock } from './index.js'

// Integration test: a real MongoDB runs in memory (free, no Atlas needed).
// The first run downloads the MongoDB binary once, so it can take a while.
let mongod

beforeAll(async () => {
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  await TimeBlock.init() // wait until the unique index really exists
}, 120_000)

afterAll(async () => {
  await mongoose.disconnect()
  await mongod?.stop()
})

beforeEach(async () => {
  await TimeBlock.deleteMany({})
})

const shreya = new mongoose.Types.ObjectId()
const ravi = new mongoose.Types.ObjectId()
const tenThirtyIST = new Date('2026-12-15T05:00:00.000Z') // 10:30 am IST
const inTenMinutes = () => new Date(Date.now() + 10 * 60 * 1000)

const block = (staffId, start = tenThirtyIST) => ({
  staffId,
  start,
  bookingId: new mongoose.Types.ObjectId(),
  expiresAt: inTenMinutes(),
})

describe('timeblocks unique index (no double booking)', () => {
  it('rejects a second hold on the same stylist and the same 15 minutes', async () => {
    await TimeBlock.create(block(shreya)) // first customer wins

    // Second customer, same stylist, same time → the database says no.
    await expect(TimeBlock.create(block(shreya))).rejects.toMatchObject({ code: 11000 })
    expect(await TimeBlock.countDocuments({ staffId: shreya })).toBe(1)
  })

  it('allows another stylist at the same time (slot = a stylist\'s time)', async () => {
    await TimeBlock.create(block(shreya))
    await TimeBlock.create(block(ravi))

    expect(await TimeBlock.countDocuments({ start: tenThirtyIST })).toBe(2)
  })

  it('rejects a block that is not on the 15-minute grid', async () => {
    const tenThirtySeven = new Date('2026-12-15T05:07:00.000Z')

    await expect(TimeBlock.create(block(shreya, tenThirtySeven))).rejects.toThrow(
      /15-minute boundary/,
    )
  })
})
