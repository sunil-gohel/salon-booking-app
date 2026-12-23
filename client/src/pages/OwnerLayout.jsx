// The frame of every owner page: only for logged-in owners. From 768 with the sidebar; on a phone each page
// has the same list behind the menu button of its header (AccountMenu).
import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Account } from '../components/AccountMenu.jsx'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { NavItem } from '../components/NavItem.jsx'
import { OWNER_PAGES } from '../components/ownerPages.js'
import { api } from '../lib/api.js'
import { loginUrl, useWide } from '../lib/owner.js'
import { SLOW_AFTER } from '../lib/salon.js'
import { Bone } from './WithSalon.jsx'

function Menu() {
  return (
    <nav aria-label="Salon">
      <ul className="flex flex-col gap-1">
        {OWNER_PAGES.map(([to, name, icon]) => <li key={to}><NavItem to={to} end={to === '/owner'} icon={icon}>{name}</NavItem></li>)}
      </ul>
    </nav>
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
  // The name in the sidebar follows a change in the settings.
  const onSalonSaved = ({ name, isLive, address }) => setMe((m) => ({ ...m, salon: { ...m.salon, name, isLive, area: address?.area, city: address?.city } }))
  const context = { salon: me.salon, email: me.owner.email, wide, onLoggedOut, onSalonSaved }
  if (/^\/owner\/setup\/?$/.test(location.pathname)) return <Outlet context={context} /> // O2: one thing at a time, no menu
  const place = [me.salon.area, me.salon.city].filter(Boolean).join(', ')
  return (
    <div className={wide ? 'flex min-h-dvh' : 'flex flex-col'}>
      {wide && (
        <div key="menu" className="sticky top-0 flex h-dvh w-[15rem] shrink-0 flex-col justify-between gap-6 overflow-y-auto border-r border-border-default bg-bg-surface p-4">
          <div className="flex flex-col gap-1 px-3 py-2">
            <p className="text-body-strong">{me.salon.name}</p>
            {place && <p className="text-caption text-text-secondary">{place}</p>}
          </div>
          <Menu />
          <Account email={me.owner.email} isDemo={me.salon.isDemo} />
        </div>
      )}
      {/* On a phone room for a Toast below the last row. */}
      <div key="page" className={`min-w-0 flex-1 ${wide ? '' : 'pb-16'}`}><Outlet context={context} /></div>
    </div>
  )
}
