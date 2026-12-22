// O4 · "Move to…": stylist, then day, then a free time. On top of the drawer. Notes: docs/figma-notes-o4.md
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatClock, formatDate, formatDuration, joinWords } from '../lib/format.js'
import { dayAndClock } from '../lib/today.js'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'
import { OptionCard } from './OptionCard.jsx'
import { RadioGroup } from './RadioGroup.jsx'
import { Sheet } from './Sheet.jsx'
import { TellCustomer } from './TellCustomer.jsx'
import { DateStrip, TimeGroups } from './TimePicker.jsx'

/** The stylists, days and times this booking can move to. `data` can still be the answer to the last question. */
function useMoveOptions(bookingId, asked, onError) {
  const [state, setState] = useState({})
  const [round, setRound] = useState(0)
  const query = new URLSearchParams(Object.entries(asked).filter(([, value]) => value)).toString()
  const failed = useRef(null)
  useEffect(() => { failed.current = onError })
  useEffect(() => {
    const stop = new AbortController()
    api.get(`/owner/bookings/${bookingId}/move-options${query && `?${query}`}`, { signal: stop.signal }).then(
      (data) => { if (!stop.signal.aborted) setState({ query, data }) },
      (error) => {
        if (stop.signal.aborted || failed.current(error)) return
        setState((old) => ({ query, data: old.data, error }))
      },
    )
    return () => stop.abort()
  }, [bookingId, query, round])
  const current = state.query === query
  return {
    data: state.data,
    error: current ? state.error : undefined,
    isCurrent: current && !state.error,
    reload: () => setRound((n) => n + 1),
  }
}

/**
 * @param {object} booking  from GET /owner/bookings/:id
 * @param {string} today  the salon's date
 * @param {(booking: object) => void} onMoved  after this sheet has closed
 * @param {(error: Error) => void} onRefused  it cannot be moved any more; after this sheet has closed
 * @param {() => void} onFailed  no clear answer: it may have been moved
 */
export function MoveSheet({ booking, today, onMoved, onRefused, onFailed, onClose, onLoggedOut }) {
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const problemTitle = useRef(null)
  const sending = useRef(false)
  const [asked, setAsked] = useState({}) // { staffId, date }: what the owner has tapped
  const [start, setStart] = useState(null) // a moment, so 11:00 on Monday is never 11:00 on Wednesday
  const [problem, setProblem] = useState(null)
  const [busy, setBusy] = useState(false)

  /** What this sheet cannot solve. → true: done with it */
  function leave(error) {
    if (error.code === 'UNAUTHENTICATED') onLoggedOut()
    else if (error.code === 'INVALID_STATUS' || !dialog.current) {
      dialog.current?.close()
      onRefused(error)
    } else return false
    return true
  }
  const { data, error, isCurrent, reload } = useMoveOptions(booking.id, asked, leave)
  useEffect(() => { heading.current.focus() }, [])
  useEffect(() => { if (problem) problemTitle.current?.focus() }, [problem])

  const staffId = isCurrent ? data.staffId : asked.staffId ?? data?.staffId
  const person = data?.staff.find((s) => s.staffId === staffId)
  const days = data && data.staffId === staffId ? data.days : null // the strip stays while another day loads
  const date = isCurrent ? data.date : asked.date ?? data?.date
  const slot = isCurrent ? data.slots.find((s) => s.start === start) : undefined
  const ask = (next) => { setProblem(null); setAsked({ ...asked, ...next }) }

  async function move() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setProblem(null)
    try {
      const { booking: moved } = await api.post(`/owner/bookings/${booking.id}/move`, { staffId, start: slot.start })
      dialog.current?.close()
      onMoved(moved)
    } catch (err) {
      sending.current = false
      setBusy(false)
      if (leave(err)) return
      if (err.code === 'SLOT_TAKEN') {
        setStart(null) // the owner decides what comes instead
        setProblem({ variant: 'warning', title: `${formatClock(slot.time)} was just booked`, message: 'Pick another time or stylist.' })
      } else setProblem({ variant: 'error', title: 'Could not move the booking', message: err.message })
      reload()
      onFailed()
    }
  }

  const { name } = booking.customer
  const [firstName] = name.split(' ')
  const now = `Now: ${formatDate(booking.date)}, ${formatClock(booking.time)}${booking.staffName ? ` with ${booking.staffName}` : ''}.`
  return (
    // Not closed while it is being saved, or nobody would see how it went.
    <Sheet ref={dialog} labelledBy={`${id}-title`} onClose={onClose} onCancel={(e) => { if (sending.current) e.preventDefault() }}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="text-heading-h2 outline-none">Move booking</h2>
          <p className="text-caption break-words text-text-secondary">{`${[name, booking.items.map((i) => i.name).join(' + '), data && formatDuration(data.totalMin)].filter(Boolean).join(' · ')}. ${now}`}</p>
        </div>
        {problem && <Banner variant={problem.variant} title={problem.title} message={problem.message} titleRef={problemTitle} />}

        {data?.staff.length > 0 && (
          <section className="flex flex-col gap-3">
            <h3 className="text-body-strong">Stylist</h3>
            <RadioGroup label="Stylist">
              {data.staff.map((s) => (
                <OptionCard
                  key={s.staffId} name={`${id}-staff`} title={s.name} description={s.cannotDo ? `Doesn't do ${joinWords(s.cannotDo, 'and')}` : s.staffId === booking.staffId ? 'Current stylist' : undefined}
                  selected={s === person} disabled={Boolean(s.cannotDo)} onSelect={() => ask({ staffId: s.staffId })}
                />
              ))}
            </RadioGroup>
          </section>
        )}
        {error ? (
          <>
            <Banner variant="error" title="Could not load the free times" message={error.message} />
            <Button variant="secondary" className="self-start" onClick={reload}>Retry</Button>
          </>
        ) : (
          <>
            {isCurrent && !person && <p role="status" className="text-text-secondary">No stylist can do all of this any more.</p>}
            {days?.length > 0 && <div className="flex flex-col gap-3"><DateStrip title="Day" days={days} selected={date} onSelect={(d) => ask({ date: d })} /></div>}
            {isCurrent && person && !date && <p role="status" className="text-text-secondary">{`${person.name} has no free time in the next ${days.length} days. Try another stylist.`}</p>}
            {isCurrent && data.slots.length > 0 && <h3 className="text-body-strong">Time</h3>}
            {isCurrent && <TimeGroups slots={data.slots} selected={slot} onSelect={(s) => { setProblem(null); setStart(s.start) }} />}
            {!isCurrent && (
              <>
                <div aria-hidden="true" data-skeleton className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6].map((n) => <div key={n} className="h-[3.25rem] w-[6rem] rounded-md bg-border-default" />)}</div>
                <p role="status" className="text-caption text-text-secondary">Looking for free times…</p>
              </>
            )}
          </>
        )}

        <div className="sticky bottom-0 -mx-4 flex flex-col border-t border-border-default bg-bg-surface p-4">
          <Button disabled={!slot} loading={busy} loadingLabel="Moving…" onClick={move}>{slot ? `Move to ${dayAndClock(date, slot.time, today)}` : 'Pick a time'}</Button>
        </div>
        <Button variant="ghost" disabled={busy} onClick={() => dialog.current.close()}>Keep current time</Button>
        {person && <TellCustomer customer={booking.customer} email={`We email ${firstName} the new time.`} call={`Call ${firstName} after the move`} />}
      </div>
    </Sheet>
  )
}
