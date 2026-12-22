import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatPaise, speakPaise } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'

/**
 * Stands in for Razorpay's popup while the server runs with PAYMENT_PROVIDER=demo. Not in Figma yet.
 * A native <dialog>: the browser keeps the focus inside, closes on Esc and blocks the page behind.
 * @param {string} orderId  @param {number} amountPaise  to show; the server knows the real amount
 * @param {number} [seconds]  closes itself when the hold ends, like Razorpay's
 * @param {(outcome: 'paid'|'failed'|'cancelled') => void} onDone
 */
export function DemoCheckout({ orderId, amountPaise, salonName, seconds, onDone }) {
  const id = useId()
  const dialog = useRef(null)
  const sending = useRef(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { dialog.current.showModal() }, [])
  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => dialog.current.close(), seconds * 1000)
    return () => clearTimeout(timer)
  }, [seconds])

  const send = (outcome) => async () => {
    if (sending.current) return
    sending.current = true
    setBusy(outcome)
    setError(null)
    try {
      await api.post('/payments/demo/complete', { orderId, outcome })
      onDone(outcome === 'success' ? 'paid' : 'failed')
    } catch (err) {
      sending.current = false
      setBusy(null)
      setError(err.message)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => { if (sending.current) e.preventDefault() }} // Esc while an answer is on its way
      onClose={() => onDone('cancelled')}
      className="mx-auto mt-auto mb-0 w-full max-w-customer rounded-t-lg bg-bg-surface p-4 text-text-primary backdrop:bg-text-primary/50"
    >
      <div className="flex flex-col gap-4">
        <Banner title="Demo payment — no real money" message="Nothing is charged. Choose how the payment should end." />
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id={id} className="text-heading-h3">Demo checkout</h2>
            <p className="text-caption text-text-secondary">{salonName}</p>
          </div>
          <p className="text-price"><span aria-hidden="true">{formatPaise(amountPaise)}</span><span className="sr-only">{speakPaise(amountPaise)}</span></p>
        </div>
        {error && <Banner variant="error" title="That did not work" message={error} />}
        <div className="flex flex-col gap-2">
          <Button loading={busy === 'success'} loadingLabel="Paying…" onClick={send('success')}>{`Pay ${formatPaise(amountPaise)} (demo)`}</Button>
          <Button variant="secondary" loading={busy === 'failed'} loadingLabel="Sending…" onClick={send('failed')}>Simulate failure</Button>
          <Button variant="ghost" onClick={() => { if (!sending.current) dialog.current.close() }}>Close</Button>
        </div>
      </div>
    </dialog>
  )
}
