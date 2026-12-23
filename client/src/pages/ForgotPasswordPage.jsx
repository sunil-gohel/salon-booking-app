// O1 · Forgot password: asks for the email. Notes: docs/figma-notes-o1-o3.md
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { AuthPage, EMAIL_RULE } from '../components/AuthParts.jsx'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { api } from '../lib/api.js'

const [message, isEmail] = EMAIL_RULE

export function Component() {
  const [email, setEmail] = useState(useLocation().state?.email ?? '') // typed on the login page already
  const [wrong, setWrong] = useState(false)
  const [answer, setAnswer] = useState(null) // { said } or { problem }
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const field = useRef(null)
  const banner = useRef(null)
  useEffect(() => { if (answer) banner.current.focus() }, [answer])

  async function submit(e) {
    e.preventDefault()
    if (sending.current) return
    if (!isEmail(email)) {
      setWrong(true)
      return field.current.focus()
    }
    sending.current = true
    setBusy(true)
    try {
      setAnswer({ said: (await api.post('/auth/forgot-password', { email: email.trim() })).message })
    } catch (err) {
      setAnswer({ problem: err.message })
    }
    sending.current = false
    setBusy(false)
  }
  return (
    <AuthPage title="Forgot your password?">
      {answer?.said && <Banner variant="success" titleRef={banner} title={answer.said} message="It works once and for 30 minutes. Nothing there? Look in your spam folder, and check the email below." />}
      {answer?.problem && <Banner variant="error" titleRef={banner} title="Could not send the link" message={answer.problem} />}
      {!answer?.said && <p className="text-text-secondary">Enter the email you log in with. We send you a link to choose a new password.</p>}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Input
          ref={field} label="Email" type="email" inputMode="email" autoCapitalize="none" autoComplete="username"
          value={email} error={wrong && message} onChange={(e) => { setEmail(e.target.value); setWrong(false) }}
        />
        <Button type="submit" loading={busy} loadingLabel="Sending…">{answer?.said ? 'Send again' : 'Send link'}</Button>
      </form>
      <ButtonLink variant="ghost" to="/owner/login">Back to log in</ButtonLink>
    </AuthPage>
  )
}
