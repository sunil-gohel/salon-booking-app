import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { api } from '../lib/api.js'
import { joinWords } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { ButtonLink } from './Button.jsx'

/** One reason and one action per gap, in the order of the setup. */
function gapsToShow(gaps, staff) {
  const active = staff?.filter((s) => s.isActive)
  const noHours = active?.find((s) => !s.weeklyHours.length)
  const stylist = !active?.length ? ['you have no stylist yet', 'Add a stylist']
    : noHours ? [`${noHours.name} has no working hours`, `Add hours for ${noHours.name}`]
      : ["no stylist's hours and services fit your opening hours", 'Check your stylists']
  // Every service hidden also means that no stylist can be booked: one cause, one reason.
  const onlyServices = gaps.includes('services') && active?.some((s) => s.weeklyHours.length)
  return [
    gaps.includes('openingHours') && ['your salon has no opening hours', 'Set opening hours', '/owner/settings'],
    gaps.includes('services') && ['no service is shown online', 'Show a service online', '/owner/services'],
    gaps.includes('staff') && staff && !onlyServices && [...stylist, '/owner/staff'],
  ].filter(Boolean)
}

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
      if (current) setSetup({ live: salon?.isLive !== false, gaps: gapsToShow(gaps, staff) })
    }
    // Only a hint: if it cannot be read, the day itself is what counts.
    look().catch((err) => { if (current && err.code === 'UNAUTHENTICATED') onLoggedOut() })
    return () => { current = false }
  }, [version, onLoggedOut])
  if (!setup || (setup.live && !setup.gaps.length)) return null
  const why = joinWords(setup.gaps.map(([reason]) => reason), 'and')
  const Why = why && `${why[0].toUpperCase()}${why.slice(1)}`
  if (!setup.live) {
    return (
      <div className="flex flex-col gap-1">
        <Banner variant="warning" title="Your salon is not live yet" message={why ? `${Why}. Customers can book once this is done and you go live.` : 'Everything is ready. Go live, then customers can book.'} />
        <ButtonLink variant="ghost" to="/owner/setup" className="self-start">Finish setup</ButtonLink>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <Banner variant="warning" title="Customers can't book right now" message={`${Why}, so your booking link shows no times.`} />
      {setup.gaps.filter(([, , to]) => to !== pathname).map(([, action, to]) => <ButtonLink key={to} variant="ghost" to={to} className="self-start">{action}</ButtonLink>)}
    </div>
  )
}
