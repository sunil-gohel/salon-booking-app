import { useId } from 'react'
import { Button } from './Button.jsx'

/**
 * The bar itself. Put it last inside the page column: `sticky` keeps its own space, so the end of
 * the list is never hidden behind it. On desktop it is a normal part of the page (Figma note).
 */
export function FooterBar({ children }) {
  return (
    <footer className="sticky bottom-0 z-10 border-t border-border-default bg-bg-surface desktop:static desktop:mx-auto desktop:w-full desktop:max-w-customer">
      <div className="mx-auto flex w-full max-w-customer items-center justify-between gap-3 px-4 py-3">{children}</div>
    </footer>
  )
}

/**
 * Figma: StickyFooter. Total and next step, always in reach.
 * @param {string} spoken  summary + total in words, announced when it changes
 * @param {boolean} [disabled]  then `summary` says what is missing
 */
export function StickyFooter({ summary, total, spoken, disabled = false, actionLabel = 'Continue', onAction }) {
  const id = useId()
  return (
    <FooterBar>
      <div className="min-w-0 flex-1">
        <p aria-live="polite" id={id} className="sr-only">{spoken}</p>
        <div aria-hidden="true">
          <p className="text-caption text-text-secondary">{summary}</p>
          <p className={`text-price ${disabled ? 'text-text-disabled' : ''}`}>{total}</p>
        </div>
      </div>
      <Button disabled={disabled} aria-describedby={disabled ? id : undefined} onClick={onAction}>{actionLabel}</Button>
    </FooterBar>
  )
}
