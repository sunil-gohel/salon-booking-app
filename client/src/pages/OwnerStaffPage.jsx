// O8 · Staff. Notes: docs/figma-notes-o7-o8.md.
import { Clock, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { StaffSheet } from '../components/StaffSheet.jsx'
import { useToast } from '../components/Toast.jsx'
import { leaveChip, todayLine } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'
import { Bone } from './WithSalon.jsx'

const Chip = ({ children }) => <p className="self-start rounded-full bg-bg-subtle px-3 py-1 text-caption">{children}</p>

export function Component() {
  const { salon: { timezone }, wide, onLoggedOut } = useOutletContext()
  const toast = useToast()
  const { date } = useSalonClock(timezone)
  const { data, setData, error, retry } = useOwnerData('/owner/staff /owner/services /owner/salon', onLoggedOut)
  const [sheet, setSheet] = useState(null) // { person } to edit, {} to add
  const [saves, setSaves] = useState(0) // the setup warning looks again after each
  const opener = useRef(null)
  const addButton = useRef(null)
  const staff = data?.staff

  const open = (e, next) => { opener.current = e.currentTarget; toast.close(); setSheet(next) }
  function closeSheet() {
    setSheet(null)
    // The button of the empty state is gone after the first stylist.
    setTimeout(() => (opener.current?.isConnected ? opener : addButton).current?.focus())
  }
  function saved(person, outside) {
    setData((d) => ({ ...d, staff: withSaved(d.staff, person) }))
    setSaves((n) => n + 1)
    const still = outside && ` · ${outside === 1 ? '1 booking is' : `${outside} bookings are`} still outside the hours`
    toast.show({ atEnd: true, variant: 'success', message: `${person.name} ${sheet.person ? 'saved' : 'added'}${still || ''}` })
  }

  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Staff" wide={wide}>
        {staff?.length > 0 && <Button ref={addButton} icon={Plus} onClick={(e) => open(e, {})}>Add</Button>}
      </OwnerPageHeader>
      <div className={`flex flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        {!data && error && (
          <>
            <Banner variant="error" title="Could not load your staff" message={error.message} />
            <Button variant="secondary" className="self-start" onClick={retry}>Retry</Button>
          </>
        )}
        {!data && !error && (
          <>
            <p role="status" className="sr-only">Loading…</p>
            <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-16" /><Bone className="h-16" /><Bone className="h-16" /></div>
          </>
        )}
        {staff?.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border-strong px-4 py-8 text-center">
            <h2 className="text-body-strong">No stylists yet</h2>
            <p className="text-text-secondary">Customers book the time of a stylist. Add yourself if you work alone.</p>
            <Button icon={Plus} onClick={(e) => open(e, {})}>Add your first stylist</Button>
          </div>
        )}
        {staff?.length > 0 && (
          <>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
              {staff.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 rounded-md border border-border-strong bg-bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h2 className="text-body-strong break-words">{s.name}</h2>
                      {s.role && <p className="text-caption break-words text-text-secondary">{s.role}</p>}
                    </div>
                    <Button variant="ghost" className="-my-2 -mr-4" aria-label={`Edit ${s.name}`} onClick={(e) => open(e, { person: s })}>Edit</Button>
                  </div>
                  <p className="flex items-center gap-2 text-caption"><Clock aria-hidden="true" className="size-icon-sm shrink-0" />{todayLine(s, data.salon, date)}</p>
                  {leaveChip(s, date) && <Chip>{leaveChip(s, date)}</Chip>}
                  {!s.isActive && <Chip>Not active: cannot be booked</Chip>}
                </li>
              ))}
            </ul>
            <p className="text-caption text-text-secondary">Customers only see times when this stylist is really free: hours, breaks, leave and bookings all count.</p>
          </>
        )}
      </div>
      {sheet && (
        <StaffSheet
          person={sheet.person} services={data.services} salon={data.salon} today={date}
          onSaved={saved} onClose={closeSheet} onLoggedOut={onLoggedOut}
        />
      )}
    </main>
  )
}
