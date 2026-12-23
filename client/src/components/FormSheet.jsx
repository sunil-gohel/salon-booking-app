import { useEffect, useId, useRef, useState } from 'react'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'
import { Sheet } from './Sheet.jsx'

/**
 * A Sheet with a form (O7, O8): title, fields, Cancel at the end, and Save always in reach at the bottom.
 * Closing it with unsaved changes asks once; closing it again throws them away.
 * @param {React.RefObject<HTMLDialogElement>} ref  close it with ref.current.close()
 * @param {string} [text]  below the title
 * @param {boolean} dirty  @param {boolean} busy  while saving it cannot be closed, or nobody would see how it went
 * @param {{ title: string, message: string } | null} failure  why saving did not work; gets the focus
 */
export function FormSheet({ ref, title, text, dirty, busy, failure, saveLabel = 'Save', onSave, onClose, children }) {
  const id = useId()
  const heading = useRef(null)
  const bannerTitle = useRef(null)
  const [asked, setAsked] = useState(false)
  // On the heading, not on a field: the keyboard of the phone would cover half of the sheet.
  useEffect(() => { heading.current.focus() }, [])
  useEffect(() => { if (failure || asked) bannerTitle.current?.focus() }, [failure, asked])

  const mayClose = () => {
    if (busy) return false
    if (!dirty || asked) return true
    setAsked(true)
    return false
  }
  return (
    <Sheet ref={ref} labelledBy={id} onClose={onClose} onCancel={(e) => { if (!mayClose()) e.preventDefault() }}>
      <form noValidate className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); if (!busy) { setAsked(false); onSave() } }}>
        <div className="flex flex-col gap-1">
          <h2 ref={heading} tabIndex={-1} id={id} className="text-heading-h2 break-words outline-none">{title}</h2>
          {text && <p className="text-caption text-text-secondary">{text}</p>}
        </div>
        {asked && <Banner variant="warning" title="Your changes are not saved" message="Save them below, or cancel again to discard them." titleRef={bannerTitle} />}
        {failure && !asked && <Banner variant="error" title={failure.title} message={failure.message} titleRef={bannerTitle} />}
        {children}
        {/* Directly in the form: in a wrapper of its own it would only stick within that. */}
        <div className="sticky bottom-0 -mx-4 flex flex-col border-t border-border-default bg-bg-surface p-4">
          <Button type="submit" loading={busy} loadingLabel="Saving…">{saveLabel}</Button>
        </div>
        <Button variant="ghost" className="-mt-6" disabled={busy} onClick={() => { if (mayClose()) ref.current.close() }}>Cancel</Button>
      </form>
    </Sheet>
  )
}

/** A part of the form with its own title. @param {string} id  of the title */
export const Part = ({ id, title, text, children }) => (
  <section aria-labelledby={id} className="flex flex-col gap-3">
    <div className="flex flex-col gap-1">
      <h3 id={id} className="text-body-strong break-words">{title}</h3>
      {text && <p className="text-caption text-text-secondary">{text}</p>}
    </div>
    {children}
  </section>
)
