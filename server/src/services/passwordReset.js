// "Forgot password" (docs/08 #18a, #18b). The token is only in the email; the database keeps its hash,
// so a leaked database opens no account.
import { createHash, randomBytes } from 'node:crypto'
import { Owner } from '../models/index.js'
import { hashPassword } from '../lib/auth.js'
import { clientUrl } from '../lib/clientUrl.js'
import { inBackground, sendEmail } from './email.js'
import { passwordReset } from './emailTemplates.js'
import { disconnectOwner } from './events.js'

const RESET_MIN = 30

// A fast hash is enough here: 32 random bytes cannot be guessed, a password can.
const hashOf = (token) => createHash('sha256').update(token).digest('hex')

async function sendLink(email) {
  const token = randomBytes(32).toString('base64url')
  // One field per owner: a new link takes the place of the old one.
  const owner = await Owner.findOneAndUpdate(
    { email, isDemo: { $ne: true } }, // everybody shares the demo account: nobody may change its password
    { $set: { resetTokenHash: hashOf(token), resetExpiresAt: new Date(Date.now() + RESET_MIN * 60_000) } },
  ).lean()
  if (!owner) return
  // After the #: browsers never send that part to a server, so it is in no access log and no Referer.
  // From CLIENT_URL, never from the Host header: anyone can send another Host and would get the token.
  const link = `${clientUrl()}/owner/reset-password#token=${token}`
  await sendEmail({ ...passwordReset({ email: owner.email, link, minutes: RESET_MIN }), to: owner.email, personal: true })
}

/** Does all its work after the answer: neither the answer nor its time says if the account exists. */
export const requestReset = (email) => inBackground(sendLink(email))

/** @returns {Promise<boolean>} false: the link is wrong, too old, used, or a newer one was asked for */
export async function resetPassword(token, password) {
  if (typeof token !== 'string') return false
  const stillGood = () => ({ resetTokenHash: hashOf(token), resetExpiresAt: { $gt: new Date() }, isDemo: { $ne: true } })
  if (!(await Owner.exists(stillGood()))) return false // before the slow bcrypt
  const passwordHash = await hashPassword(password)
  // Checks and uses up the link in one step, so of two requests at once only one gets through.
  const owner = await Owner.findOneAndUpdate(stillGood(), {
    $set: { passwordHash, failedLogins: 0 },
    $inc: { tokenVersion: 1 }, // logs out every device
    $unset: { resetTokenHash: 1, resetExpiresAt: 1, lockedUntil: 1 },
  }).lean()
  if (!owner) return false
  disconnectOwner(String(owner._id))
  return true
}
