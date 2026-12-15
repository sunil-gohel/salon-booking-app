import mongoose from 'mongoose'

// Connects Mongoose to MongoDB (Atlas in dev/prod, in-memory in tests).
export async function connectDB(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is missing. Copy server/.env.example to server/.env and fill it in.')
  }
  await mongoose.connect(uri)
  console.log(`MongoDB connected: ${mongoose.connection.name}`)
}

export function isDBConnected() {
  return mongoose.connection.readyState === 1
}
