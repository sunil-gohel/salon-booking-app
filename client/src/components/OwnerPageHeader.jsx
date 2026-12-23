import { ChevronLeft } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import { useFocusAfterMenu } from '../lib/owner.js'
import { AccountMenu } from './AccountMenu.jsx'
import { IconButton } from './IconButton.jsx'

/** The title and one action. On a phone also the way back to Today and the menu; from 768 the sidebar is there. */
export function OwnerPageHeader({ title, titleRef, wide, children }) {
  const navigate = useNavigate()
  const { salon, email } = useOutletContext()
  const own = useRef(null)
  const heading = titleRef ?? own
  useFocusAfterMenu(heading)
  return (
    <header className={`flex items-center justify-between gap-3 ${wide ? '' : 'bg-bg-surface p-4'}`}>
      <div className="flex min-w-0 items-center gap-1">
        {!wide && <IconButton className="-ml-3" icon={ChevronLeft} label="Back to Today" onClick={() => navigate('/owner')} />}
        <h1 ref={heading} tabIndex={-1} className={`rounded-sm ${wide ? 'text-heading-h1' : 'text-heading-h2'} outline-border-focus focused:outline-width-strong focused:outline-offset-2`}>{title}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        {!wide && <AccountMenu salonName={salon.name} email={email} />}
      </div>
    </header>
  )
}
