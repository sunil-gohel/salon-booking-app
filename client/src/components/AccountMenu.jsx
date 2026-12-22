// Log out, on every owner page: in the sidebar (Account), on a phone behind the menu button (AccountMenu).
import { Menu, Settings, Share2, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api.js'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'
import { IconButton } from './IconButton.jsx'
import { NavItem } from './NavItem.jsx'
import { Sheet } from './Sheet.jsx'

export function Account({ email }) {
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
  // -ml-3: the words start where the icons of the links above do
  return (
    <section aria-label="Account" className="flex flex-col items-start gap-1">
      <p className="max-w-full px-3 text-caption break-words text-text-secondary">{email}</p>
      {error && <Banner variant="error" title="You are still logged in" message={error} />}
      <Button variant="ghost" className="-ml-3" loading={busy === 'one'} loadingLabel="Logging out…" onClick={logOut('/auth/logout', 'one')}>Log out</Button>
      <Button variant="ghost" className="-ml-3" aria-describedby={noteId} loading={busy === 'all'} loadingLabel="Logging out…" onClick={logOut('/auth/logout?all=true', 'all')}>Log out everywhere</Button>
      <p id={noteId} className="px-3 text-caption text-text-secondary">Also on all your other devices, right away.</p>
    </section>
  )
}

/** @param {() => void} [onOpen]  @param {() => void} [onClose]  e.g. to hold back toasts meanwhile */
export function AccountMenu({ email, onOpen, onClose }) {
  const headingId = useId()
  const button = useRef(null)
  const dialog = useRef(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton ref={button} className="-mr-2" icon={Menu} label="Account menu" aria-haspopup="dialog" onClick={() => { setOpen(true); onOpen?.() }} />
      {open && (
        <Sheet ref={dialog} labelledBy={headingId} onClose={() => { setOpen(false); button.current?.focus(); onClose?.() }}>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 id={headingId} className="text-heading-h2">Account</h2>
              <IconButton icon={X} label="Close" onClick={() => dialog.current.close()} />
            </div>
            <ul className="flex flex-col gap-1">
              <li><NavItem to="/owner/settings" icon={Settings}>Salon settings</NavItem></li>
              <li><NavItem to="/owner/share" icon={Share2}>Share booking link</NavItem></li>
            </ul>
            <Account email={email} />
          </div>
        </Sheet>
      )}
    </>
  )
}
