/** Figma: StatCard. Belongs inside a <dl>. Brand tone only for money taken. */
export function StatCard({ label, value, hint, tone = 'neutral' }) {
  const brand = tone === 'brand'
  return (
    <div className={`flex flex-col gap-1 rounded-md border p-4 ${brand ? 'border-brand-primary-muted bg-brand-primary-muted' : 'border-border-default bg-bg-surface'}`}>
      <dt className={`text-caption ${brand ? 'text-text-brand' : 'text-text-secondary'}`}>{label}</dt>
      <dd className={`text-heading-h2 ${brand ? 'text-text-brand' : ''}`}>{value}</dd>
      {hint && <dd className="text-caption text-text-secondary">{hint}</dd>}
    </div>
  )
}
