// "Only my own salon" lookups for every /api/owner route (docs/08 §1.2 owner scoping).
// The salon always comes from req.owner.salonId (the login token), never from the client.
import mongoose from 'mongoose'
import { Salon } from '../models/index.js'
import { notFound } from './errors.js'

export async function ownSalon(req) {
  const salon = await Salon.findById(req.owner.salonId)
  if (!salon) throw notFound('Salon not found')
  return salon
}

// Finds a document of THIS salon. Another salon's id, or an id that is not an
// ObjectId at all, gets the same 404, so ids cannot be probed. `extra` narrows
// the query further (e.g. statuses the owner may see).
export async function ownDoc(Model, req, label, extra = {}) {
  const { id } = req.params
  const doc = mongoose.isValidObjectId(id)
    ? await Model.findOne({ ...extra, _id: id, salonId: req.owner.salonId })
    : null
  if (!doc) throw notFound(`${label} not found`)
  return doc
}
