import { useLocation } from 'react-router'
import { Placeholder } from './Placeholder.jsx'

// Owner pages that later steps build. The links on Today already lead to the right address.
export const SOON = {
  bookings: ['Bookings', 'O6 · Bookings'],
  'bookings/new': ['New booking', 'New booking'],
  'walk-in': ['Add walk-in', 'O5 · Add walk-in'],
  services: ['Services', 'O7 · Services'],
  staff: ['Staff', 'O8 · Staff'],
  settings: ['Settings', 'O9 · Salon settings'],
  share: ['Share link', 'O10 · Share link'],
}

export function Component() {
  const [title, screen] = SOON[useLocation().pathname.replace(/^\/owner\/|\/$/g, '')]
  return <Placeholder owner title={title} screen={`${screen}: coming soon`} />
}
