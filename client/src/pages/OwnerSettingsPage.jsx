// O9 · Settings. Every rule a customer sees is set here. Notes: docs/figma-notes-o2-o9-o10.md.
import { useId, useRef, useState } from 'react'
import { useOutletContext } from 'react-router'
import { OwnerDemoBanner, SHARED } from '../components/DemoBanner.jsx'
import { LogOut } from '../components/AccountMenu.jsx'
import { LoadState, useSheet } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { RowCard, SettingRow } from '../components/SettingRow.jsx'
import { AdvanceSheet, ClosedDatesSheet, HoursSheet, RuleSheet, SalonSheet } from '../components/SettingsSheets.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { useToast } from '../components/Toast.jsx'
import { Toggle } from '../components/Toggle.jsx'
import { stillToDo } from '../components/useBookingsToCheck.jsx'
import { api } from '../lib/api.js'
import { formatPaise, formatPhone } from '../lib/format.js'
import { closedLine, openingLines } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData } from '../lib/ownerData.js'
import { cancelText, placeLine, windowText } from '../lib/settings.js'
import { shortLink } from '../lib/share.js'

function Group({ title, note, children }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-body-strong">{title}</h2>
      <RowCard>{children}</RowCard>
      {note && <p className="text-caption text-text-secondary">{note}</p>}
    </section>
  )
}
/** A switch as a row of the card: as high as the others. */
const SwitchRow = (props) => <div className="py-2"><Toggle {...props} /></div>

export function Component() {
  const { salon: { timezone, isDemo }, wide, onLoggedOut, onSalonSaved } = useOutletContext()
  const toast = useToast()
  const { date } = useSalonClock(timezone)
  const { data, setData, error, retry } = useOwnerData('/owner/salon', onLoggedOut)
  const { sheet, open, close } = useSheet()
  const [saves, setSaves] = useState(0) // the setup warning looks again after each
  const sending = useRef(new Set())
  const salon = data?.salon
  const settings = salon?.settings
  const say = (message, variant = 'success') => toast.show({ atEnd: true, variant, message })
  const openSheet = (e, next) => { toast.close(); open(e, next) }

  const keep = (next) => setData((d) => ({ ...d, salon: { ...d.salon, ...next } }))
  function saved(message) {
    return (next, left) => {
      keep(next)
      onSalonSaved(next)
      setSaves((n) => n + 1)
      say(`${message}${stillToDo(left)}`)
    }
  }
  /** A switch counts at once, and goes back if the server says no. */
  async function flip(key, patch, back, message, what) {
    if (sending.current.has(key)) return
    sending.current.add(key)
    const put = (p) => setData((d) => ({ ...d, salon: { ...d.salon, settings: { ...d.salon.settings, ...p } } }))
    put(patch)
    try {
      await api.patch('/owner/salon', { settings: patch })
      say(message)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      put(back)
      say(`Could not change ${what}. ${err.message}`, 'error')
    } finally {
      sending.current.delete(key)
    }
  }
  /** On: the amount first, in its sheet. Saving that turns it on. */
  function flipAdvance(e) {
    const { advance } = settings
    if (!advance.enabled) return openSheet(e, { name: 'advance' })
    flip('advance', { advance: { ...advance, enabled: false } }, { advance }, 'No advance for new bookings', 'the advance')
  }
  const flipOne = (key, on, off, what) => () => flip(key, { [key]: !settings[key] }, { [key]: settings[key] }, settings[key] ? off : on, what)

  const shared = (action) => (isDemo ? undefined : action) // no button: the row only shows what is set
  const props = { onClose: close, onLoggedOut }
  const advance = settings?.advance
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Settings" wide={wide} />
      <div className={`flex max-w-[45rem] flex-col gap-4 ${wide ? '' : 'p-4'}`}>
        <OwnerDemoBanner />
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        <LoadState data={data} error={error} what="your settings" onRetry={retry} />
        {data && (
          <>
            <Group title="Salon" note={isDemo && `${SHARED} its details, opening hours and closed dates cannot be changed.`}>
              <SettingRow label="Salon details" text={[salon.name, salon.phone ? formatPhone(salon.phone) : 'No phone number yet', placeLine(salon.address)].filter(Boolean).join(' · ')} onOpen={shared((e) => openSheet(e, { name: 'salon' }))} />
              <SettingRow label="Opening hours" text={openingLines(salon).join(' · ') || 'Not set yet'} onOpen={shared((e) => openSheet(e, { name: 'hours' }))} />
              <SettingRow label="Closed dates" text={closedLine(salon, date)} onOpen={shared((e) => openSheet(e, { name: 'closedDates' }))} />
              <SettingRow label="Booking link" text={`${shortLink(data.bookingLink)} · never changes`} />
            </Group>
            <Group title="Booking rules">
              <SettingRow label="Free cancellation" text={cancelText(settings.cancellationHours)} onOpen={(e) => openSheet(e, { name: 'cancellationHours' })} />
              <SettingRow label="Book ahead" text={windowText(settings.bookingWindowDays)} onOpen={(e) => openSheet(e, { name: 'bookingWindowDays' })} />
              <SettingRow label="Slot hold while paying" text="10 minutes (fixed)" />
            </Group>
            <Group title="Payment">
              <SwitchRow label="Ask for an advance" description={advance.enabled ? `${formatPaise(advance.amountPaise)} per booking` : 'Customers pay a part when they book'} checked={advance.enabled} onToggle={flipAdvance} />
              {advance.enabled && <SettingRow label="Advance amount" text={formatPaise(advance.amountPaise)} onOpen={(e) => openSheet(e, { name: 'advance' })} />}
              <SwitchRow label="Allow “Pay at salon”" description="Customers can book without paying" checked={settings.payAtSalonAllowed} onToggle={flipOne('payAtSalonAllowed', 'Customers can pay at the salon', 'New bookings are paid online', '“Pay at salon”')} />
            </Group>
            <Group title="Emails">
              <SwitchRow label="Daily summary" description="Today's bookings, every morning at 8 am" checked={settings.dailySummaryEmail} onToggle={flipOne('dailySummaryEmail', 'You get the summary every morning', 'No more summary emails', 'the daily summary')} />
            </Group>
            <p className="text-caption text-text-secondary">New rules apply to new bookings only. Customers who already booked keep the rules they saw.</p>
          </>
        )}
        {!wide && <LogOut noteClass={isDemo ? '' : 'sr-only'} isDemo={isDemo} />}
      </div>
      {sheet?.name === 'salon' && <SalonSheet salon={salon} link={data.bookingLink} onSaved={saved('Salon details saved')} {...props} />}
      {sheet?.name === 'hours' && <HoursSheet salon={salon} today={date} onSaved={saved('Opening hours saved')} {...props} />}
      {sheet?.name === 'closedDates' && <ClosedDatesSheet salon={salon} today={date} onSaved={saved('Closed dates saved')} {...props} />}
      {sheet?.name === 'advance' && <AdvanceSheet settings={settings} onSaved={saved('Advance saved')} {...props} />}
      {['cancellationHours', 'bookingWindowDays'].includes(sheet?.name) && <RuleSheet rule={sheet.name} settings={settings} onSaved={saved('Booking rule saved')} {...props} />}
    </main>
  )
}
