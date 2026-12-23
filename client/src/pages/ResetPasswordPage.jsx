// O1 · The new password, from the link in the email: /owner/reset-password#token=… Notes: docs/figma-notes-o1-o3.md
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AuthPage, NEW_PASSWORD_HELP, PASSWORD_RULE, PasswordInput } from '../components/AuthParts.jsx'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { api } from '../lib/api.js'

const [message, isPassword] = PASSWORD_RULE

export function Component() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const inLink = new URLSearchParams(hash.slice(1)).get('token')
  const [kept, setKept] = useState(null)
  const token = inLink ?? kept
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const [dead, setDead] = useState(false) // the server does not take this link
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const field = useRef(null)
  const banner = useRef(null)
  const noLink = dead || !token

  // The token leaves the address right away: not in a screenshot, the history or a copied address. It stays in memory only.
  useEffect(() => {
    if (!hash) return
    if (inLink) {
      setKept(inLink)
      setDead(false) // a newer link, opened in the same tab
      setFailure(null)
    }
    navigate('/owner/reset-password', { replace: true })
  }, [hash, inLink, navigate])
  useEffect(() => { if (dead || failure) banner.current?.focus() }, [dead, failure])

  async function submit(e) {
    e.preventDefault()
    if (sending.current) return
    setFailure(null)
    const refuse = () => { setWrong(true); field.current.focus() }
    if (!isPassword(password)) return refuse()
    sending.current = true
    setBusy(true)
    try {
      await api.post('/auth/reset-password', { token, password })
      navigate('/owner/login', { replace: true, state: { passwordChanged: true } })
    } catch (err) {
      sending.current = false
      setBusy(false)
      if (err.code === 'RESET_LINK_INVALID') setDead(true)
      else if (err.code === 'VALIDATION_ERROR') refuse()
      else setFailure(err.message)
    }
  }
  return (
    <AuthPage title="Choose a new password">
      {noLink ? (
        <>
          <Banner variant="error" titleRef={banner} title="This link does not work any more" message="A link works once and for 30 minutes, and only the newest one counts. If you have changed your password with it already, log in." />
          <ButtonLink to="/owner/forgot-password">Send a new link</ButtonLink>
          <ButtonLink variant="ghost" to="/owner/login">Back to log in</ButtonLink>
        </>
      ) : (
        <>
          {failure && <Banner variant="error" titleRef={banner} title="Could not save your password" message={failure} />}
          <p className="text-text-secondary">After this you are logged out on every phone and computer. Then log in with the new password.</p>
          <form noValidate onSubmit={submit} className="flex flex-col gap-4">
            <PasswordInput
              ref={field} label="New password" autoComplete="new-password" helperText={NEW_PASSWORD_HELP}
              value={password} error={wrong && message} onChange={(e) => { setPassword(e.target.value); setWrong(false) }}
            />
            <Button type="submit" loading={busy} loadingLabel="Saving…">Save new password</Button>
          </form>
        </>
      )}
    </AuthPage>
  )
}
