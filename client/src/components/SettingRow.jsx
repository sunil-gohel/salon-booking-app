import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'

/** O2, O9, O10: rows that belong together, with a line between them. @param {'div'|'ul'} [as]  a list has <li> as children */
export const RowCard = ({ as: Tag = 'div', children }) => (
  <Tag className="flex flex-col divide-y divide-border-default rounded-md border border-border-strong bg-bg-surface px-4 py-1">{children}</Tag>
)

const ROW = 'flex w-full items-center justify-between gap-2 py-3 text-left'
const TARGET = `${ROW} cursor-pointer rounded-sm outline-border-focus hovered:text-text-brand focused:outline-width-strong focused:outline-offset-2`
/** A setting and what it is now, in a RowCard. With onOpen or `to` a tap changes it; without, it is only shown. */
export function SettingRow({ label, text, onOpen, to, ref }) {
  const words = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="text-body-strong break-words">{label}</span>
      <span className="text-caption break-words text-text-secondary">{text}</span>
    </span>
  )
  const arrow = <ChevronRight aria-hidden="true" className="size-icon-md shrink-0" />
  if (to) return <Link to={to} className={TARGET}>{words}{arrow}</Link>
  if (onOpen) return <button ref={ref} type="button" onClick={onOpen} className={TARGET}>{words}{arrow}</button>
  return <div className={ROW}>{words}</div>
}
