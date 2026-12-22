// Owner auth endpoints 13–18 (docs/08 §2.4). Screen O1, app start, O3.
import { Router } from 'express'
import { Owner, Salon } from '../models/index.js'
import { ApiError, badRequest } from '../lib/errors.js'
import {
  burnPasswordTime, checkPassword, clearAuthCookies, hashPassword, ownerOf, readToken,
  requireOwner, setAuthCookies, signSocket,
} from '../lib/auth.js'
import { rateLimit } from '../lib/rateLimit.js'
import { disconnectOwner } from '../services/events.js'

export const MAX_FAILED_LOGINS = 5
export const LOCK_MS = 10 * 60 * 1000 // "After 5 tries, wait 10 minutes"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const invalidLogin = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is wrong')
const unauthenticated = () => new ApiError(401, 'UNAUTHENTICATED', 'Please log in again')

// The timezone goes along: O1 says "Try again at 7:42 pm" on the salon's clock, and nobody is logged in yet.
async function accountLocked(owner, retryAt) {
  const salon = await Salon.findById(owner.salonId, { timezone: 1 }).lean()
  return new ApiError(423, 'ACCOUNT_LOCKED', 'Too many wrong tries. Please wait 10 minutes.', { retryAt, timezone: salon?.timezone })
}

// "Glow Studio!" → "glow-studio"; adds -2, -3 … if the slug is taken.
export async function uniqueSlug(name) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'salon'
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`
    if (!(await Salon.exists({ slug }))) return slug
  }
}

const ownerView = (owner, salon) => ({
  owner: { id: String(owner._id), name: owner.name, email: owner.email, phone: owner.phone },
  salon: salon && {
    id: String(salon._id), name: salon.name, slug: salon.slug, isLive: salon.isLive,
    timezone: salon.timezone, area: salon.address?.area, city: salon.address?.city, // the frame of every owner page
  },
})

export function authRouter({ authLimit = { max: 10, windowMs: 10 * 60 * 1000 } } = {}) {
  const router = Router()
  const limited = rateLimit(authLimit)

  // 13. Sign up: owner + empty salon (isLive false until onboarding O2 is done)
  router.post('/signup', limited, async (req, res) => {
    const { name, email, password, salonName, phone } = req.body ?? {}
    const bad = []
    if (!name?.trim()) bad.push('name')
    if (!EMAIL.test(email ?? '')) bad.push('email')
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) bad.push('password') // bcrypt reads max 72 bytes
    if (!salonName?.trim()) bad.push('salonName')
    if (bad.length) throw badRequest('Please check the highlighted fields', bad)

    const cleanEmail = email.trim().toLowerCase()
    if (await Owner.exists({ email: cleanEmail })) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Log in instead.')

    const salon = await Salon.create({ name: salonName.trim(), slug: await uniqueSlug(salonName), isLive: false })
    let owner
    try {
      owner = await Owner.create({ name: name.trim(), email: cleanEmail, phone: phone?.trim(), passwordHash: await hashPassword(password), salonId: salon._id })
    } catch (err) {
      await Salon.deleteOne({ _id: salon._id }) // no orphan salon if two signups race on one email
      if (err?.code === 11000) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Log in instead.')
      throw err
    }
    setAuthCookies(res, owner)
    res.status(201).json(ownerView(owner, salon))
  })

  // 14. Log in, with lockout after 5 wrong passwords
  router.post('/login', limited, async (req, res) => {
    const { email, password } = req.body ?? {}
    if (!EMAIL.test(email ?? '') || typeof password !== 'string' || !password) throw badRequest('Enter your email and password', ['email', 'password'])

    const owner = await Owner.findOne({ email: email.trim().toLowerCase() })
    if (!owner) {
      await burnPasswordTime(password)
      throw invalidLogin()
    }
    const now = new Date()
    if (owner.lockedUntil > now) {
      throw await accountLocked(owner, owner.lockedUntil)
    }
    if (!(await checkPassword(password, owner.passwordHash))) {
      // $inc is atomic, so parallel wrong tries all count
      const updated = await Owner.findOneAndUpdate({ _id: owner._id }, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' })
      if (updated.failedLogins >= MAX_FAILED_LOGINS) {
        const retryAt = new Date(now.getTime() + LOCK_MS)
        await Owner.updateOne({ _id: owner._id }, { $set: { lockedUntil: retryAt, failedLogins: 0 } })
        throw await accountLocked(owner, retryAt)
      }
      throw invalidLogin()
    }
    if (owner.failedLogins || owner.lockedUntil) await Owner.updateOne({ _id: owner._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } })
    setAuthCookies(res, owner)
    res.json(ownerView(owner, await Salon.findById(owner.salonId).lean()))
  })

  // 15. New access cookie from the refresh cookie (client calls this once after a 401)
  router.post('/refresh', async (req, res) => {
    const p = readToken(req.cookies?.refresh, 'refresh')
    const owner = await ownerOf(p)
    if (!owner) {
      clearAuthCookies(res)
      throw unauthenticated()
    }
    setAuthCookies(res, owner) // sliding 7 days
    res.json({ ok: true })
  })

  // 16. Log out; ?all=true logs out every device by bumping tokenVersion
  router.post('/logout', async (req, res) => {
    if (req.query.all === 'true') {
      const p = readToken(req.cookies?.refresh, 'refresh')
      if (!p) throw unauthenticated()
      await Owner.updateOne({ _id: p.sub, tokenVersion: p.tv }, { $inc: { tokenVersion: 1 } })
      disconnectOwner(p.sub)
    }
    clearAuthCookies(res)
    res.status(204).end()
  })

  // 17. Who is logged in (app start)
  router.get('/me', requireOwner, async (req, res) => {
    const owner = await Owner.findById(req.owner.id).lean()
    if (!owner) throw unauthenticated()
    res.json(ownerView(owner, await Salon.findById(owner.salonId).lean()))
  })

  // 18. Short token for the Socket.io connection
  router.get('/socket-token', requireOwner, (req, res) => {
    res.json({ token: signSocket({ ...req.owner, _id: req.owner.id }), expiresIn: 60 })
  })

  return router
}
