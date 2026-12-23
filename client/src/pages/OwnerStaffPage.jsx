// O8 · Staff. Notes: docs/figma-notes-o7-o8.md.
import { Plus, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router'
import { OwnerDemoBanner } from '../components/DemoBanner.jsx'
import { Button } from '../components/Button.jsx'
import { EmptyBox, LoadState } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { StaffCard } from '../components/StaffCard.jsx'
import { StaffSheet } from '../components/StaffSheet.jsx'
import { useToast } from '../components/Toast.jsx'
import { stillToDo } from '../components/useBookingsToCheck.jsx'
import { leaveChip, weekLines } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3'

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
  const left = staff?.filter((s) => !s.isActive) ?? []

  const open = (e, next) => { opener.current = e.currentTarget; toast.close(); setSheet(next) }
  function closeSheet() {
    setSheet(null)
    // "Works here" moves the card to the other list, with a new button. The one of the empty state is gone after the first stylist.
    const again = () => document.getElementById(`edit-${sheet.person?.id}`) ?? addButton.current
    setTimeout(() => (opener.current?.isConnected ? opener.current : again())?.focus())
  }
  function saved(person, left) {
    setData((d) => ({ ...d, staff: withSaved(d.staff, person) }))
    setSaves((n) => n + 1)
    toast.show({ atEnd: true, variant: 'success', message: `${person.name} ${sheet.person ? 'saved' : 'added'}${stillToDo(left)}` })
  }

  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Staff" wide={wide}>
        {staff?.length > 0 && <Button ref={addButton} variant="secondary" onClick={(e) => open(e, {})}>Add</Button>}
      </OwnerPageHeader>
      <div className={`flex flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <OwnerDemoBanner />
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        <LoadState data={data} error={error} what="your staff" onRetry={retry} />
        {staff?.length === 0 && (
          <EmptyBox icon={Users} title="No stylists yet" text="Customers book the time of a stylist. Add yourself if you work alone.">
            <Button icon={Plus} onClick={(e) => open(e, {})}>Add your first stylist</Button>
          </EmptyBox>
        )}
        {staff?.length > 0 && (
          <>
            <ul className={GRID}>
              {staff.filter((s) => s.isActive).map((s) => (
                <StaffCard key={s.id} person={s} onEdit={(e) => open(e, { person: s })}>
                  {weekLines(s, data.salon).map((line) => <p key={line} className="text-caption text-text-secondary">{line}</p>)}
                  {leaveChip(s, date) && <p className="rounded-full bg-status-warning-subtle px-2 py-1 text-caption">{leaveChip(s, date)}</p>}
                </StaffCard>
              ))}
            </ul>
            {left.length > 0 && (
              <section aria-labelledby="left" className="flex flex-col gap-3">
                <h2 id="left" className="text-body-strong">Not working here</h2>
                <ul className={GRID}>
                  {left.map((s) => (
                    <StaffCard key={s.id} person={s} heading="h3" onEdit={(e) => open(e, { person: s })}>
                      <p className="text-caption text-text-secondary">Hidden from customers · old bookings keep the name</p>
                    </StaffCard>
                  ))}
                </ul>
              </section>
            )}
            <p className="text-caption text-text-secondary">Hours, breaks and leave decide which times customers can book.</p>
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
