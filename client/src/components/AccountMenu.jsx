// Log out, on every owner page: in the sidebar (Account), on a phone behind the menu button (AccountMenu),
// together with the other pages. Figma: Overlays, "O3 · Menu (sheet)".
import { Menu } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { api } from '../lib/api.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { SHARED } from './DemoBanner.jsx'
import { IconButton } from './IconButton.jsx'
import { CURRENT_PAGE } from './NavItem.jsx'
import { OWNER_PAGES } from './ownerPages.js'
import { Sheet } from './Sheet.jsx'

/** Both ways to log out. The parent sets the layout. In the demo salon only this device. */
export function LogOut({ buttonClass = '', noteClass = '', isDemo = false }) {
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
      <Button variant="ghost" className={buttonClass} aria-describedby={noteId} disabled={isDemo} loading={busy === 'all'} loadingLabel="Logging out…" onClick={logOut('/auth/logout?all=true', 'all')}>Log out everywhere</Button>
      <p id={noteId} className={`text-caption text-text-secondary ${noteClass}`}>{isDemo ? `${SHARED} “Log out everywhere” is switched off.` : '“Log out everywhere” signs out every phone and laptop right away.'}</p>
    </>
  )
}

/** The end of the sidebar. -ml-3: the words start where the icons of the links above do. */
export const Account = ({ email, isDemo }) => (
  <section aria-label="Account" className="flex flex-col items-start gap-1">
    <p className="max-w-full px-3 text-caption break-words text-text-secondary">{email}</p>
    <LogOut buttonClass="-ml-3" noteClass="px-3" isDemo={isDemo} />
  </section>
)

const ROW = 'w-full justify-start'

/** @param {() => void} [onOpen]  @param {() => void} [onClose]  e.g. to hold back toasts meanwhile */
export function AccountMenu({ salon, email, onOpen, onClose }) {
  const headingId = useId()
  const button = useRef(null)
  const dialog = useRef(null)
  const [open, setOpen] = useState(false)
  const here = useLocation().pathname.replace(/\/$/, '')
  return (
    <>
      <IconButton ref={button} className="-mr-2" icon={Menu} label="Account menu" aria-haspopup="dialog" onClick={() => { setOpen(true); onOpen?.() }} />
      {open && (
        <Sheet ref={dialog} labelledBy={headingId} onClose={() => { setOpen(false); button.current?.focus(); onClose?.() }}>
          <div className="flex flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id={headingId} className="text-heading-h2 break-words">{salon.name}</h2>
              <p className="text-caption break-words text-text-secondary">{email}</p>
            </div>
            <nav aria-label="Salon">
              <ul className="flex flex-col gap-4">
                {OWNER_PAGES.map(([to, name, icon]) => {
                  const isHere = to === here // a tap on this one only closes the menu: you are there already
                  const current = isHere && { 'aria-current': 'page', onClick: (e) => { e.preventDefault(); dialog.current.close() } }
                  return <li key={to}><ButtonLink variant="ghost" icon={icon} to={to} state={{ fromMenu: true }} className={`${ROW} ${isHere ? CURRENT_PAGE : ''}`} {...current}>{name}</ButtonLink></li>
                })}
              </ul>
            </nav>
            {/* A line between them, so that nobody logs out by mistake. */}
            <hr className="border-t border-border-default" />
            <LogOut buttonClass={ROW} isDemo={salon.isDemo} />
            {/* Esc and a tap outside close it. This one is for screen readers on a phone; it shows when it has the focus. */}
            <div className="sr-only child-focused:not-sr-only"><Button variant="secondary" onClick={() => dialog.current.close()}>Close</Button></div>
          </div>
        </Sheet>
      )}
    </>
  )
}
