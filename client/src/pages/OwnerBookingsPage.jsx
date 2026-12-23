// O6 · Bookings: plan ahead, and find one booking. Notes: docs/figma-notes-o6.md.
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useOutletContext, useSearchParams } from 'react-router'
import { OwnerDemoBanner } from '../components/DemoBanner.jsx'
import { Banner } from '../components/Banner.jsx'
import { BookingCard, bookingCardId } from '../components/BookingCard.jsx'
import { BookingDrawer } from '../components/BookingDrawer.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { FilterRadio } from '../components/FilterChip.jsx'
import { Input } from '../components/Input.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { RadioGroup } from '../components/RadioGroup.jsx'
import { Select } from '../components/Select.jsx'
import { StatusPill, statusWord } from '../components/StatusPill.jsx'
import { useToast } from '../components/Toast.jsx'
import { WalkInSheet } from '../components/WalkInSheet.jsx'
import { apiQuery, byDay, dayTitle, LIST_STATUSES, moneyLine, nothingFound, paidOf, useBookings } from '../lib/bookings.js'
import { formatClock } from '../lib/format.js'
import { useDesktop, useSalonClock } from '../lib/owner.js'
import { useOwnerData } from '../lib/ownerData.js'
import { movedToast } from '../lib/today.js'
import { Bone } from './WithSalon.jsx'

const DEBOUNCE_MS = 300
const DATES = [['', 'Upcoming'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['custom', 'Pick dates']]
const FILTERS = ['q', 'date', 'staff', 'status']
const plural = (n) => `${n} booking${n === 1 ? '' : 's'}`

function Days({ bookings, today, onOpen }) {
  return byDay(bookings).map(([date, list]) => (
    <section key={date} aria-labelledby={`day-${date}`} className="flex flex-col gap-3">
      <h2 id={`day-${date}`} className="text-body-strong">{dayTitle(date, today)}</h2>
      <ul className="flex flex-col gap-3">
        {list.map((b) => (
          <li key={b.id}><BookingCard booking={{ ...b, customer: b.customer.name, serviceLabel: b.services.join(' + ') }} staffName={b.staffName} money={moneyLine(b)} onOpen={() => onOpen(b.id)} /></li>
        ))}
      </ul>
    </section>
  ))
}

/** 1440. The whole row can be clicked; the name in it is the button for keyboard and screen reader. */
function Table({ bookings, today, onOpen }) {
  return (
    // clip, not hidden: that would be a scroll box of its own, and the head would not stick to the page
    <div className="overflow-clip rounded-md border border-border-strong bg-bg-surface">
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">Bookings by day and time</caption>
        <thead>
          <tr>
            {['Date & time', 'Customer', 'Services', 'Stylist', 'Status', 'Paid'].map((name) => (
              <th key={name} scope="col" className="sticky top-0 border-b border-border-default bg-bg-subtle px-4 py-3 text-caption">{name}</th>
            ))}
          </tr>
        </thead>
        {byDay(bookings).map(([date, list]) => (
          <tbody key={date}>
            <tr><th scope="rowgroup" colSpan={6} className="border-b border-border-default bg-bg-canvas px-4 py-2 text-caption">{dayTitle(date, today)}</th></tr>
            {list.map((b) => (
              <tr key={b.id} onClick={() => onOpen(b.id)} className="cursor-pointer hovered:bg-bg-subtle *:border-b *:border-border-default *:px-4 *:py-3">
                <td className="whitespace-nowrap">{`${formatClock(b.time)} – ${formatClock(b.end)}`}</td>
                <td>
                  <button type="button" id={bookingCardId(b.id)} aria-haspopup="dialog" className="cursor-pointer rounded-sm text-left text-body-strong break-words outline-border-focus hovered:text-text-brand focused:outline-width-strong focused:outline-offset-2">{b.customer.name}</button>
                </td>
                <td>{b.services.join(' + ')}</td>
                <td>{b.staffName}</td>
                <td className="whitespace-nowrap"><StatusPill status={b.status} /></td>
                <td>{paidOf(b)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

const Empty = ({ title, text, children }) => (
  <div className="flex flex-col gap-3">
    <h2 className="text-body-strong">{title}</h2>
    <p className="text-caption text-text-secondary">{text}</p>
    {children}
  </div>
)

const isPhone = (q) => q.replace(/\D/g, '').length >= 4

/**
 * The filters live in the address bar: refresh, "back" and a bookmark keep them.
 * Not so a search for a phone number: it would stay in the history of a shared computer. It lives only in this page.
 */
function useFilters() {
  const [params, setParams] = useSearchParams()
  const { key, state } = useLocation()
  const inUrl = params.get('q') ?? ''
  const [phone, setPhone] = useState('')
  const [text, setText] = useState(inUrl) // what is in the field; the search follows after the debounce
  const latest = useRef(params)
  const timer = useRef(null)
  useEffect(() => { latest.current = params })
  useEffect(() => () => clearTimeout(timer.current), []) // or it would lead back here from the next page

  function apply(patch) {
    clearTimeout(timer.current)
    const next = new URLSearchParams(latest.current)
    if ('q' in patch) {
      const hide = isPhone(patch.q)
      // From a number to a name: the number goes when the name is in the address, or there would be a search for all between.
      if (hide || !patch.q) setPhone(hide ? patch.q : '')
      if (hide) patch = { ...patch, q: '' }
    }
    for (const [name, value] of Object.entries(patch)) if (value) next.set(name, value); else next.delete(name)
    if (next.toString() === latest.current.toString()) return
    latest.current = next
    setParams(next, { replace: true, preventScrollReset: true, state: { own: true } })
  }

  // Opened, or changed from outside, e.g. "Bookings" in the menu. Our own change must not overwrite what is being typed.
  useEffect(() => {
    if (state?.own) return
    clearTimeout(timer.current)
    setText(inUrl)
    setPhone('')
    if (isPhone(inUrl)) apply({ q: inUrl })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { if (inUrl && !isPhone(inUrl)) setPhone('') }, [inUrl])

  const all = new URLSearchParams(params)
  if (!inUrl && phone) all.set('q', phone)
  return {
    params: all, text,
    set: (patch) => apply({ q: text.trim(), ...patch }), // with a search that is still waiting
    search(value) {
      setText(value)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => apply({ q: value.trim() }), DEBOUNCE_MS)
    },
    clear() {
      setText('')
      apply({ q: '', date: '', from: '', to: '', staff: '', status: '' })
    },
  }
}

export function Component() {
  const { salon, wide, onLoggedOut } = useOutletContext()
  const desktop = useDesktop()
  const toast = useToast()
  const { date: today, clock } = useSalonClock(salon.timezone)
  const { params, text, set, search, clear } = useFilters()
  const { data: people } = useOwnerData('/owner/staff', onLoggedOut) // without it the list still works
  const { list, loading, error, moreError, busyMore, more, reload } = useBookings(apiQuery(params, today), onLoggedOut)
  const [openId, setOpenId] = useState(null)
  const [adding, setAdding] = useState(false)
  const heading = useRef(null)
  const searchField = useRef(null)
  const newButton = useRef(null)
  const later = useRef(null) // a toast under an open sheet is neither seen nor heard
  const shown = useRef(null) // how many rows there were before "Load more"
  const lastRow = useRef(null) // { id, element }: got the focus when the drawer closed

  const bookings = list?.bookings ?? []
  const filtered = FILTERS.some((name) => params.get(name))
  const dates = DATES.some(([value]) => value === params.get('date')) ? params.get('date') : ''
  const [from, to] = [params.get('from') ?? '', params.get('to') ?? '']
  const staffId = params.get('staff') ?? ''
  const status = LIST_STATUSES.includes(params.get('status')) ? params.get('status') : ''

  const rowOrHeading = (id) => document.getElementById(bookingCardId(id)) ?? heading.current
  useEffect(() => {
    // After "Load more" the button may be gone: go on at the first new row.
    if (shown.current !== null && bookings.length > shown.current) {
      document.getElementById(bookingCardId(bookings[shown.current].id))?.focus()
      shown.current = null
    }
    // A slow answer can take the row away that has the focus.
    const last = lastRow.current
    if (!last || last.element?.isConnected) return
    lastRow.current = null
    if (document.activeElement === document.body) rowOrHeading(last.id)?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list])

  const open = (id) => { toast.close(); setOpenId(id) }
  function tellLater() {
    if (later.current) toast.show({ atEnd: true, variant: 'success', ...later.current })
    later.current = null
  }
  function closeDrawer() {
    const id = openId
    setOpenId(null)
    setTimeout(() => {
      const element = rowOrHeading(id)
      element?.focus()
      lastRow.current = { id, element }
    })
    tellLater()
  }
  function closeNew() {
    setAdding(false)
    newButton.current?.focus()
    tellLater()
  }
  const loadMore = () => { shown.current = bookings.length; more() }
  const clearAll = () => { clear(); searchField.current.focus() } // the button goes away

  const [h, m] = clock.split(':')
  const ready = !error && !loading
  const none = ready && !list.hasAny // not one booking: nothing to filter yet
  const left = ready && list.total > bookings.length
  const word = (value, name) => <option key={value} value={value}>{name}</option>

  const searchInput = <Input ref={searchField} type="search" label="Search" placeholder="Name or phone" icon={Search} autoComplete="off" enterKeyHint="search" maxLength={60} value={text} onChange={(e) => search(e.target.value)} />
  const selects = (
    <div className={`grid grid-cols-2 gap-2 ${desktop ? 'w-[27rem] shrink-0' : ''}`}>
      <Select label="Stylist" value={staffId} onChange={(e) => set({ staff: e.target.value })}>
        <option value="">All stylists</option>
        {people?.staff.map((s) => word(s.id, s.isActive ? s.name : `${s.name} (not working here)`))}
      </Select>
      <Select label="Status" value={status} onChange={(e) => set({ status: e.target.value })}>
        <option value="">All statuses</option>
        {LIST_STATUSES.map((s) => word(s, statusWord(s)))}
      </Select>
    </div>
  )
  const days = (
    <>
      <RadioGroup label="Date" className="flex flex-wrap gap-2">
        {DATES.map(([value, name]) => <FilterRadio key={value} name="date" label={name} selected={dates === value} onSelect={() => set({ date: value, from: value === 'custom' ? today : '', to: '' })} />)}
      </RadioGroup>
      {dates === 'custom' && (
        <div className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
          <Input type="date" label="From" value={from} onChange={(e) => set({ from: e.target.value })} />
          <Input type="date" label="To" min={from} value={to} error={from && to && to < from && 'Must not be before "From"'} onChange={(e) => set({ to: e.target.value })} />
        </div>
      )}
    </>
  )
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Bookings" titleRef={heading} wide={wide}>
        <Button ref={newButton} variant={wide ? 'primary' : 'secondary'} onClick={() => { toast.close(); setAdding(true) }}>Add walk-in</Button>
      </OwnerPageHeader>
      <div className={`flex flex-col gap-4 ${wide ? '' : 'p-4'}`}>
        <OwnerDemoBanner />
        {!none && (
          <form role="search" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); set({}) }}>
            {/* In the order of the screen, so that Tab follows the eye. */}
            {desktop ? <><div className="flex gap-4">{searchInput}{selects}</div>{days}</> : <>{searchInput}{days}{selects}</>}
          </form>
        )}
        {/* Always the same element, or a screen reader would not say the change. While loading it stands under the skeletons. */}
        <p role="status" className={`text-caption text-text-secondary empty:hidden ${loading ? 'order-last' : ''}`}>{loading ? 'Loading bookings…' : error || none ? '' : plural(list.total)}</p>
        {error && (
          <>
            <Banner variant="error" title="Could not load your bookings" message={error.message} />
            <Button variant="secondary" className={wide ? 'self-start' : ''} onClick={reload}>Try again</Button>
            {filtered && <Button variant="ghost" className={wide ? 'self-start' : ''} onClick={clearAll}>Clear filters</Button>}
          </>
        )}
        {loading && <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-[7.25rem]" /><Bone className="h-[7.25rem]" /><Bone className="h-[7.25rem]" /></div>}
        {ready && bookings.length > 0 && (desktop ? <Table bookings={bookings} today={today} onOpen={open} /> : <Days bookings={bookings} today={today} onOpen={open} />)}
        {left && moreError && <Banner variant="error" title="Could not load more bookings" message={moreError.message} />}
        {left && (
          <div className={`flex gap-3 ${wide ? 'items-center' : 'flex-col'}`}>
            <Button variant="secondary" loading={busyMore} loadingLabel="Loading…" onClick={loadMore}>Load more</Button>
            <p className="text-caption text-text-secondary">{`Showing ${bookings.length} of ${list.total}`}</p>
          </div>
        )}
        {none && (
          <Empty title="No bookings yet" text="Share your booking link so customers can book on their own. Walk-ins you add also show up here.">
            <ButtonLink to="/owner/share" className={wide ? 'self-start' : ''}>Share your booking link</ButtonLink>
          </Empty>
        )}
        {ready && !none && list.total === 0 && (filtered ? (
          <Empty title="No bookings match" text={nothingFound({ q: params.get('q'), staffName: people?.staff.find((s) => s.id === staffId)?.name, status, date: dates })}>
            <Button variant="secondary" className={wide ? 'self-start' : ''} onClick={clearAll}>Clear filters</Button>
          </Empty>
        ) : (
          <Empty title="No bookings from today on" text="Pick dates to see earlier ones.">
            <ButtonLink variant="secondary" to="/owner/share" className={wide ? 'self-start' : ''}>Share your booking link</ButtonLink>
          </Empty>
        ))}
      </div>
      {adding && (
        <WalkInSheet
          version={h * 4 + Math.ceil(m / 15)} onLoggedOut={onLoggedOut} onClose={closeNew}
          onAdded={(b) => { later.current = { message: `Walk-in added for ${b.staffName}` }; reload() }}
        />
      )}
      {openId && (
        <BookingDrawer
          key={openId} id={openId} today={today} onLoggedOut={onLoggedOut} onClose={closeDrawer} onChanged={reload}
          onMoved={(b) => { later.current = movedToast(b, today); reload() }}
        />
      )}
    </main>
  )
}
