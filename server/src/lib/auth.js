// Owner login tokens and cookies (docs/08 §1.2).
// access  = JWT, 15 min, sent to every /api route
// refresh = JWT, 7 days, sent only to /api/auth (smaller attack surface)
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Owner } from '../models/index.js'
import { ApiError } from './errors.js'

export const ACCESS_MS = 15 * 60 * 1000
export const REFRESH_MS = 7 * 24 * 60 * 60 * 1000
const BCRYPT_COST = 10 // ~70 ms per hash: slow for attackers, fine for one login

function secret(name) {
  const s = process.env[name]
  if (!s) throw new Error(`${name} is missing in server/.env`)
  return s
}

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST)
export const checkPassword = (password, hash) => bcrypt.compare(password, hash)

// Used when the email is unknown, so "no such email" takes as long as "wrong password".
let dummyHash
export async function burnPasswordTime(password) {
  dummyHash ??= await bcrypt.hash('not-a-real-password', BCRYPT_COST)
  await bcrypt.compare(password, dummyHash)
}

// Every token carries tv = tokenVersion. "Log out everywhere" raises it in the database,
// so all older tokens stop working at once (see ownerOf).
export const signAccess = (owner) =>
  jwt.sign({ sub: String(owner._id), salonId: String(owner.salonId), tv: owner.tokenVersion, typ: 'access' }, secret('JWT_ACCESS_SECRET'), { expiresIn: ACCESS_MS / 1000 })

export const signRefresh = (owner) =>
  jwt.sign({ sub: String(owner._id), tv: owner.tokenVersion, typ: 'refresh' }, secret('JWT_REFRESH_SECRET'), { expiresIn: REFRESH_MS / 1000 })

// 60-second token the browser hands to Socket.io (cookies don't reach Render directly).
export const signSocket = (owner) =>
  jwt.sign({ sub: String(owner._id), salonId: String(owner.salonId), tv: owner.tokenVersion, typ: 'socket' }, secret('JWT_ACCESS_SECRET'), { expiresIn: 60 })

// Returns the payload, or null for missing / expired / forged / wrong-type tokens.
export function readToken(token, kind) {
  if (!token) return null
  try {
    const p = jwt.verify(token, secret(kind === 'refresh' ? 'JWT_REFRESH_SECRET' : 'JWT_ACCESS_SECRET'), { algorithms: ['HS256'] })
    return p.typ === kind ? p : null
  } catch {
    return null
  }
}

// The owner a token belongs to, or null when the account is gone or logged out everywhere since.
// One small read by _id per request: that is the price for "at once" instead of "within 15 minutes".
export async function ownerOf(payload) {
  const owner = payload && (await Owner.findById(payload.sub).lean())
  return owner && owner.tokenVersion === payload.tv ? owner : null
}

const cookieBase = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })

export function setAuthCookies(res, owner) {
  res.cookie('access', signAccess(owner), { ...cookieBase(), path: '/api', maxAge: ACCESS_MS })
  res.cookie('refresh', signRefresh(owner), { ...cookieBase(), path: '/api/auth', maxAge: REFRESH_MS })
}

export function clearAuthCookies(res) {
  res.clearCookie('access', { ...cookieBase(), path: '/api' })
  res.clearCookie('refresh', { ...cookieBase(), path: '/api/auth' })
}

// Guard for /api/owner/* and /api/auth/me. Sets req.owner = { id, salonId, tokenVersion, isDemo }.
// Every owner query must filter by req.owner.salonId (docs/08 §1.2 owner scoping).
export async function requireOwner(req, res, next) {
  const owner = await ownerOf(readToken(req.cookies?.access, 'access'))
  if (!owner) throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in again')
  req.owner = { id: String(owner._id), salonId: String(owner.salonId), tokenVersion: owner.tokenVersion, isDemo: owner.isDemo === true }
  next()
}
