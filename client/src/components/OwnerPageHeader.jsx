import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router'
import { IconButton } from './IconButton.jsx'

/** O7, O8: the title and one action. On a phone also the way back to Today; from 768 the sidebar is there. */
export function OwnerPageHeader({ title, titleRef, wide, children }) {
  const navigate = useNavigate()
  return (
    <header className={`flex items-center justify-between gap-3 ${wide ? '' : 'bg-bg-surface p-4'}`}>
      <div className="flex min-w-0 items-center gap-1">
        {!wide && <IconButton className="-ml-3" icon={ChevronLeft} label="Back to Today" onClick={() => navigate('/owner')} />}
        <h1 ref={titleRef} tabIndex={-1} className={`rounded-sm ${wide ? 'text-heading-h1' : 'text-heading-h2'} outline-border-focus focused:outline-width-strong focused:outline-offset-2`}>{title}</h1>
      </div>
      {children}
    </header>
  )
}
