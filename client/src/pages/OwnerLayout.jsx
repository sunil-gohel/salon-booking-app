// The frame of every owner page: only for logged-in owners, with menu and log out.
import { Calendar, House, Scissors, Settings, Share2, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { NavItem } from '../components/NavItem.jsx'
import { api } from '../lib/api.js'
import { loginUrl, useWide } from '../lib/owner.js'
import { SLOW_AFTER } from '../lib/salon.js'
import { Bone } from './WithSalon.jsx'

const PAGES = [
  ['/owner', 'Today', House],
  ['/owner/bookings', 'Bookings', Calendar],
  ['/owner/services', 'Services', Scissors],
  ['/owner/staff', 'Staff', Users],
  ['/owner/share', 'Share link', Share2],
  ['/owner/settings', 'Settings', Settings],
]

function Account({ owner }) {
  const navigate = useNavigate()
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
    <section aria-label="Account" className="flex flex-col items-start gap-1">
      <p className="max-w-full text-caption break-words text-text-secondary">{owner.email}</p>
      {error && <Banner variant="error" title="You are still logged in" message={error} />}
      <Button variant="ghost" className="-ml-6" loading={busy === 'one'} loadingLabel="Logging out…" onClick={logOut('/auth/logout', 'one')}>Log out</Button>
      <Button variant="ghost" className="-ml-6" aria-describedby="log-out-everywhere" loading={busy === 'all'} loadingLabel="Logging out…" onClick={logOut('/auth/logout?all=true', 'all')}>Log out everywhere</Button>
      <p id="log-out-everywhere" className="text-caption text-text-secondary">Also on your other devices, within 15 minutes.</p>
    </section>
  )
}

function Menu({ me }) {
  return (
    <>
      <nav aria-label="Salon">
        <ul className="flex flex-col gap-1">
          {PAGES.map(([to, name, icon]) => <li key={to}><NavItem to={to} end={to === '/owner'} icon={icon}>{name}</NavItem></li>)}
        </ul>
      </nav>
      <Account owner={me.owner} />
    </>
  )
}

export function Component() {
  const location = useLocation()
  const navigate = useNavigate()
  const wide = useWide()
  const [me, setMe] = useState(null)
  const [error, setError] = useState(null)
  const [slow, setSlow] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Remembers this address, so the login leads back here.
  const here = useRef(location)
  useEffect(() => { here.current = location })
  const onLoggedOut = useCallback(() => { navigate(loginUrl(here.current), { replace: true }) }, [navigate])

  useEffect(() => {
    const stop = new AbortController()
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER)
    api.get('/auth/me', { signal: stop.signal }).then(setMe, (err) => {
      if (stop.signal.aborted) return
      if (err.code === 'UNAUTHENTICATED') onLoggedOut()
      else setError(err)
    }).finally(() => clearTimeout(timer))
    return () => { stop.abort(); clearTimeout(timer) }
  }, [attempt, onLoggedOut])

  if (error) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <h1 className="text-heading-h1">Your salon</h1>
        <Banner variant="error" title="Could not open your salon" message={error.message} />
        <Button variant="secondary" className="self-start" onClick={() => { setError(null); setSlow(false); setAttempt((n) => n + 1) }}>Retry</Button>
      </main>
    )
  }
  if (!me) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <p role="status" className={slow ? 'text-text-secondary' : 'sr-only'}>{slow ? 'Waking up the server… this can take up to a minute' : 'Loading…'}</p>
        <div aria-hidden="true" className="flex flex-col gap-4"><Bone className="h-control" /><Bone className="h-control" /></div>
      </main>
    )
  }
  const place = [me.salon.area, me.salon.city].filter(Boolean).join(', ')
  return (
    <div className={wide ? 'flex min-h-dvh' : 'flex flex-col'}>
      {wide && (
        <div key="menu" className="sticky top-0 flex h-dvh w-[15rem] shrink-0 flex-col justify-between gap-6 overflow-y-auto border-r border-border-default bg-bg-surface p-4">
          <div className="flex flex-col gap-1 px-3 py-2">
            <p className="text-body-strong">{me.salon.name}</p>
            {place && <p className="text-caption text-text-secondary">{place}</p>}
          </div>
          <Menu me={me} />
        </div>
      )}
      <div key="page" className="min-w-0 flex-1"><Outlet context={{ salon: me.salon, wide, onLoggedOut }} /></div>
      {!wide && <div key="menu-below" className="flex flex-col gap-6 border-t border-border-default bg-bg-surface p-4 pb-16"><Menu me={me} /></div>}
    </div>
  )
}
