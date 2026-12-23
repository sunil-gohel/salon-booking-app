// Figma: Stepper (Current = 1–4). Shows where someone is, in the booking (C3–C7) or the setup of a salon (O2); not clickable, going back is the header's job.
const STEPS = ['Services', 'Stylist', 'Date & time', 'Confirm & pay']

export function Stepper({ current, steps = STEPS, label = 'Booking progress' }) {
  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption text-text-secondary">{`Step ${current} of ${steps.length}`}</span>
        <span aria-hidden="true" className="text-body-strong">{steps[current - 1]}</span>
      </div>
      <ol className="flex gap-1">
        {steps.map((name, i) => (
          <li key={name} aria-current={i + 1 === current ? 'step' : undefined} className="flex-1">
            <span className="sr-only">{name}</span>
            <span aria-hidden="true" className={`block h-1 rounded-sm ${i < current ? 'bg-brand-primary' : 'bg-border-default'}`} />
          </li>
        ))}
      </ol>
    </nav>
  )
}
