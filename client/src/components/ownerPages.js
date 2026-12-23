// All owner pages in one order: the sidebar (from 768) and the AccountMenu (phone) show the same list.
import { Calendar, House, Scissors, Settings, Share2, Users } from 'lucide-react'

export const OWNER_PAGES = [
  ['/owner', 'Today', House],
  ['/owner/bookings', 'Bookings', Calendar],
  ['/owner/services', 'Services', Scissors],
  ['/owner/staff', 'Staff', Users],
  ['/owner/share', 'Share link', Share2],
  ['/owner/settings', 'Settings', Settings],
]
