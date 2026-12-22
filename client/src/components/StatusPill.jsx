import { Calendar, CircleAlert, CircleCheck, CircleX, Clock, Scissors } from 'lucide-react'

// Figma: StatusPill. Keys = booking.status of the API. held / expired are never shown to the owner.
const STATUS = {
  booked: ['Booked', Calendar, 'bg-brand-primary-muted text-brand-primary'],
  waiting: ['Waiting', Clock, 'bg-status-warning-subtle text-status-warning'],
  in_chair: ['In chair', Scissors, 'bg-status-success-subtle text-status-success'],
  completed: ['Completed', CircleCheck, 'bg-bg-subtle text-text-secondary'],
  cancelled: ['Cancelled', CircleX, 'bg-status-error-subtle text-status-error'],
  no_show: ['No-show', CircleAlert, 'bg-bg-subtle text-text-primary'],
}

/** The same word in a sentence, e.g. for a screen reader. */
export const statusWord = (status) => (Object.hasOwn(STATUS, status) ? STATUS[status][0] : '')

export function StatusPill({ status }) {
  if (!Object.hasOwn(STATUS, status)) return null
  const [word, Icon, look] = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption ${look}`}>
      <Icon aria-hidden="true" className="size-icon-sm" />
      <span><span className="sr-only">Status: </span>{word}</span>
    </span>
  )
}
