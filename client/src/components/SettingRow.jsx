import { ChevronRight } from 'lucide-react'

const BOX = 'flex min-h-control w-full items-center justify-between gap-3 rounded-md border bg-bg-surface px-4 py-3 text-left'
/** O9, O2: a setting and what it is now. With onOpen a tap changes it; without, it is only shown. */
export function SettingRow({ label, lines, onOpen, ref }) {
  const words = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="text-body-strong break-words">{label}</span>
      {lines.filter(Boolean).map((line) => <span key={line} className="text-caption break-words text-text-secondary">{line}</span>)}
    </span>
  )
  if (!onOpen) return <div className={`${BOX} border-border-default`}>{words}</div>
  return (
    <button ref={ref} type="button" onClick={onOpen} className={`${BOX} cursor-pointer border-border-strong outline-border-focus hovered:border-border-hover focused:outline-width-strong focused:outline-offset-2`}>
      {words}
      <ChevronRight aria-hidden="true" className="size-icon-md shrink-0" />
    </button>
  )
}
