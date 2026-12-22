// What all pages behind the booking link (C8–C10) share.
import { createContext, use, useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { ButtonLink } from '../components/Button.jsx'
import { SummaryCard } from '../components/SummaryCard.jsx'
import { placeOf } from '../lib/calendar.js'
import { formatDay, formatPaise, formatTime, formatTimeRange } from '../lib/format.js'
import { StepPage } from './StepPage.jsx'

/**
 * A ref: true until the first state of a page opened by its link is drawn. There the browser starts at the top.
 * Every later state moves the focus to the heading, so a screen reader says "You're booked!" when it comes.
 */
export const Quiet = createContext(null)

/** @param {object} [news]  the Banner on top: what has just happened. Read together with the heading. */
export function Frame({ salon, title, step, onBack, backLabel = 'Back to salon', news, children }) {
  const id = useId()
  const navigate = useNavigate()
  const quiet = use(Quiet)
  const [focusHeading] = useState(() => !quiet.current)
  useEffect(() => { quiet.current = false }, [quiet])
  return (
    <StepPage
      salon={salon}
      title={title}
      step={step}
      gap="gap-4"
      focusHeading={focusHeading}
      describedBy={news && id}
      backLabel={backLabel}
      onBack={onBack ?? (() => navigate(`/s/${salon.slug}`))}
    >
      {news && <Banner id={id} role="status" {...news} />}
      {children}
    </StepPage>
  )
}

/** Buttons in one column, 8 apart: the most important one first. */
export const Actions = ({ children }) => <div className="flex flex-col gap-2">{children}</div>

export function Visit({ data: { booking, salon }, split }) {
  return (
    <SummaryCard
      salonName={salon.name}
      when={`${formatDay(booking.start, salon.timezone)} · ${formatTimeRange(booking.start, booking.end, salon.timezone)}`}
      staffName={booking.staffName}
      items={booking.items}
      totalPaise={booking.totalPaise}
      split={split}
    />
  )
}

export const CallSalon = ({ salon, variant = 'secondary' }) => salon.phone && <ButtonLink variant={variant} href={`tel:${salon.phone}`}>Call salon</ButtonLink>

export const Directions = ({ salon }) => (
  <ButtonLink variant="secondary" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeOf(salon))}`} target="_blank" rel="noreferrer">
    <span>Get directions<span className="sr-only"> (opens in a new tab)</span></span>
  </ButtonLink>
)

export const bookAgain = ({ booking, salon }) => `/s/${salon.slug}/book?services=${booking.serviceIds.join(',')}`
export const shortVisit = ({ booking, salon }) => `${formatDay(booking.start, salon.timezone)} · ${formatTime(booking.start, salon.timezone)} with ${booking.staffName}`

/** @param {{ amountPaise: number, pending: boolean, delayed?: boolean }} refund */
export function refundWords({ amountPaise, pending, delayed }) {
  const amount = formatPaise(amountPaise)
  if (delayed) return `Your ${amount} refund is taking longer than usual. Please call the salon.`
  if (pending) return `Your ${amount} refund is on its way (5–7 working days).`
  return `Your ${amount} was refunded. Your bank may need a few days to show it.`
}
