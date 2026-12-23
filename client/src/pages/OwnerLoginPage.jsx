// O1 · Log in and Sign up: one page, two addresses. Notes: docs/figma-notes-o1-o3.md
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { api } from '../lib/api.js'
import { formatTime } from '../lib/format.js'
import { safeNext } from '../lib/owner.js'

// In the order of the page: the first wrong one gets the focus. The same rules as on the server.
const FIELDS = {
  name: ['Enter your name', (v) => v.trim()],
  salonName: ['Enter the name of your salon', (v) => v.trim()],
  email: ['Enter an email like name@example.com', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())],
  password: ['Use 8 to 72 characters', (v) => v.length >= 8 && v.length <= 72],
}
const EMPTY = { name: '', salonName: '', email: '', password: '' }
const MINUTE = 60_000

function loginProblem(err) {
  if (err.code === 'INVALID_CREDENTIALS') return { title: 'Email or password is wrong', message: 'Check both and try again.' }
  if (err.code === 'ACCOUNT_LOCKED') {
    const { retryAt, timezone } = err.details
    // Rounded up: at 7:42:00 a lock until 7:42:30 would still say no.
    const at = retryAt && timezone && formatTime(Math.ceil(Date.parse(retryAt) / MINUTE) * MINUTE, timezone)
    return { title: at ? `Too many tries. Try again at ${at}` : 'Too many tries. Try again in 10 minutes' }
  }
  if (err.code === 'RATE_LIMITED') return { title: 'Too many tries', message: 'Please wait a few minutes, then try again.' }
  return { title: 'Could not log in', message: err.message }
}

function Tab({ to, current, children }) {
  return (
    <Link
      to={to}
      replace
      aria-current={current ? 'page' : undefined}
      className={`flex min-h-[2.75rem] flex-1 items-center justify-center rounded-sm text-body-strong outline-border-focus focused:outline-width-strong focused:outline-offset-2 ${current ? 'bg-bg-surface' : 'text-text-secondary'}`}
    >
      {children}
    </Link>
  )
}

function PasswordInput({ shown, onToggle, ...rest }) {
  return (
    <Input
      label="Password"
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={onToggle} className="-mr-3 min-h-[2.75rem] shrink-0 cursor-pointer rounded-sm px-3 text-label-button text-text-brand outline-border-focus focused:outline-width-strong focused:-outline-offset-2">
          {shown ? 'Hide' : 'Show'}
        </button>
      }
      {...rest}
    />
  )
}

export function Component() {
  const signup = useLocation().pathname.endsWith('/signup')
  const { search } = useLocation() // ?next=… goes along when switching between the two
  const next = safeNext(useSearchParams()[0].get('next'))
  const navigate = useNavigate()
  const [values, setValues] = useState(EMPTY)
  const [shown, setShown] = useState(false)
  const [wrong, setWrong] = useState({}) // field → message
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const inputs = useRef({})

  // Already logged in, e.g. from a bookmark. Any other answer: stay here, the form is right.
  useEffect(() => {
    let current = true
    api.get('/auth/me').then(() => { if (current && !sending.current) navigate(next, { replace: true }) }, () => {})
    return () => { current = false }
  }, [navigate, next])

  const field = (name) => ({
    value: values[name],
    onChange: (e) => { setValues({ ...values, [name]: e.target.value }); setWrong({ ...wrong, [name]: undefined }) },
    error: signup ? wrong[name] : undefined,
    ref: (el) => { inputs.current[name] = el },
  })
  function refuse(messages) {
    setWrong(messages)
    inputs.current[Object.keys(FIELDS).find((f) => messages[f])]?.focus()
  }

  async function submit(e) {
    e.preventDefault()
    if (sending.current) return
    setFailure(null)
    if (signup) {
      const bad = Object.entries(FIELDS).filter(([name, [, ok]]) => !ok(values[name]))
      if (bad.length) return refuse(Object.fromEntries(bad.map(([name, [message]]) => [name, message])))
    } else if (!values.email.trim() || !values.password) {
      setFailure({ title: 'Enter your email and password' })
      return inputs.current[values.email.trim() ? 'password' : 'email'].focus()
    }
    sending.current = true
    setBusy(true)
    const { name, salonName, password } = values
    const email = values.email.trim()
    try {
      await api.post(signup ? '/auth/signup' : '/auth/login', signup ? { name: name.trim(), salonName: salonName.trim(), email, password } : { email, password })
      navigate(signup ? '/owner/setup' : next, { replace: true })
    } catch (err) {
      sending.current = false
      setBusy(false)
      if (!signup) {
        setFailure(loginProblem(err))
        inputs.current.password.focus()
      } else if (err.code === 'EMAIL_TAKEN') refuse({ email: err.message })
      else if (err.code === 'VALIDATION_ERROR' && err.details.fields?.some((f) => FIELDS[f])) refuse(Object.fromEntries(err.details.fields.filter((f) => FIELDS[f]).map((f) => [f, FIELDS[f][0]])))
      else setFailure(err.code === 'RATE_LIMITED' ? loginProblem(err) : { title: 'Could not create your account', message: err.message })
    }
  }

  const password = <PasswordInput shown={shown} onToggle={() => setShown(!shown)} autoComplete={signup ? 'new-password' : 'current-password'} helperText={signup ? 'At least 8 characters, so nobody can guess it' : undefined} {...field('password')} />
  return (
    <main className="mx-auto flex w-full max-w-customer flex-col gap-4 px-4 py-8">
      <div className="flex flex-col gap-2">
        <p className="text-text-secondary">SalonBook · for owners</p>
        <h1 className="text-heading-h1">{signup ? 'Get your salon online' : 'Welcome back'}</h1>
      </div>
      <nav aria-label="Account" className="flex gap-1 rounded-md bg-bg-subtle p-1">
        <Tab to={`/owner/login${search}`} current={!signup}>Log in</Tab>
        <Tab to={`/owner/signup${search}`} current={signup}>Sign up</Tab>
      </nav>
      {failure && <Banner variant="error" title={failure.title} message={failure.message} />}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {signup && (
          <>
            <Input label="Your name" autoComplete="name" helperText="For your account only, customers don't see it" {...field('name')} />
            <Input label="Salon name" autoComplete="organization" helperText="Customers see it, and it is used in your booking link" {...field('salonName')} />
          </>
        )}
        <Input label="Email" type="email" inputMode="email" autoCapitalize="none" autoComplete={signup ? 'email' : 'username'} helperText={signup ? 'You log in with it' : undefined} {...field('email')} />
        {password}
        {!signup && <p className="text-caption text-text-secondary">After 5 wrong tries you have to wait 10 minutes.</p>}
        <Button type="submit" loading={busy} loadingLabel={signup ? 'Creating your account…' : 'Logging in…'}>{signup ? 'Create account · free' : 'Log in'}</Button>
      </form>
      {signup && <p className="text-caption text-text-secondary">Free, no card needed. Next: your opening hours, services and stylists.</p>}
    </main>
  )
}
