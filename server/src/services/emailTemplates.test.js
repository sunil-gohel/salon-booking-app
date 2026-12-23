import { describe, expect, it } from 'vitest'
import { colors } from '../../../client/tailwind.config.js'
import { passwordReset } from './emailTemplates.js'

describe('passwordReset, as designed', () => {
  const link = 'https://salon.test/owner/reset-password#token=secret-token'
  const mail = passwordReset({ email: 'asha@example.com', link, minutes: 30 })
  const words = ['Someone asked for a new password for asha@example.com.', 'The link works once and for 30 minutes.', 'Was it not you? Then do nothing. Your password stays the same.']

  it('HTML and plain text say the same', () => {
    expect(mail.subject).toBe('Choose a new SalonBook password')
    expect(mail.text).toBe(`${words[0]}\n\nChoose a new password: ${link}\n\n${words[1]}\n\n${words[2]}\n`)
    for (const w of [...words, 'SalonBook</p>', '<h1', `<a href="${link}"`, '>Choose a new password</a>']) expect(mail.html).toContain(w)
  })

  it('the logo comes from our own site, without the token; nothing else is loaded', () => {
    expect([...mail.html.matchAll(/src="([^"]*)"/g)].map((m) => m[1])).toEqual(['https://salon.test/icons/icon-192.png'])
    expect(mail.html.match(/secret-token/g)).toHaveLength(1)
  })

  it('an email address cannot bring its own HTML', () => {
    expect(passwordReset({ email: '"<b>x</b>"@example.com', link, minutes: 30 }).html).not.toContain('<b>')
  })

  it('only colours of the design system', () => {
    const tokens = Object.values(colors)
    for (const c of mail.html.match(/#[0-9A-F]{6}/g)) expect(tokens).toContain(c)
  })
})
