// Figma: Stepper (Current = 1–4). Shows where the customer is; not clickable, going back is the header's job.
const STEPS = ['Services', 'Stylist', 'Date & time', 'Confirm & pay']

export function Stepper({ current }) {
  return (
    <nav aria-label="Booking progress" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption text-text-secondary">{`Step ${current} of ${STEPS.length}`}</span>
        <span aria-hidden="true" className="text-body-strong">{STEPS[current - 1]}</span>
      </div>
      <ol className="flex gap-1">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i + 1 === current ? 'step' : undefined} className="flex-1">
            <span className="sr-only">{name}</span>
            <span aria-hidden="true" className={`block h-1 rounded-sm ${i < current ? 'bg-brand-primary' : 'bg-border-default'}`} />
          </li>
        ))}
      </ol>
    </nav>
  )
}
