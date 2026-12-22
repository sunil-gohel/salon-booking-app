// /m/:token · C8 payment states, C9 booked, C10 manage. The signed link is the key; no login.
import { useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { useBooking } from '../lib/manage.js'
import { Confirmed, Manage, Over } from './BookingStates.jsx'
import { Quiet } from './ManageFrame.jsx'
import { NotFound } from './NotFoundPage.jsx'
import { PaymentStates } from './PaymentStates.jsx'
import { Bone, COLUMN } from './WithSalon.jsx'

export function Component() {
  const { token } = useParams()
  const quiet = useRef(useLocation().key === 'default')
  return <Quiet value={quiet}><ManageBooking key={token} token={token} /></Quiet> // key: "Hold again" and "Book with this ₹200" lead to a new link
}

function ManageBooking({ token }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const booking = useBooking(token, state?.outcome === 'paid')
  const { data, error, check } = booking
  // C9 is for the one who has just booked here; the link from the email opens C10.
  const justBooked = useRef(Boolean(state))

  if (error?.code === 'NOT_FOUND') return <NotFound title="Booking not found" text="This booking link is not valid any more. Please ask the salon." />
  if (!data && error) {
    return (
      <main className={COLUMN}>
        <Banner variant="error" title="Couldn't load your booking" message={error.message} />
        <Button variant="secondary" className="self-start" onClick={() => check(state?.outcome === 'paid')}>Try again</Button>
      </main>
    )
  }
  if (!data) {
    return (
      <main className={COLUMN}>
        <p role="status" className="sr-only">Loading…</p>
        <div aria-hidden="true" data-skeleton className="flex flex-col gap-4"><Bone className="h-8 w-1/2" /><Bone className="h-16" /><Bone className="h-16" /></div>
      </main>
    )
  }
  const { status } = data.booking
  if (status === 'held' || status === 'expired') {
    justBooked.current = true
    return <PaymentStates {...booking} token={token} state={state} />
  }
  if (['cancelled', 'completed', 'no_show'].includes(status)) return <Over data={data} />
  const managing = state?.view === 'manage'
  if (justBooked.current && !managing) {
    // The same address with another state. A link to the address you are on replaces it by default; "back" needs both.
    const manage = { to: `/m/${encodeURIComponent(token)}`, state: { ...state, view: 'manage' }, replace: false }
    return <Confirmed data={data} email={state?.customer?.email} manage={manage} />
  }
  return <Manage {...booking} onBack={managing ? () => navigate(-1) : undefined} />
}
