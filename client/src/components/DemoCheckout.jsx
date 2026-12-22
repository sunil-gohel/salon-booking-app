import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatPaise, speakPaise } from '../lib/format.js'
import { Banner } from './Banner.jsx'
import { Button } from './Button.jsx'
import { Sheet } from './Sheet.jsx'

/**
 * Stands in for Razorpay's popup while the server runs with PAYMENT_PROVIDER=demo. Figma: 05 UI, Overlays.
 * @param {string} orderId  @param {number} amountPaise  to show; the server knows the real amount
 * @param {'advance'|'full'} mode  what is paid now
 * @param {number} [seconds]  closes itself when the hold ends, like Razorpay's
 * @param {(outcome: 'paid'|'failed'|'cancelled') => void} onDone
 */
export function DemoCheckout({ orderId, amountPaise, salonName, mode, seconds, onDone }) {
  const id = useId()
  const dialog = useRef(null)
  const sending = useRef(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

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
    <Sheet
      ref={dialog}
      labelledBy={id}
      onCancel={(e) => { if (sending.current) e.preventDefault() }} // Esc while an answer is on its way
      onClose={() => onDone('cancelled')}
    >
      <div className="flex flex-col gap-4">
        <div className="min-w-0">
          <h2 id={id} className="text-heading-h2">Demo checkout</h2>
          <p className="text-caption text-text-secondary">{`${salonName} · ${mode === 'full' ? 'Full payment' : 'Advance'}`}</p>
        </div>
        <Banner title="Demo payment — no real money" message="This portfolio app uses a test checkout. Nothing is charged." />
        <div className="flex items-center justify-between gap-3">
          <p className="text-text-secondary">Pay now</p>
          <p className="text-price"><span aria-hidden="true">{formatPaise(amountPaise)}</span><span className="sr-only">{speakPaise(amountPaise)}</span></p>
        </div>
        {error && <Banner variant="error" title="That did not work" message={error} />}
        <div className="flex flex-col gap-3">
          <Button loading={busy === 'success'} loadingLabel="Paying…" onClick={send('success')}>{`Pay ${formatPaise(amountPaise)} (demo)`}</Button>
          <Button variant="secondary" loading={busy === 'failed'} loadingLabel="Sending…" onClick={send('failed')}>Simulate failure</Button>
          <Button variant="ghost" onClick={() => { if (!sending.current) dialog.current.close() }}>Close</Button>
        </div>
      </div>
    </Sheet>
  )
}
