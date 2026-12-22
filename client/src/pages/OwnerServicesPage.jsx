// O7 · Services. Notes: docs/figma-notes-o7-o8.md.
import { Pencil, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button } from '../components/Button.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { ServiceSheet } from '../components/ServiceSheet.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { useToast } from '../components/Toast.jsx'
import { Toggle } from '../components/Toggle.jsx'
import { api } from '../lib/api.js'
import { formatDuration, formatPaise, speakDuration, speakPaise } from '../lib/format.js'
import { useOwnerData, withSaved } from '../lib/ownerData.js'
import { Bone } from './WithSalon.jsx'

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
        {services?.length > 0 && <Button ref={addButton} icon={Plus} onClick={(e) => open(e, {})}>Add</Button>}
      </OwnerPageHeader>
      <div className={`flex flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        {!data && error && (
          <>
            <Banner variant="error" title="Could not load your services" message={error.message} />
            <Button variant="secondary" className="self-start" onClick={retry}>Retry</Button>
          </>
        )}
        {!data && !error && (
          <>
            <p role="status" className="sr-only">Loading…</p>
            <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-16" /><Bone className="h-16" /><Bone className="h-16" /></div>
          </>
        )}
        {services?.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border-strong px-4 py-8 text-center">
            <h2 className="text-body-strong">No services yet</h2>
            <p className="text-text-secondary">Customers choose from this list and see the price before they book.</p>
            <Button icon={Plus} onClick={(e) => open(e, {})}>Add your first service</Button>
          </div>
        )}
        {services?.length > 0 && (
          <>
            <p className="text-caption text-text-secondary">The switch shows a service online. Hidden services stay on old bookings, and you can still add them as walk-ins.</p>
            {byCategory(services).map(([category, list]) => (
              <section key={category} className="flex flex-col gap-3">
                <h2 className="text-heading-h3 break-words">{`${category || 'Other'} (${list.length})`}</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
                  {list.map((s) => (
                    <li key={s.id} className="flex items-center gap-1 rounded-md border border-border-strong bg-bg-surface py-3 pr-3 pl-4">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <p className="text-body-strong break-words">{s.name}</p>
                        <p className="text-caption text-text-secondary">
                          <span aria-hidden="true">{`${formatDuration(s.durationMin)} · ${formatPaise(s.pricePaise)}${s.isActive ? '' : ' · Hidden'}`}</span>
                          <span className="sr-only">{`${speakDuration(s.durationMin)}, ${speakPaise(s.pricePaise)}`}</span>
                        </p>
                      </div>
                      <IconButton icon={Pencil} label={`Edit ${s.name}`} onClick={(e) => open(e, { service: s })} />
                      <Toggle trackOnly label={`${s.name}, shown online`} checked={s.isActive} onToggle={() => toggle(s)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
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
