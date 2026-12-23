// O8 and O9: a change that leaves booked visits outside. The list, the way back to it, and what happened to each.
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { movedToast } from '../lib/today.js'
import { Banner } from './Banner.jsx'
import { BookingDrawer } from './BookingDrawer.jsx'
import { BookingsToCheck } from './BookingsToCheck.jsx'
import { Button, ButtonLink } from './Button.jsx'

const DOUBLE_TAP_MS = 500

// Why visits do not fit any more, by the `reason` of the API: [one booking, more of them]. Else it is about the hours.
const WHY = {
  left: (name) => [`is still with ${name}`, `are still with ${name}`],
  skill: (name) => [`needs a service ${name} no longer does`, `need a service ${name} no longer does`],
  hours: () => ['falls outside the new hours', 'fall outside the new hours'],
  closed: () => ['is on a day you will be closed', 'are on days you will be closed'],
  mixed: (name) => ['', name ? `do not fit ${name} any more` : 'do not fit your opening hours any more'],
}
const KIND = { left: 'left', skill: 'skill', salon_day: 'closed', closed_date: 'closed' }

/** After "Back to editing": what is still to do, and the way back to the list. */
function StillToCheck({ bookings, name, titleRef, onOpen }) {
  const one = bookings.length === 1
  const kinds = [...new Set(bookings.map((b) => KIND[b.reason] ?? 'hours'))]
  const why = WHY[kinds.length > 1 ? 'mixed' : kinds[0]](name)
  return (
    // The title gets the focus: scroll so far that the button below it can be seen too.
    <div className="flex flex-col gap-3 [&_p]:[scroll-margin-bottom:8rem]">
      <Banner
        variant="warning" titleRef={titleRef}
        title={one ? `1 booking ${why[0]}` : `${bookings.length} bookings ${why[1]}`}
        message={one ? 'It stays booked. Open it to move or cancel before saving.' : 'They stay booked. Open them to move or cancel before saving.'}
      />
      <Button variant="secondary" onClick={onOpen}>{one ? 'Open 1 booking' : `Open ${bookings.length} bookings`}</Button>
    </div>
  )
}

/**
 * For a sheet with a form. Its save(): `if (check.tooSoon()) return` first, `if (check.asked(err)) return` on an error,
 * and acceptBookings: check.ids for "Save anyway". Show `inForm` at the end of the form and `onTop` next to it.
 * @param {string} [name]  the stylist; without: it is about the salon
 * @param {(booking: object, row: object) => boolean} still  does it still not fit, after a change in the drawer?
 */
export function useBookingsToCheck({ name, today, busy, still, onSaveAnyway, onLoggedOut }) {
  const list = useRef(null)
  const listTitle = useRef(null)
  const needTitle = useRef(null)
  const noteTitle = useRef(null)
  const drawerOpener = useRef(null)
  const drawerChanged = useRef(false)
  const changedAt = useRef(0) // the last time a sheet came or went under the finger
  const [need, setNeed] = useState(null)
  const [listed, setListed] = useState(false) // "Bookings to check" is open
  const [note, setNote] = useState(null) // what happened to one of them
  const [openId, setOpenId] = useState(null)

  // The new list, or what is left of it. All of these exist only after the next render.
  useEffect(() => { if (need) (listTitle.current ?? needTitle.current ?? noteTitle.current)?.focus() }, [need])

  const touched = () => { changedAt.current = Date.now() }
  const openList = () => { touched(); setNote(null); setListed(true) }
  function closeList() {
    touched()
    setListed(false)
    setTimeout(() => needTitle.current?.focus())
  }
  const openBooking = (bookingId, button) => { drawerOpener.current = button; drawerChanged.current = false; setNote(null); setOpenId(bookingId) }
  async function closeDrawer() {
    const bookingId = openId
    setOpenId(null)
    setTimeout(() => (drawerOpener.current?.isConnected ? drawerOpener.current : listTitle.current ?? noteTitle.current)?.focus())
    if (!drawerChanged.current) return
    try {
      const { booking: b } = await api.get(`/owner/bookings/${bookingId}`)
      const stays = (x) => ['booked', 'waiting'].includes(b.status) && still(b, x)
      const rest = need.filter((x) => x.id !== bookingId || stays(x)).map((x) => (x.id === bookingId ? { ...x, date: b.date, time: b.time, end: b.end, status: b.status } : x))
      setNeed(rest)
      if (rest.length) return
      changedAt.current = Date.now()
      setListed(false)
      setNote((n) => n ?? { message: 'No booking needs your attention now' })
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') onLoggedOut() // else it stays on the list; Save looks again anyway
    }
  }

  const whatHappened = note && (
    <div className="flex flex-col gap-1">
      <Banner variant="success" title={note.message} titleRef={noteTitle} />
      {note.actionHref && <ButtonLink variant="ghost" href={note.actionHref} className="self-start">{note.actionLabel}</ButtonLink>}
    </div>
  )
  return {
    ids: need?.map((b) => b.id) ?? [],
    touched,
    // "Done" and "Cancel" of the sheets lie where Save is, "Save anyway" comes where it was: a double tap is no answer.
    tooSoon: () => Date.now() - changedAt.current < DOUBLE_TAP_MS,
    /** Another change of the form gives another list: the next save looks again. */
    clear() { setNeed(null); setNote(null) },
    clearNote: () => setNote(null),
    close: () => list.current?.close(),
    /** @returns {boolean} true: the server wants an answer first, and the list is open */
    asked(err) {
      const yes = err.code === 'BOOKINGS_NEED_ATTENTION'
      if (yes) { touched(); setNeed(err.details.bookings) }
      setListed(yes)
      return yes
    },
    inForm: (
      <>
        {!listed && whatHappened}
        {need?.length > 0 && <StillToCheck bookings={need} name={name} titleRef={needTitle} onOpen={openList} />}
      </>
    ),
    onTop: (
      <>
        {listed && (
          <BookingsToCheck
            ref={list} titleRef={listTitle} bookings={need} name={name} note={whatHappened} busy={busy}
            onOpen={openBooking} onSaveAnyway={onSaveAnyway} onClose={closeList}
          />
        )}
        {openId && (
          <BookingDrawer
            id={openId} today={today} onLoggedOut={onLoggedOut} onClose={closeDrawer}
            onChanged={() => { drawerChanged.current = true }}
            onMoved={(b) => { drawerChanged.current = true; setNote(movedToast(b, today)) }}
          />
        )}
      </>
    ),
  }
}

/** For the toast after "Save anyway". */
export const stillToDo = (n) => (n ? ` · ${n === 1 ? '1 booking is' : `${n} bookings are`} still to move or cancel` : '')
