// Small parts that the owner pages share (O2, O7–O10).
import { useRef, useState } from 'react'
import { Bone } from '../pages/WithSalon.jsx'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'

/** While a page has no data yet: loading, or why it did not come. @param {string} what  "your services" */
export function LoadState({ data, error, what, onRetry }) {
  if (data) return null
  if (!error) {
    return (
      <>
        <p role="status" className="sr-only">Loading…</p>
        <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-16" /><Bone className="h-16" /><Bone className="h-16" /></div>
      </>
    )
  }
  return (
    <>
      <Banner variant="error" title={`Could not load ${what}`} message={error.message} />
      <Button variant="secondary" className="self-start" onClick={onRetry}>Retry</Button>
    </>
  )
}

/** Nothing here yet: what it is for. The button that starts it is inside (O7, O8) or below (O2). */
export const EmptyBox = ({ title, text, icon: Icon, heading: Heading = 'h2', children }) => (
  <div className="flex flex-col items-center gap-2 rounded-lg border border-border-default bg-bg-surface px-4 py-6 text-center">
    <Icon aria-hidden="true" className="size-icon-lg text-text-secondary" />
    <Heading className="text-body-strong">{title}</Heading>
    <p className="text-caption text-text-secondary">{text}</p>
    {children}
  </div>
)

/** Which sheet of a page is open. Afterwards the focus goes back to its button, or to `fallback` if that is gone. */
export function useSheet(fallback) {
  const opener = useRef(null)
  const [sheet, setSheet] = useState(null)
  return {
    sheet,
    open(e, next) { opener.current = e.currentTarget; setSheet(next) },
    close() {
      setSheet(null)
      setTimeout(() => (opener.current?.isConnected ? opener.current : fallback?.current)?.focus())
    },
  }
}
