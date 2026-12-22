import { useId } from 'react'
import { Button } from './Button.jsx'

/**
 * Figma: StickyFooter. Total and next step, always in reach. Put it last inside the page column:
 * `sticky` keeps its own space, so the end of the list is never hidden behind it.
 * @param {string} spoken  summary + total in words, announced when it changes
 * @param {boolean} [disabled]  then `summary` says what is missing
 */
export function StickyFooter({ summary, total, spoken, disabled = false, actionLabel = 'Continue', onAction }) {
  const id = useId()
  return (
    <footer className="sticky bottom-0 z-10 border-t border-border-default bg-bg-surface">
      <div className="mx-auto flex w-full max-w-[768px] items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p aria-live="polite" id={id} className="sr-only">{spoken}</p>
          <div aria-hidden="true">
            <p className="text-caption text-text-secondary">{summary}</p>
            <p className={`text-price ${disabled ? 'text-text-disabled' : ''}`}>{total}</p>
          </div>
        </div>
        <Button disabled={disabled} aria-describedby={disabled ? id : undefined} onClick={onAction}>{actionLabel}</Button>
      </div>
    </footer>
  )
}
