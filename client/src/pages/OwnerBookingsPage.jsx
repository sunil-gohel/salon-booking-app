// O6 · Bookings: plan ahead, and find one booking. Notes: docs/figma-notes-o6.md.
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { BookingDrawer } from '../components/BookingDrawer.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { FilterChip } from '../components/FilterChip.jsx'
import { Input } from '../components/Input.jsx'
import { OwnerPageHeader } from '../components/OwnerPageHeader.jsx'
import { StatusPill, statusWord } from '../components/StatusPill.jsx'
import { useToast } from '../components/Toast.jsx'
import { WalkInSheet } from '../components/WalkInSheet.jsx'
import { apiQuery, byDay, dayTitle, LIST_STATUSES, moneyLine, useBookings } from '../lib/bookings.js'
import { formatClock } from '../lib/format.js'
import { useDesktop, useSalonClock } from '../lib/owner.js'
import { useOwnerData } from '../lib/ownerData.js'
import { movedToast } from '../lib/today.js'
import { Bone } from './WithSalon.jsx'

const DEBOUNCE_MS = 300
const DATES = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['custom', 'Pick dates']]
const FILTERS = ['q', 'date', 'staff', 'status']
const rowId = (id) => `row-${id}`
const count = (n) => `${n} booking${n === 1 ? '' : 's'}`
const spoken = (b, today) => [dayTitle(b.date, today), formatClock(b.time), b.customer.name, b.services.join(', '), `with ${b.staffName}`, statusWord(b.status), moneyLine(b)].join(', ')

function Days({ bookings, today, onOpen }) {
  return byDay(bookings).map(([date, list]) => (
    <section key={date} aria-labelledby={`day-${date}`} className="flex flex-col gap-3">
      <h2 id={`day-${date}`} className="text-body-strong">{dayTitle(date, today)}</h2>
      <ul className="flex flex-col gap-3">
        {list.map((b) => (
          <li key={b.id}>
            <button
              type="button" id={rowId(b.id)} aria-haspopup="dialog" aria-label={spoken(b, today)} onClick={() => onOpen(b.id)}
              className="flex w-full cursor-pointer gap-3 rounded-md border border-border-strong bg-bg-surface p-4 text-left outline-border-focus focused:outline-width-strong focused:outline-offset-2 hovered:border-border-hover hovered:bg-bg-subtle pressed:border-text-primary pressed:bg-bg-subtle"
            >
              <span className="min-w-[4.25rem] shrink-0 py-1 text-body-strong">{formatClock(b.time)}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="min-w-0 text-body-strong break-words">{b.customer.name}</span>
                  <StatusPill status={b.status} />
                </span>
                <span className="text-caption break-words text-text-secondary">{[b.services.join(', '), b.staffName, moneyLine(b)].join(' · ')}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  ))
}

/** 1440: the day is a column here. The whole row can be clicked; the button in it is for keyboard and screen reader. */
function Table({ bookings, today, onOpen }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-left">
      <caption className="sr-only">Bookings by date and time</caption>
      <thead>
        <tr>
          {['Date & time', 'Customer', 'Services', 'Stylist', 'Status', 'Paid'].map((name) => (
            <th key={name} scope="col" className="sticky top-0 border-b border-border-strong bg-bg-canvas px-3 py-3 text-caption text-text-secondary">{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {bookings.map((b) => (
          <tr key={b.id} onClick={() => onOpen(b.id)} className="cursor-pointer bg-bg-surface hovered:bg-bg-subtle *:border-b *:border-border-default *:px-3 *:py-4">
            <td className="whitespace-nowrap">{`${dayTitle(b.date, today)}, ${formatClock(b.time)}`}</td>
            <td>
              <button type="button" id={rowId(b.id)} aria-haspopup="dialog" className="cursor-pointer rounded-sm text-left text-body-strong break-words outline-border-focus hovered:text-text-brand focused:outline-width-strong focused:outline-offset-2">{b.customer.name}</button>
            </td>
            <td>{b.services.join(', ')}</td>
            <td>{b.staffName}</td>
            <td className="whitespace-nowrap"><StatusPill status={b.status} /></td>
            <td>{moneyLine(b)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const Empty = ({ title, text, children }) => (
  <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border-strong px-4 py-8 text-center">
    <h2 className="text-body-strong">{title}</h2>
    {text && <p className="text-text-secondary">{text}</p>}
    {children}
  </div>
)

/** The filters live in the address bar: refresh, "back" and a bookmark keep them. */
function useFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [text, setText] = useState(q) // what is in the field; the address follows after the debounce
  const latest = useRef(params)
  const written = useRef(q)
  const timer = useRef(null)
  useEffect(() => { latest.current = params })
  useEffect(() => () => clearTimeout(timer.current), []) // or it would lead back here from the next page
  // Changed from outside, e.g. "Bookings" in the menu. Our own change must not overwrite what is being typed.
  useEffect(() => {
    if (written.current === q) return
    written.current = q
    clearTimeout(timer.current)
    setText(q)
  }, [q])

  function apply(patch) {
    clearTimeout(timer.current)
    const next = new URLSearchParams(latest.current)
    for (const [name, value] of Object.entries(patch)) if (value) next.set(name, value); else next.delete(name)
    written.current = next.get('q') ?? ''
    if (next.toString() === latest.current.toString()) return
    latest.current = next
    setParams(next, { replace: true, preventScrollReset: true })
  }
  return {
    params, text,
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
  const dates = params.get('date')
  const [from, to] = [params.get('from') ?? '', params.get('to') ?? '']
  const staffId = params.get('staff') ?? ''
  const status = LIST_STATUSES.includes(params.get('status')) ? params.get('status') : ''

  const rowOrHeading = (id) => document.getElementById(rowId(id)) ?? heading.current
  useEffect(() => {
    // After "Load more" the button may be gone: go on at the first new row.
    if (shown.current !== null && bookings.length > shown.current) {
      document.getElementById(rowId(bookings[shown.current].id))?.focus()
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
  const pickDate = (value) => set(dates === value ? { date: '', from: '', to: '' } : { date: value, from: value === 'custom' ? today : '', to: '' })
  const loadMore = () => { shown.current = bookings.length; more() }
  const clearAll = () => { clear(); searchField.current.focus() } // the button goes away

  const [h, m] = clock.split(':')
  const rows = !error && bookings.length > 0
  const nothing = !error && !loading && list?.total === 0
  const total = list && `${count(list.total)}${bookings.length < list.total ? ` · ${bookings.length} shown` : ''}`
  return (
    <main className={wide ? 'flex flex-col gap-6 p-8' : 'flex flex-col'}>
      <OwnerPageHeader title="Bookings" titleRef={heading} wide={wide}>
        <Button ref={newButton} variant="secondary" aria-label="New booking" onClick={() => { toast.close(); setAdding(true) }}>New</Button>
      </OwnerPageHeader>
      <div className={`flex flex-col gap-6 ${wide ? '' : 'p-4'}`}>
        <form role="search" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); set({}) }}>
          <Input ref={searchField} type="search" label="Search" placeholder="Name or phone" icon={Search} autoComplete="off" enterKeyHint="search" maxLength={60} value={text} onChange={(e) => search(e.target.value)} />
          <div role="group" aria-label="Date" className="flex flex-wrap gap-2">
            {DATES.map(([value, name]) => <FilterChip key={value} label={name} selected={dates === value} onToggle={() => pickDate(value)} />)}
          </div>
          {dates === 'custom' && (
            <div className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
              <Input type="date" label="From" value={from} onChange={(e) => set({ from: e.target.value })} />
              <Input type="date" label="To" min={from} value={to} error={from && to && to < from && 'Must not be before "From"'} onChange={(e) => set({ to: e.target.value })} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input as="select" label="Stylist" value={staffId} onChange={(e) => set({ staff: e.target.value })}>
              <option value="">All stylists</option>
              {people?.staff.map((s) => <option key={s.id} value={s.id}>{s.isActive ? s.name : `${s.name} (not working here)`}</option>)}
            </Input>
            <Input as="select" label="Status" value={status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">All status</option>
              {LIST_STATUSES.map((s) => <option key={s} value={s}>{statusWord(s)}</option>)}
            </Input>
          </div>
        </form>
        <p role="status" className="text-body-strong">{error ? '' : loading ? 'Loading…' : total}</p>
        {error && (
          <>
            <Banner variant="error" title="Could not load your bookings" message={error.message} />
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={reload}>Retry</Button>
              {filtered && <Button variant="ghost" onClick={clearAll}>Clear filters</Button>}
            </div>
          </>
        )}
        {!list && loading && <div aria-hidden="true" className="flex flex-col gap-3"><Bone className="h-16" /><Bone className="h-16" /><Bone className="h-16" /></div>}
        {rows && <div aria-busy={loading} className="flex flex-col gap-6">{desktop ? <Table bookings={bookings} today={today} onOpen={open} /> : <Days bookings={bookings} today={today} onOpen={open} />}</div>}
        {rows && !loading && bookings.length < list.total && (
          <div className="flex flex-col gap-3">
            {moreError && <Banner variant="error" title="Could not load more bookings" message={moreError.message} />}
            <Button variant="secondary" className="self-center" loading={busyMore} loadingLabel="Loading…" onClick={loadMore}>Load more</Button>
          </div>
        )}
        {nothing && (!list.hasAny ? (
          <Empty title="No bookings yet"><ButtonLink variant="ghost" to="/owner/share">Share your booking link</ButtonLink></Empty>
        ) : filtered ? (
          <Empty title="No bookings match"><Button variant="ghost" onClick={clearAll}>Clear filters</Button></Empty>
        ) : (
          <Empty title="No bookings from today on" text="Pick dates to see earlier ones."><ButtonLink variant="ghost" to="/owner/share">Share your booking link</ButtonLink></Empty>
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
