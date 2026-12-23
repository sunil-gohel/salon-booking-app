// O9 · Salon settings. Every rule a customer sees is set here. Notes: docs/figma-notes-o2-o9-o10.md.
import { useId, useRef, useState } from 'react'
import { useOutletContext } from 'react-router'
import { Account } from '../components/AccountMenu.jsx'
import { LoadState, useSheet } from '../components/OwnerParts.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { SettingRow } from '../components/SettingRow.jsx'
import { AdvanceSheet, ClosedDatesSheet, HoursSheet, RuleSheet, SalonSheet } from '../components/SettingsSheets.jsx'
import { SetupWarning } from '../components/SetupWarning.jsx'
import { useToast } from '../components/Toast.jsx'
import { Toggle, ToggleRow } from '../components/Toggle.jsx'
import { stillToDo } from '../components/useBookingsToCheck.jsx'
import { api } from '../lib/api.js'
import { formatPaise, formatPhone } from '../lib/format.js'
import { closedLine, openingLines } from '../lib/hours.js'
import { useSalonClock } from '../lib/owner.js'
import { useOwnerData } from '../lib/ownerData.js'
import { addressLine, cancelText, windowText } from '../lib/settings.js'

function Group({ title, children }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-body-strong text-text-secondary">{title}</h2>
      {children}
    </section>
  )
}
const Box = ({ children }) => <div className="rounded-md border border-border-strong bg-bg-surface px-4 py-2">{children}</div>

export function Component() {
  const { salon: { timezone }, email, wide, onLoggedOut, onSalonSaved } = useOutletContext()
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
  function flipAdvance(e) {
    const { advance } = settings
    if (!advance.enabled && !advance.amountPaise) return openSheet(e, { name: 'advance', on: true }) // needs an amount
    flip('advance', { advance: { ...advance, enabled: !advance.enabled } }, { advance }, advance.enabled ? 'No advance for new bookings' : `New bookings ask for ${formatPaise(advance.amountPaise)}`, 'the advance')
  }
  const flipOne = (key, on, off, what) => () => flip(key, { [key]: !settings[key] }, { [key]: settings[key] }, settings[key] ? off : on, what)

  const props = { onClose: close, onLoggedOut }
  const advanceNow = settings?.advance.enabled ? `${formatPaise(settings.advance.amountPaise)} per booking` : 'Off'
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Salon settings" wide={wide} />
      <div className={`flex max-w-[45rem] flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <SetupWarning version={saves} onLoggedOut={onLoggedOut} />
        <LoadState data={data} error={error} what="your settings" onRetry={retry} />
        {data && (
          <>
            <Group title="Salon">
              <SettingRow label="Salon details" lines={[salon.name, salon.phone ? formatPhone(salon.phone) : 'No phone number yet', addressLine(salon.address) || 'No address yet']} onOpen={(e) => openSheet(e, { name: 'salon' })} />
              <SettingRow label="Opening hours" lines={salon.openingHours.length ? openingLines(salon) : ['Not set yet']} onOpen={(e) => openSheet(e, { name: 'hours' })} />
              <SettingRow label="Closed dates" lines={[closedLine(salon, date)]} onOpen={(e) => openSheet(e, { name: 'closedDates' })} />
              <SettingRow label="Booking link" lines={[data.bookingLink, 'Never changes, so shared links and QR codes keep working']} />
            </Group>
            <Group title="Booking rules">
              <SettingRow label="Free cancellation until" lines={[cancelText(settings.cancellationHours)]} onOpen={(e) => openSheet(e, { name: 'cancellationHours' })} />
              <SettingRow label="Customers can book up to" lines={[windowText(settings.bookingWindowDays)]} onOpen={(e) => openSheet(e, { name: 'bookingWindowDays' })} />
              <SettingRow label="Slot hold during payment" lines={['10 minutes (fixed)']} />
            </Group>
            <Group title="Payment">
              <Box>
                <ToggleRow
                  label="Ask for advance" description={advanceNow} openLabel={`Ask for advance, ${advanceNow}, change amount`} switchLabel="Ask for advance"
                  checked={settings.advance.enabled} onOpen={(e) => openSheet(e, { name: 'advance' })} onToggle={flipAdvance}
                />
              </Box>
              <Box>
                <Toggle label="Allow “Pay at salon”" description="Customers can book without paying online" checked={settings.payAtSalonAllowed} onToggle={flipOne('payAtSalonAllowed', 'Customers can pay at the salon', 'New bookings are paid online', '“Pay at salon”')} />
              </Box>
            </Group>
            <Group title="Notifications">
              <Box>
                <Toggle label="Daily summary email" description="Every morning at 8 am" checked={settings.dailySummaryEmail} onToggle={flipOne('dailySummaryEmail', 'You get the summary every morning', 'No more summary emails', 'the summary email')} />
              </Box>
            </Group>
          </>
        )}
        {!wide && <Account email={email} />}
      </div>
      {sheet?.name === 'salon' && <SalonSheet salon={salon} onSaved={saved('Salon details saved')} {...props} />}
      {sheet?.name === 'hours' && <HoursSheet salon={salon} today={date} onSaved={saved('Opening hours saved')} {...props} />}
      {sheet?.name === 'closedDates' && <ClosedDatesSheet salon={salon} today={date} onSaved={saved('Closed dates saved')} {...props} />}
      {sheet?.name === 'advance' && <AdvanceSheet settings={settings} on={sheet.on} onSaved={saved('Advance saved')} {...props} />}
      {['cancellationHours', 'bookingWindowDays'].includes(sheet?.name) && <RuleSheet rule={sheet.name} settings={settings} onSaved={saved('Booking rule saved')} {...props} />}
    </main>
  )
}
