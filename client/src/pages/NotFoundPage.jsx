import { ButtonLink } from '../components/Button.jsx'

export function NotFound({ title, text }) {
  return (
    <main className="mx-auto flex max-w-customer flex-col gap-4 px-4 py-4">
      <h1 className="text-heading-h1">{title}</h1>
      <p className="text-text-secondary">{text}</p>
      <ButtonLink variant="ghost" to="/" className="self-start">Go to SalonBook</ButtonLink>
    </main>
  )
}

export const Component = () => <NotFound title="Page not found" text="Please check the link and try again." />
