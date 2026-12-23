import { MapPin, Phone } from 'lucide-react'
import { useParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { mapsUrl } from '../lib/calendar.js'
import { useSalon } from '../lib/salon.js'
import { NotFound } from './NotFoundPage.jsx'

export const COLUMN = 'mx-auto flex w-full max-w-customer flex-col gap-4 px-4 py-4'

export const WAKING_UP = "Waking up the salon's booking page… this can take up to a minute"

/** Loads the salon of this URL and deals with everything that is not "here it is". */
export function WithSalon({ skeleton, children }) {
  const { slug } = useParams()
  const { data, error, slow, retry } = useSalon(slug)
  if (data) return children(data)
  if (error?.code === 'NOT_FOUND') return <NotFound title="Salon not found" text="Please check the link, or ask the salon for a new one." />
  if (error) {
    return (
      <main className={COLUMN}>
        <Banner variant="error" title="Could not load the salon" message={error.code === 'NETWORK_ERROR' ? 'Check your internet and try again.' : error.message} />
        <Button variant="secondary" className="self-start" onClick={retry}>Retry</Button>
      </main>
    )
  }
  return (
    <main className={COLUMN}>
      {/* One live region from the start, so the change of its text is announced. */}
      <p role="status" className={slow ? 'text-text-secondary' : 'sr-only'}>
        {slow ? WAKING_UP : 'Loading…'}
      </p>
      <div aria-hidden="true" data-skeleton className="flex flex-col gap-4">{skeleton}</div>
    </main>
  )
}

/** A grey block in the shape of what is coming. */
export const Bone = ({ className }) => <div className={`rounded-md bg-border-default ${className}`} />

export const CallButton = ({ salon, ...rest }) =>
  salon.phone ? <ButtonLink href={`tel:${salon.phone}`} variant="secondary" icon={Phone} aria-label={`Call ${salon.name}`} {...rest}>Call</ButtonLink> : null

/** C2: both half the width, or one of them the whole. */
export const ContactButtons = ({ salon }) => {
  const { line, area, city } = salon.address ?? {}
  return (salon.phone || line || area || city) && (
    <div className="flex gap-2">
      <CallButton salon={salon} className="flex-1" />
      {(line || area || city) && (
        <ButtonLink href={mapsUrl(salon)} target="_blank" rel="noreferrer" variant="secondary" icon={MapPin} className="flex-1">
          <span>Directions<span className="sr-only"> (opens in a new tab)</span></span>
        </ButtonLink>
      )}
    </div>
  )
}

export const NoServices = ({ salon }) => (
  <Banner title="No services to book online yet" message={salon.phone ? 'Please call the salon to book a visit.' : 'Please ask the salon to book a visit.'} />
)
