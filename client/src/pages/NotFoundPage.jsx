export function NotFound({ title, text }) {
  return (
    <main className="mx-auto flex max-w-customer flex-col gap-2 px-4 py-8">
      <h1 className="text-heading-h1">{title}</h1>
      <p className="text-text-secondary">{text}</p>
    </main>
  )
}

export const Component = () => <NotFound title="Page not found" text="Please check the link and try again." />
