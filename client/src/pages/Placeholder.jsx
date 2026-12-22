// Empty page until its screen is built (Step 7b and later).
export function Placeholder({ title, screen, owner = false }) {
  return (
    <main className={`mx-auto flex flex-col gap-2 px-4 py-8 ${owner ? '' : 'max-w-customer'}`}>
      <h1 className="text-heading-h1">{title}</h1>
      <p className="text-text-secondary">{screen}</p>
    </main>
  )
}
