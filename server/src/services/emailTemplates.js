// The emails as { subject, html, text }. Pure functions: data in, strings out.
// One list of lines feeds both versions, so HTML and plain text always say the same.
import { cancellationHoursOf } from '../lib/cancelRule.js'
import { toClock, utcToZoned } from '../lib/time.js'
import { serviceLabel } from './bookingViews.js'

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`

// "Mon 21 Dec, 3:00 pm" in the salon's timezone
export function when(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(date).map((x) => [x.type, x.value]))
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`
}

// "2026-12-21" → "Mon 21 Dec"
const dayName = (dateStr) => when(new Date(`${dateStr}T00:00:00Z`), 'UTC').split(',')[0]

// blocks: 'text' | { list: [...] } | { button, href }
function render(subject, blocks) {
  const html = blocks.map((b) => {
    if (typeof b === 'string') return `<p>${escape(b)}</p>`
    if (b.list) return `<ul>${b.list.map((x) => `<li>${escape(x)}</li>`).join('')}</ul>`
    return `<p><a href="${escape(b.href)}">${escape(b.button)}</a></p>`
  }).join('\n')
  const text = blocks.map((b) => {
    if (typeof b === 'string') return b
    if (b.list) return b.list.map((x) => `- ${x}`).join('\n')
    return `${b.button}: ${b.href}`
  }).join('\n\n')
  return {
    subject: subject.replace(/\s+/g, ' '), // a line break may never reach a header
    html: `<!doctype html><html><body style="font-family:sans-serif;font-size:16px;line-height:1.5;max-width:560px">\n${html}\n</body></html>`,
    text: `${text}\n`,
  }
}

const visit = ({ booking, salon, staffName }) => [
  `When: ${when(booking.start, salon.timezone)}`,
  `Services: ${booking.items.map((i) => i.name).join(', ')}`,
  ...(staffName ? [`Stylist: ${staffName}`] : []),
]
const place = (salon) => [
  [salon.name, salon.address?.line, salon.address?.area, salon.address?.city].filter(Boolean).join(', '),
  ...(salon.phone ? [`Phone: ${salon.phone}`] : []),
]
const money = ({ totalPaise, payment }) => [
  `Total: ${rupees(totalPaise)}`,
  ...(payment.paidPaise > 0 ? [`Paid: ${rupees(payment.paidPaise)}`] : []),
  ...(payment.dueAtSalonPaise > 0 ? [`To pay at the salon: ${rupees(payment.dueAtSalonPaise)}`] : []),
]
const cancelRule = ({ booking, salon }) => {
  const h = cancellationHoursOf(booking, salon)
  return h > 0 ? `You can cancel free of charge until ${h} ${h === 1 ? 'hour' : 'hours'} before your visit.` : 'You can cancel free of charge until your visit starts.'
}

export const confirmed = (d) => render(`Booked: ${d.salon.name}, ${when(d.booking.start, d.salon.timezone)}`, [
  `Hi ${d.booking.customer.name}, your visit is booked.`,
  { list: [...visit(d), ...money(d.booking)] },
  { list: place(d.salon) },
  cancelRule(d),
  { button: 'Manage your booking', href: d.manageLink },
])

export const reminder = (d) => render(`Reminder: ${d.salon.name}, ${when(d.booking.start, d.salon.timezone)}`, [
  `Hi ${d.booking.customer.name}, see you soon at ${d.salon.name}.`,
  { list: [...visit(d), ...money(d.booking)] },
  { list: place(d.salon) },
  cancelRule(d),
  { button: 'Confirm or cancel your visit', href: d.manageLink },
])

// The salon moved the visit. `oldStaffName` only if the stylist is another one now.
export const moved = (d) => {
  const time = when(d.booking.start, d.salon.timezone)
  const sameTime = d.oldStart.getTime() === d.booking.start.getTime()
  const [, services, ...stylist] = visit(d)
  return render(`Your booking moved to ${time.replace(', ', ' · ')}`, [
    `Hi ${d.booking.customer.name}, ${d.salon.name} moved your visit.`,
    { list: [
      ...(sameTime ? [`Time: ${time} (not changed)`] : [`New time: ${time}`, `Old time: ${when(d.oldStart, d.salon.timezone)}`]),
      services,
      ...stylist.map((line) => (d.oldStaffName ? `${line} (before: ${d.oldStaffName})` : line)),
      ...money(d.booking),
    ] },
    `Does this not suit you? Call the salon, or cancel with the link below. ${cancelRule(d)}`,
    { list: place(d.salon) },
    { button: 'Manage your booking', href: d.manageLink },
  ])
}

export const cancelled = (d) => render(`Cancelled: ${d.salon.name}, ${when(d.booking.start, d.salon.timezone)}`, [
  d.booking.cancelledBy === 'salon'
    ? `Hi ${d.booking.customer.name}, we are sorry: ${d.salon.name} had to cancel your visit.`
    : `Hi ${d.booking.customer.name}, your visit is cancelled. You cancelled it yourself, nothing more to do.`,
  // The owner's cancel sheet says that the customer reads this.
  ...(d.booking.cancelledBy === 'salon' && d.booking.cancelReason ? [`Reason: ${d.booking.cancelReason}`] : []),
  { list: visit(d) },
  ...(d.refund ? [`Your refund of ${rupees(d.refund.amountPaise)} is on its way to the account you paid from. Banks usually need 5 to 7 working days.`] : []),
  { button: 'Book another time', href: d.bookLink },
])

// The money came after the 10-minute hold: the customer picks a new time or gets it back.
export const latePayment = (d) => {
  const passed = d.booking.start <= d.now // the visit time is over: nobody "took" the slot
  return render(passed ? 'Payment received, but too late for your visit' : 'Payment received, but your slot was taken', [
    `Hi ${d.booking.customer.name}, we received your payment of ${rupees(d.payment.amountPaise)} for ${d.salon.name}, but only after your 10-minute hold had ended.`,
    passed ? 'The time of your visit had already passed, so nothing is booked right now.' : 'Someone else had booked that time by then, so nothing is booked right now.',
    { list: visit(d) },
    'Your money is safe. You can pick a new time with the same payment, or get a full refund.',
    { button: 'Pick a new time or get a refund', href: d.manageLink },
  ])
}

// The look of Figma "Email · New password". Mail programs know no CSS variables, so these are the values of the tokens.
const COLOR = { 'text/primary': '#1A1716', 'text/secondary': '#5C5551', 'text/on-brand': '#FFFFFF', 'brand/primary': '#6E3466', 'bg/surface': '#FFFFFF' }
const TYPE = {
  'heading/h1': 'font-size:24px;line-height:32px;font-weight:700', 'heading/h3': 'font-size:18px;line-height:26px;font-weight:600',
  'body/default': 'font-size:14px;line-height:20px', 'label/button': 'font-size:15px;line-height:20px;font-weight:600', caption: 'font-size:12px;line-height:16px;font-weight:500',
}
const look = (type, color) => `margin:0 0 16px;${TYPE[type]};color:${COLOR[color]}`

// For the owner, "Forgot password".
export function passwordReset({ email, link, minutes }) {
  const title = 'Choose a new SalonBook password'
  const who = `Someone asked for a new password for ${email}.`
  const button = 'Choose a new password'
  const rule = `The link works once and for ${minutes} minutes.`
  const notYou = 'Was it not you? Then do nothing. Your password stays the same.'
  // A table: Outlook does not know padding on other boxes. A PNG: Gmail shows no SVG.
  const html = `<!doctype html><html lang="en"><body style="margin:0;font-family:'Plus Jakarta Sans',system-ui,sans-serif">
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:${COLOR['bg/surface']}"><tr><td style="padding:32px">
<p style="${look('heading/h3', 'text/primary')}"><img src="${escape(new URL('/icons/icon-192.png', link))}" alt="" width="32" height="32" style="vertical-align:middle;margin-right:8px">SalonBook</p>
<h1 style="${look('heading/h1', 'text/primary')}">${title}</h1>
<p style="${look('body/default', 'text/primary')}">${escape(who)}</p>
<p style="margin:0 0 16px"><a href="${escape(link)}" style="display:inline-block;padding:14px 24px;border-radius:10px;background:${COLOR['brand/primary']};color:${COLOR['text/on-brand']};${TYPE['label/button']};text-decoration:none">${button}</a></p>
<p style="${look('body/default', 'text/secondary')}">${rule}</p>
<p style="${look('caption', 'text/secondary')};margin:0">${notYou}</p>
</td></tr></table>
</body></html>`
  return { subject: title, html, text: `${[who, `${button}: ${link}`, rule, notYou].join('\n\n')}\n` }
}

// For the owner, 8 am: today's visits in order.
export const dailySummary = ({ salon, owner, bookings, staffNames, today, todayLink }) => {
  const line = (b) => [
    `${toClock(utcToZoned(b.start, salon.timezone).minutes)} ${b.customer.name}`,
    `${serviceLabel(b.items)} with ${staffNames.get(String(b.staffId)) ?? 'a stylist'}`,
    b.payment.dueAtSalonPaise > 0 ? `to pay ${rupees(b.payment.dueAtSalonPaise)}` : 'paid',
  ].join(', ')
  return render(`${salon.name}: ${bookings.length} ${bookings.length === 1 ? 'visit' : 'visits'} on ${dayName(today)}`, [
    `Good morning ${owner.name}, this is your day at ${salon.name}.`,
    ...(bookings.length ? [{ list: bookings.map(line) }] : ['No visits booked yet.']),
    { button: 'Open Today', href: todayLink },
    'You can switch this email off in Settings.',
  ])
}
