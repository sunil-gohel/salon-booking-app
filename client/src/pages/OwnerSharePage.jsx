// O10 · Share link. Notes: docs/figma-notes-o2-o9-o10.md.
import { useOutletContext } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { ButtonLink } from '../components/Button.jsx'
import { LoadState } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { SetupToDo } from '../components/SetupToDo.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { ShareLink } from '../components/ShareLink.jsx'
import { useOwnerData } from '../lib/ownerData.js'

/** Before that the link leads nowhere: nothing to share yet. */
function NotLive({ gaps }) {
  return (
    <div className="flex flex-col gap-3">
      <Banner
        variant="warning" title="Your salon is not live yet"
        message={gaps.length ? 'Your link and QR code are ready to share once this is done:' : 'Everything is ready. Go live, then share your link.'}
      />
      {gaps.length > 0 ? <SetupToDo gaps={gaps} /> : <ButtonLink to="/owner/setup?step=4" className="self-start">Go to the last step</ButtonLink>}
    </div>
  )
}

export function Component() {
  const { wide, onLoggedOut } = useOutletContext()
  const { data, error, retry } = useOwnerData('/owner/salon', onLoggedOut)
  const live = data?.salon.isLive
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Share your booking link" wide={wide} />
      <div className={`flex max-w-customer flex-col gap-4 ${wide ? '' : 'p-4'}`}>
        <LoadState data={data} error={error} what="your booking link" onRetry={retry} />
        {live === false && <NotLive gaps={data.setupGaps} />}
        {live && (
          <>
            <SetupWarning onLoggedOut={onLoggedOut} />
            <p className="text-text-secondary">Customers book from this link. No app needed.</p>
            <ShareLink salonName={data.salon.name} link={data.bookingLink} />
          </>
        )}
      </div>
    </main>
  )
}
