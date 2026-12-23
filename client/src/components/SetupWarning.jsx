import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { api } from '../lib/api.js'
import { thingsToDo, whyNot } from '../lib/setup.js'
import { Banner } from './Banner.jsx'
import { ButtonLink } from './Button.jsx'

/**
 * Why customers cannot book right now, and where to fix it.
 * @param {any} [version]  looks again when this changes, e.g. after every save
 */
export function SetupWarning({ version, onLoggedOut }) {
  const { pathname } = useLocation()
  const [setup, setSetup] = useState(null)
  useEffect(() => {
    let current = true
    async function look() {
      const { setupGaps: gaps, salon } = await api.get('/owner/salon')
      const staff = gaps.includes('staff') ? (await api.get('/owner/staff')).staff : undefined // to name the stylist
      if (current) setSetup({ live: salon?.isLive !== false, gaps: thingsToDo(gaps, staff) })
    }
    // Only a hint: if it cannot be read, the day itself is what counts.
    look().catch((err) => { if (current && err.code === 'UNAUTHENTICATED') onLoggedOut() })
    return () => { current = false }
  }, [version, onLoggedOut])
  if (!setup || (setup.live && !setup.gaps.length)) return null
  const why = whyNot(setup.gaps)
  if (!setup.live) {
    return (
      <div className="flex flex-col gap-1">
        <Banner variant="warning" title="Your salon is not live yet" message={why ? `${why}. Customers can book once this is done and you go live.` : 'Everything is ready. Go live, then customers can book.'} />
        <ButtonLink variant="ghost" to="/owner/setup" className="self-start">Finish setup</ButtonLink>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <Banner variant="warning" title="Customers can't book right now" message={`${why}, so your booking link shows no times.`} />
      {setup.gaps.filter(({ to }) => to !== pathname).map(({ action, to }) => <ButtonLink key={to} variant="ghost" to={to} className="self-start">{action}</ButtonLink>)}
    </div>
  )
}
