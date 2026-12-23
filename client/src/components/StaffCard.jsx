import { Button } from './Button.jsx'

/** O8, O2: a stylist in a list. The children say when they work. */
export function StaffCard({ person: s, heading: Heading = 'h2', onEdit, children }) {
  return (
    <li className="flex flex-col gap-1 rounded-md border border-border-strong bg-bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <Heading className="min-w-0 text-body-strong break-words">{s.name}</Heading>
        <Button variant="ghost" id={`edit-${s.id}`} aria-label={`Edit ${s.name}`} onClick={onEdit}>Edit</Button>
      </div>
      {s.role && <p className="text-caption break-words text-text-secondary">{s.role}</p>}
      {children}
    </li>
  )
}
