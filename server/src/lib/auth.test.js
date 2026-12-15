import { beforeAll, describe, expect, it } from 'vitest'
import jwt from 'jsonwebtoken'
import { checkPassword, hashPassword, readToken, requireOwner, signAccess, signRefresh, signSocket } from './auth.js'

beforeAll(() => {
  process.env.JWT_ACCESS_SECRET = 'access-secret'
  process.env.JWT_REFRESH_SECRET = 'refresh-secret'
})

const owner = { _id: 'o1', salonId: 's1', tokenVersion: 3 }

describe('passwords', () => {
  it('hashes and checks; the hash is not the password', async () => {
    const hash = await hashPassword('correct horse')
    expect(hash).not.toContain('correct horse')
    expect(await checkPassword('correct horse', hash)).toBe(true)
    expect(await checkPassword('wrong horse', hash)).toBe(false)
  })
})

describe('tokens', () => {
  it('access and refresh carry what the server needs', () => {
    expect(readToken(signAccess(owner), 'access')).toMatchObject({ sub: 'o1', salonId: 's1' })
    expect(readToken(signRefresh(owner), 'refresh')).toMatchObject({ sub: 'o1', tv: 3 })
  })

  it('a token of one kind is not accepted as another', () => {
    expect(readToken(signRefresh(owner), 'access')).toBeNull() // different secret
    expect(readToken(signSocket({ id: 'o1', salonId: 's1' }), 'access')).toBeNull() // same secret, wrong typ
  })

  it('rejects forged, expired and alg "none" tokens', () => {
    expect(readToken(jwt.sign({ sub: 'o1', typ: 'access' }, 'other-secret'), 'access')).toBeNull()
    expect(readToken(jwt.sign({ sub: 'o1', typ: 'access' }, 'access-secret', { expiresIn: -1 }), 'access')).toBeNull()
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"o1","typ":"access"}').toString('base64url')}.`
    expect(readToken(none, 'access')).toBeNull()
    expect(readToken(undefined, 'access')).toBeNull()
  })

  it('requireOwner sets req.owner or throws 401', () => {
    const req = { cookies: { access: signAccess(owner) } }
    let called = false
    requireOwner(req, {}, () => { called = true })
    expect(called).toBe(true)
    expect(req.owner).toEqual({ id: 'o1', salonId: 's1' })
    expect(() => requireOwner({ cookies: {} }, {}, () => {})).toThrow(expect.objectContaining({ status: 401, code: 'UNAUTHENTICATED' }))
  })
})
