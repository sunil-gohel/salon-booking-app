// O7 · Services. Notes: docs/figma-notes-o7-o8.md.
import { Plus, Scissors } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import { OwnerDemoBanner } from '../components/DemoBanner.jsx'
import { Button } from '../components/Button.jsx'
import { EmptyBox, LoadState } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { ServiceSheet } from '../components/ServiceSheet.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { useToast } from '../components/Toast.jsx'
import { ToggleRow } from '../components/Toggle.jsx'
import { api } from '../lib/api.js'
import { formatPaise, speakDuration, speakPaise } from '../lib/format.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'

/** [["Hair", […]], …] in the order of the salon; without a category at the end. */
function byCategory(services) {
  const groups = new Map()
  for (const s of services) groups.set(s.category || '', [...(groups.get(s.category || '') ?? []), s])
  return [...groups].sort(([a], [b]) => (a === '') - (b === ''))
}

export function Component() {
  const { wide, onLoggedOut } = useOutletContext()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, setData, error, retry } = useOwnerData('/owner/services', onLoggedOut)
  const [sheet, setSheet] = useState(null) // { service } to edit, {} to add
  const [saves, setSaves] = useState(0) // the setup warning looks again after each
  const sending = useRef(new Set())
  const opener = useRef(null)
  const addButton = useRef(null)
  const services = data?.services

  const keep = (service) => setData((d) => ({ ...d, services: withSaved(d.services, service) }))
  const open = (e, next) => { opener.current = e.currentTarget; toast.close(); setSheet(next) }
  function closeSheet() {
    setSheet(null)
    // The button of the empty state is gone after the first service.
    setTimeout(() => (opener.current?.isConnected ? opener : addButton).current?.focus())
  }
  function saved(service) {
    keep(service)
    setSaves((n) => n + 1)
    if (sheet.service) return toast.show({ atEnd: true, variant: 'success', message: `${service.name} saved` })
    // Nobody can book it until a stylist does it.
    toast.show({ atEnd: true, variant: 'success', message: `${service.name} added. Now choose who does it`, actionLabel: 'Staff', onAction: () => navigate('/owner/staff') })
  }
  async function toggle(service) {
    if (sending.current.has(service.id)) return
    sending.current.add(service.id)
    const isActive = !service.isActive
    keep({ ...service, isActive }) // at once; back again if the server says no
    try {
      keep((await api.patch(`/owner/services/${service.id}`, { isActive })).service)
      setSaves((n) => n + 1)
      toast.show({ atEnd: true, variant: 'success', message: isActive ? `${service.name} is shown online` : `${service.name} is hidden` })
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      keep(service)
      toast.show({ atEnd: true, variant: 'error', message: `Could not change ${service.name}. ${err.message}` })
    } finally {
      sending.current.delete(service.id)
    }
  }

  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Services" wide={wide}>
        {services?.length > 0 && <Button ref={addButton} variant="secondary" onClick={(e) => open(e, {})}>Add</Button>}
      </OwnerPageHeader>
      <div className={`flex flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <OwnerDemoBanner />
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        <LoadState data={data} error={error} what="your services" onRetry={retry} />
        {services?.length === 0 && (
          <EmptyBox icon={Scissors} title="No services yet" text="Customers choose from this list and see the price before they book.">
            <Button icon={Plus} onClick={(e) => open(e, {})}>Add your first service</Button>
          </EmptyBox>
        )}
        {services?.length > 0 && (
          <>
            {byCategory(services).map(([category, list]) => (
              <section key={category} className="flex flex-col gap-3">
                <h2 className="text-body-strong break-words">{`${category || 'Other'} (${list.length})`}</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-x-8 gap-y-4">
                  {list.map((s) => (
                    <li key={s.id}>
                      <ToggleRow
                        label={s.name} description={`${s.durationMin} min · ${formatPaise(s.pricePaise)}${s.isActive ? '' : ' · Hidden online'}`}
                        openLabel={`Edit ${s.name}, ${speakDuration(s.durationMin)}, ${speakPaise(s.pricePaise)}`} onOpen={(e) => open(e, { service: s })}
                        switchLabel={`${s.name}, shown online`} checked={s.isActive} onToggle={() => toggle(s)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <p className="text-caption text-text-secondary">Switch = shown for online booking. Hidden services stay on old bookings and can still be added as walk-ins.</p>
          </>
        )}
      </div>
      {sheet && (
        <ServiceSheet
          service={sheet.service} categories={[...new Set(services.map((s) => s.category).filter(Boolean))]}
          onSaved={saved} onClose={closeSheet} onLoggedOut={onLoggedOut}
        />
      )}
    </main>
  )
}
