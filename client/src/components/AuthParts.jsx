// What the pages without a login share: Log in, Sign up, Forgot password, new password (O1).
import { useState } from 'react'
import { Input } from './Input.jsx'

/** The same rules as on the server: [message, check]. */
export const EMAIL_RULE = ['Enter an email like name@example.com', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())]
export const PASSWORD_RULE = ['Use 8 to 72 characters', (v) => v.length >= 8 && v.length <= 72]
export const NEW_PASSWORD_HELP = 'At least 8 characters, so nobody can guess it'

export const AuthPage = ({ title, children }) => (
  <main className="mx-auto flex w-full max-w-customer flex-col gap-4 px-4 py-8">
    <div className="flex flex-col gap-2">
      <p className="text-text-secondary">SalonBook · for owners</p>
      <h1 className="text-heading-h1">{title}</h1>
    </div>
    {children}
  </main>
)

export function PasswordInput(props) {
  const [shown, setShown] = useState(false)
  return (
    <Input
      label="Password"
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)} className="-mr-3 min-h-[2.75rem] shrink-0 cursor-pointer rounded-sm px-3 text-label-button text-text-brand outline-border-focus focused:outline-width-strong focused:-outline-offset-2">
          {shown ? 'Hide' : 'Show'}
        </button>
      }
      {...props}
    />
  )
}
