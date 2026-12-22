import { formatPhone } from '../lib/format.js'

/**
 * O4: who tells the customer about it. We do, by email; without an address only the owner can, so here is the number.
 * @param {string} email  "We email Priya …"  @param {string} call  "Call Priya …": the number follows
 */
export function TellCustomer({ customer, email, call }) {
  if (customer.email) return <p className="text-caption text-text-secondary">{email}</p>
  if (!customer.phone) return null // a walk-in without a number
  return (
    <p className="text-caption text-text-secondary">
      {`No email on file. ${call}: `}
      <a href={`tel:${customer.phone}`} className="rounded-sm whitespace-nowrap text-text-brand underline outline-border-focus focused:outline-width-strong focused:outline-offset-2">{formatPhone(customer.phone)}</a>
    </p>
  )
}
