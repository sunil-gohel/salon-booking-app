// Log out, on every owner page: in the sidebar (Account), on a phone behind the menu button (AccountMenu).
import { Menu } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { Sheet } from './Sheet.jsx'

function LogOut({ buttonClass = '', noteClass = '' }) {
  const navigate = useNavigate()
  const noteId = useId()
  const sending = useRef(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const logOut = (path, name) => async () => {
    if (sending.current) return
    sending.current = true
    setBusy(name)
    setError(null)
    try {
      await api.post(path)
    } catch (err) {
      if (err.code !== 'UNAUTHENTICATED') { // that one means: logged out already
        sending.current = false
        setBusy(null)
        return setError(err.message)
      }
    }
    navigate('/owner/login', { replace: true })
  }
  return (
    <>
      {error && <Banner variant="error" title="You are still logged in" message={error} />}
      <Button variant="ghost" className={buttonClass} loading={busy === 'one'} loadingLabel="Logging out…" onClick={logOut('/auth/logout', 'one')}>Log out</Button>
      <Button variant="ghost" className={buttonClass} aria-describedby={noteId} loading={busy === 'all'} loadingLabel="Logging out…" onClick={logOut('/auth/logout?all=true', 'all')}>Log out everywhere</Button>
      <p id={noteId} className={`text-caption text-text-secondary ${noteClass}`}>“Log out everywhere” signs out every phone and laptop right away.</p>
    </>
  )
}

/** The end of the sidebar. -ml-3: the words start where the icons of the links above do. */
export const Account = ({ email }) => (
  <section aria-label="Account" className="flex flex-col items-start gap-1">
    <p className="max-w-full px-3 text-caption break-words text-text-secondary">{email}</p>
    <LogOut buttonClass="-ml-3" noteClass="px-3" />
  </section>
)

/** @param {() => void} [onOpen]  @param {() => void} [onClose]  e.g. to hold back toasts meanwhile */
export function AccountMenu({ salonName, email, onOpen, onClose }) {
  const headingId = useId()
  const button = useRef(null)
  const dialog = useRef(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton ref={button} className="-mr-2" icon={Menu} label="Account menu" aria-haspopup="dialog" onClick={() => { setOpen(true); onOpen?.() }} />
      {open && (
        <Sheet ref={dialog} labelledBy={headingId} onClose={() => { setOpen(false); button.current?.focus(); onClose?.() }}>
          <div className="flex flex-col items-start gap-3">
            <div className="max-w-full min-w-0">
              <h2 id={headingId} className="text-heading-h2 break-words">{salonName}</h2>
              <p className="text-caption break-words text-text-secondary">{email}</p>
            </div>
            <ButtonLink variant="ghost" to="/owner/services">Services</ButtonLink>
            <ButtonLink variant="ghost" to="/owner/staff">Staff</ButtonLink>
            <ButtonLink variant="ghost" to="/owner/settings">Salon settings</ButtonLink>
            <ButtonLink variant="ghost" to="/owner/share">Share booking link</ButtonLink>
            {/* A line between them, so that nobody logs out by mistake. */}
            <hr className="w-full border-t border-border-default" />
            <LogOut />
            {/* Esc and a tap outside close it. This one is for screen readers on a phone; it shows when it has the focus. */}
            <div className="sr-only child-focused:not-sr-only"><Button variant="secondary" onClick={() => dialog.current.close()}>Close</Button></div>
          </div>
        </Sheet>
      )}
    </>
  )
}
