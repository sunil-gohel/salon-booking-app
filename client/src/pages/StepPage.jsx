// The frame of the booking steps (C3–C7) and of the booking link (C8–C10): header with back button and Stepper, content, footer.
import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { DemoBanner } from '../components/DemoBanner.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { Stepper } from '../components/Stepper.jsx'
import { formatDuration, speakDuration, speakPaise } from '../lib/format.js'

// The button that led here is gone, and the focus with it. On the heading, a screen reader says the new page.
// Not on a page opened by its link ('default'): there the browser starts at the top.
function useHeadingFocus(wanted) {
  const heading = useRef(null)
  const byLink = useLocation().key === 'default'
  const focus = useRef(wanted ?? !byLink)
  useEffect(() => { if (focus.current) heading.current.focus({ preventScroll: true }) }, [])
  return heading
}

/**
 * @param {number} [step]  1–4; without it no Stepper
 * @param {boolean} [focusHeading]  decides instead of the rule above
 * @param {string} [describedBy]  id of the message that is read right after the heading
 */
export function StepPage({ salon, title, subtitle = [salon.name, salon.address?.area].filter(Boolean).join(' · '), step, backLabel, onBack, footer, gap = 'gap-3', focusHeading, describedBy, children }) {
  const heading = useHeadingFocus(focusHeading)
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="border-b border-border-default bg-bg-surface">
        <div className="mx-auto flex w-full max-w-customer flex-col gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <IconButton icon={ChevronLeft} label={backLabel} onClick={onBack} />
            <div className="min-w-0 flex-1">
              <h1 ref={heading} tabIndex={-1} aria-describedby={describedBy} className="text-heading-h3 outline-none">{title}</h1>
              <p className="text-caption text-text-secondary">{subtitle}</p>
            </div>
          </div>
          {step && <Stepper current={step} />}
        </div>
      </header>
      <div className={`mx-auto flex w-full max-w-customer flex-1 flex-col ${gap} px-4 py-4 desktop:flex-none`}>
        <DemoBanner salon={salon} />
        {children}
      </div>
      {footer}
    </main>
  )
}

/** Services, duration and total of the picked services, to see and to hear (footer of C3 and C4). */
export function totalsOf(picked) {
  const min = picked.reduce((sum, s) => sum + s.durationMin, 0)
  const paise = picked.reduce((sum, s) => sum + s.pricePaise, 0)
  const count = `${picked.length} service${picked.length === 1 ? '' : 's'}`
  return { min, paise, summary: `${count} · ${formatDuration(min)}`, spoken: `${count}, ${speakDuration(min)}, ${speakPaise(paise)}` }
}
