import { useState } from 'react'
import { openCheckout } from '../lib/checkout.js'
import { DemoCheckout } from './DemoCheckout.jsx'

/**
 * One way to pay for C7 and C8: Razorpay's popup, or our demo sheet if the order says so.
 * @returns {[(order: object) => Promise<'paid'|'failed'|'cancelled'>, React.ReactNode]}
 *   open(...) as openCheckout, and the sheet to render somewhere on the page (null when closed)
 */
export function useCheckout() {
  const [demo, setDemo] = useState(null)
  const open = (order) => {
    if (!order.razorpay.demo) return openCheckout(order)
    return new Promise((resolve) => setDemo({ order, resolve }))
  }
  const sheet = demo && (
    <DemoCheckout
      orderId={demo.order.razorpay.orderId}
      amountPaise={demo.order.razorpay.amountPaise}
      salonName={demo.order.salonName}
      mode={demo.order.mode}
      seconds={demo.order.seconds}
      onDone={(outcome) => { setDemo(null); demo.resolve(outcome) }}
    />
  )
  return [open, sheet]
}
