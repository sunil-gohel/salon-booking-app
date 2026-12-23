// Dev only (see routes.jsx): every Figma variant side by side, to compare with 03.1 Components.
import { ChevronLeft, House, Phone, Scissors } from 'lucide-react'
import { Banner } from '../components/Banner.jsx'
import { BookingCard } from '../components/BookingCard.jsx'
import { Button } from '../components/Button.jsx'
import { DateChip } from '../components/DateChip.jsx'
import { IconButton } from '../components/IconButton.jsx'
import { Input } from '../components/Input.jsx'
import { Select } from '../components/Select.jsx'
import { NavItem } from '../components/NavItem.jsx'
import { OptionCard } from '../components/OptionCard.jsx'
import { ServiceCard } from '../components/ServiceCard.jsx'
import { FilterChip, FilterRadio } from '../components/FilterChip.jsx'
import { StatCard } from '../components/StatCard.jsx'
import { StatusPill } from '../components/StatusPill.jsx'
import { Logo } from '../components/Logo.jsx'
import { RowCard, SettingRow } from '../components/SettingRow.jsx'
import { ShareLink } from '../components/ShareLink.jsx'
import { Stepper } from '../components/Stepper.jsx'
import { StickyFooter } from '../components/StickyFooter.jsx'
import { SummaryCard } from '../components/SummaryCard.jsx'
import { TimeSlotChip } from '../components/TimeSlotChip.jsx'
import { Toast, useToast } from '../components/Toast.jsx'
import { Toggle, ToggleRow } from '../components/Toggle.jsx'

const Section = ({ title, children }) => (
  <section className="flex flex-col gap-4 rounded-lg bg-bg-surface p-4">
    <h2 className="text-heading-h2">{title}</h2>
    {children}
  </section>
)
const Cell = ({ name, children }) => (
  <div className="flex flex-col items-start gap-2">
    <span className="text-caption text-text-secondary">{name}</span>
    {children}
  </div>
)

const BUTTON_STATES = {
  Default: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' },
  Disabled: { disabled: true }, Loading: { loading: true, loadingLabel: 'Booking…' },
}
const INPUT_STATES = {
  Default: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus', defaultValue: '98250 12345' }, Filled: { defaultValue: '98250 12345' },
  Error: { defaultValue: '98250 12345', error: 'Enter a valid 10-digit mobile number' }, 'Error + Focus': { 'data-preview': 'focus', defaultValue: '98250 12345', error: 'Enter a valid 10-digit mobile number' }, Disabled: { defaultValue: '98250 12345', disabled: true },
}
const HAIRCUT = { name: 'Haircut & blow dry', durationMin: 45, staffNames: ['Shreya', 'Ravi'], pricePaise: 71900, onToggle: () => {} }
const BOOKING = { customer: 'Priya Shah', time: '10:30', end: '12:15', serviceLabel: 'Haircut & blow dry + 1', status: 'booked', paidPaise: 20000, dueAtSalonPaise: 141900 }
const TOAST = { message: 'New booking · Priya Shah · 10:30 am', actionLabel: 'View' }

export function Component() {
  const toast = useToast()
  return (
    <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8">
      <h1 className="text-heading-h1">Components</h1>

      <Section title="Button">
        {['primary', 'secondary', 'ghost'].map((variant) => (
          <div key={variant} className="flex flex-wrap gap-4">
            {Object.entries(BUTTON_STATES).map(([name, props]) => (
              <Cell key={name} name={`${variant} · ${name}`}><Button variant={variant} {...props}>Book now</Button></Cell>
            ))}
            <Cell name={`${variant} · Icon`}><Button variant={variant} icon={Scissors}>Book now</Button></Cell>
          </div>
        ))}
      </Section>

      <Section title="IconButton">
        <div className="flex flex-wrap gap-4">
          {Object.entries({ Default: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' }, Disabled: { disabled: true } }).map(([name, props]) => (
            <Cell key={name} name={name}><IconButton icon={ChevronLeft} label="Back" {...props} /></Cell>
          ))}
        </div>
      </Section>

      <Section title="Input">
        <div className="grid gap-6 tablet:grid-cols-3">
          {Object.entries(INPUT_STATES).map(([name, props]) => (
            <Cell key={name} name={name}>
              <Input label="Phone number" helperText="We'll send booking updates here" icon={Phone} type="tel" autoComplete="off" placeholder="98765 43210" {...props} />
            </Cell>
          ))}
          <Cell name="Select"><Select label="Duration" defaultValue="45"><option>30</option><option>45</option></Select></Cell>
        </div>
      </Section>

      <Section title="ServiceCard">
        <div className="grid gap-4 tablet:grid-cols-2">
          {[false, true].map((selected) => Object.entries({ Default: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' } }).map(([name, props]) => (
            <div key={`${selected}${name}`} className="flex max-w-[328px] flex-col gap-2">
              <span className="text-caption text-text-secondary">{`${selected ? 'Selected' : 'Not selected'} · ${name}`}</span>
              <ServiceCard {...HAIRCUT} selected={selected} {...props} />
            </div>
          )))}
          <div className="max-w-[328px]"><ServiceCard {...HAIRCUT} unavailable="Not available today" /></div>
        </div>
      </Section>

      <Section title="OptionCard">
        <div className="grid gap-4 tablet:grid-cols-2">
          {[false, true].map((selected) => Object.entries({ Default: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' } }).map(([name, props]) => (
            <div key={`${selected}${name}`} className="flex max-w-[328px] flex-col gap-2">
              <span className="text-caption text-text-secondary">{`${selected ? 'Selected' : 'Not selected'} · ${name}`}</span>
              <OptionCard name={`${selected}${name}`} title="Shreya" description="Senior stylist · Next free: Today · 10:30 am" selected={selected} onSelect={() => {}} {...props} />
            </div>
          )))}
          <div className="max-w-[328px]"><OptionCard name="off" title="Ravi" description="Doesn't do Hair spa" disabled /></div>
        </div>
      </Section>

      <Section title="DateChip">
        <div className="flex flex-wrap gap-4">
          {Object.entries({ Available: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' }, Selected: { selected: true }, Full: { status: 'full' }, Closed: { status: 'closed' } }).map(([name, props]) => (
            <Cell key={name} name={name}><DateChip name={`d${name}`} date="2026-12-14" status="open" free={6} onSelect={() => {}} {...props} /></Cell>
          ))}
        </div>
      </Section>

      <Section title="TimeSlotChip">
        <div className="flex flex-wrap gap-4">
          {Object.entries({ Available: {}, Hover: { 'data-preview': 'hover' }, Focus: { 'data-preview': 'focus' }, Pressed: { 'data-preview': 'pressed' }, Selected: { selected: true }, Taken: { taken: true }, 'Without stylist': { stylist: undefined }, 'With am / pm': { stylist: undefined, period: true, selected: true } }).map(([name, props]) => (
            <Cell key={name} name={name}><TimeSlotChip name={`t${name}`} time="10:30" stylist="Shreya" onSelect={() => {}} {...props} /></Cell>
          ))}
        </div>
      </Section>

      <Section title="Stepper">
        <div className="grid gap-6 tablet:grid-cols-2">{[1, 2, 3, 4].map((n) => <Stepper key={n} current={n} />)}</div>
      </Section>

      <Section title="Logo"><Logo /></Section>

      <Section title="Stepper (O2), RowCard with SettingRow">
        <div className="flex max-w-customer flex-col gap-4">
          <Stepper current={2} steps={['Salon', 'Services', 'Staff & hours', 'Share link']} label="Setup progress" />
          <RowCard>
            <SettingRow label="Opening hours" text="Mon–Sat 10 am – 9 pm · Sun closed" onOpen={() => {}} />
            <SettingRow label="Slot hold while paying" text="10 minutes (fixed)" />
          </RowCard>
        </div>
      </Section>

      <Section title="ShareLink">
        <div className="max-w-customer"><ShareLink salonName="Glow Unisex Salon" link="https://example.com/s/glow-unisex-salon" /></div>
      </Section>

      <Section title="SummaryCard">
        <SummaryCard
          salonName="Glow Unisex Salon"
          when="Mon 14 Dec · 10:30 am – 12:15 pm"
          staffName="Shreya"
          items={[{ name: 'Hair spa', pricePaise: 90000, durationMin: 60 }, { name: 'Haircut + blow dry', pricePaise: 71900, durationMin: 45 }]}
          totalPaise={161900}
          split="Pay now ₹200 · At salon ₹1,419"
        />
        <SummaryCard
          salonName="Glow Unisex Salon"
          when="Mon 14 Dec · 10:30 am – 12:15 pm"
          staffName="Shreya"
          items={[{ name: 'Hair spa', pricePaise: 90000, durationMin: 60 }, { name: 'Haircut + blow dry', pricePaise: 71900, durationMin: 45 }]}
          totalPaise={161900}
          split="Pay now ₹200 · At salon ₹1,419"
          edit={{ time: '#', stylist: '#', services: '#' }}
        />
      </Section>
      <Section title="StickyFooter">
        <StickyFooter summary="2 services · 1h 45m" total="₹1,619" spoken="" />
        <StickyFooter summary="Pick at least 1 service" total="₹0" spoken="" disabled />
        <StickyFooter summary="Advance now · ₹1,419 at salon" total="₹200" spoken="" loading loadingLabel="Booking…" />
      </Section>

      <Section title="FilterChip">
        <div className="flex flex-wrap gap-2">
          <FilterChip label="Haircut" onToggle={() => {}} />
          <FilterChip label="Beard trim" selected onToggle={() => {}} />
          <FilterChip label="Hover" data-preview="hover" onToggle={() => {}} />
          <FilterChip label="Selected, hover" selected data-preview="hover" onToggle={() => {}} />
          <FilterChip label="Pressed" data-preview="pressed" onToggle={() => {}} />
          <FilterChip label="Selected, pressed" selected data-preview="pressed" onToggle={() => {}} />
          <FilterChip label="Hair spa" tag="Not shown online" onToggle={() => {}} />
          <FilterChip label="Head massage" data-preview="focus" onToggle={() => {}} />
          <FilterRadio name="dev-date" label="Radio: Today" selected onSelect={() => {}} />
        </div>
      </Section>
      <Section title="Toggle">
        <div className="grid gap-4 tablet:grid-cols-4">
          {[true, false].flatMap((checked) => [['default', {}], ['hover', { 'data-preview': 'hover' }], ['focus', { 'data-preview': 'focus' }], ['disabled', { disabled: true }]].map(([name, props]) => (
            <Toggle key={`${checked} ${name}`} label="Ask for advance" description={`${checked ? 'On' : 'Off'} · ${name}`} checked={checked} onToggle={() => {}} {...props} />
          )))}
          <ToggleRow label="Haircut" description="45 min · ₹719" openLabel="Edit Haircut" switchLabel="Haircut, shown online" checked onOpen={() => {}} onToggle={() => {}} />
        </div>
      </Section>
      <Section title="StatCard">
        <dl className="flex flex-wrap gap-4">
          <StatCard label="Booked" value="12" hint="3 still to come" />
          <StatCard tone="brand" label="Taken today" value="₹6,480" hint="₹1,419 to collect" />
        </dl>
      </Section>

      <Section title="BookingCard">
        <div className="flex flex-wrap gap-4">
          {['', 'hover', 'focus', 'pressed'].map((state) => (
            <Cell key={state} name={state || 'default'}><BookingCard booking={{ ...BOOKING, id: state }} staffName="Shreya" onOpen={() => {}} data-preview={state || undefined} /></Cell>
          ))}
        </div>
      </Section>

      <Section title="NavItem">
        <div className="flex flex-wrap gap-4">
          {['', 'hover', 'focus'].map((state) => <Cell key={state} name={state || 'default'}><NavItem to="/owner" icon={House} data-preview={state || undefined}>Today</NavItem></Cell>)}
          <Cell name="current"><NavItem to="/dev/components" icon={House}>Today</NavItem></Cell>
        </div>
      </Section>

      <Section title="StatusPill">
        <div className="flex flex-wrap gap-4">
          {['booked', 'waiting', 'in_chair', 'completed', 'cancelled', 'no_show'].map((s) => <StatusPill key={s} status={s} />)}
        </div>
      </Section>

      <Section title="Banner">
        <div className="grid gap-4 tablet:grid-cols-2">
          {['info', 'success', 'warning', 'error'].map((v) => (
            <Banner key={v} variant={v} title="Short title: what happened" message="One line: what it means and what to do next." />
          ))}
        </div>
      </Section>

      <Section title="Toast">
        <div className="grid gap-4 tablet:grid-cols-3">
          {['default', 'success', 'error'].map((v) => <Toast key={v} variant={v} {...TOAST} onDismiss={v === 'error' ? () => {} : undefined} />)}
          <Toast variant="success" message="Moved to 12:15 pm with Ravi. No email sent, please call Priya Shah" actionLabel="Call" actionHref="tel:+919800000000" onDismiss={() => {}} />
        </div>
        <div className="flex flex-wrap gap-4">
          <Button variant="secondary" onClick={() => toast.show(TOAST)}>Show toast (6 s)</Button>
          <Button variant="secondary" onClick={() => toast.show({ variant: 'error', message: 'Could not save the booking' })}>Show error (stays)</Button>
        </div>
      </Section>
    </main>
  )
}
