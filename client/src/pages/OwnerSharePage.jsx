// O10 · Share link. Notes: docs/figma-notes-o2-o9-o10.md.
import { useOutletContext } from 'react-router'
import { OwnerDemoBanner } from '../components/DemoBanner.jsx'
import { Banner } from '../components/Banner.jsx'
import { ButtonLink } from '../components/Button.jsx'
import { LoadState } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { RowCard, SettingRow } from '../components/SettingRow.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { ShareLink } from '../components/ShareLink.jsx'
import { useOwnerData } from '../lib/ownerData.js'
import { thingsToDo } from '../lib/setup.js'

/** Before that the link leads nowhere: nothing to share yet, only what is left. */
function NotLive({ gaps, onLoggedOut }) {
  const { data } = useOwnerData('/owner/services /owner/staff', onLoggedOut) // to name the stylist; without it "Finish setup" is enough
  const left = data ? thingsToDo(gaps, data.staff, data.services) : []
  return (
    <>
      <Banner
        variant="warning" title="Your booking page is not live yet"
        message={gaps.length ? 'Finish setup first, so customers do not open an empty page.' : 'Everything is ready. Go live, then share your link.'}
      />
      {left.length > 0 && <RowCard>{left.map((t) => <SettingRow key={t.gap} label={t.action} text={t.hint} to={`/owner/setup?step=${t.step}`} />)}</RowCard>}
      <ButtonLink to="/owner/setup">Finish setup</ButtonLink>
    </>
  )
}

export function Component() {
  const { wide, onLoggedOut } = useOutletContext()
  const { data, error, retry } = useOwnerData('/owner/salon', onLoggedOut)
  const live = data?.salon.isLive
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Share your link" wide={wide} />
      <div className={`flex max-w-customer flex-col gap-4 ${wide ? '' : 'p-4'}`}>
        <OwnerDemoBanner />
        <LoadState data={data} error={error} what="your booking link" onRetry={retry} />
        {live === false && <NotLive gaps={data.setupGaps} onLoggedOut={onLoggedOut} />}
        {live && (
          <>
            <SetupWarning onLoggedOut={onLoggedOut} />
            <p className="text-text-secondary">Customers book from this link. No app, no login.</p>
            <ShareLink salonName={data.salon.name} link={data.bookingLink} tip />
          </>
        )}
      </div>
    </main>
  )
}
