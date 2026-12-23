// O10, and the last step of O2: the link, the QR code, WhatsApp and the poster. Notes: docs/figma-notes-o2-o9-o10.md.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { qrOf, shortLink, whatsappUrl } from '../lib/share.js'
import { Banner } from './Banner.jsx'
import { Button, ButtonLink } from './Button.jsx'
import { useToast } from './Toast.jsx'

const Qr = ({ qr, label, className }) => (
  <svg role="img" aria-label={label} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" className={className}>
    <path d={qr.path} fill="currentColor" />
  </svg>
)

/** Only on paper: an A4 page. Next to the app, so the rest of the page can be left out as a whole. */
const Poster = ({ salonName, link, qr }) => createPortal(
  <div className="hidden print:block">
    <style>{'@media print { @page { size: A4; margin: 2cm } #root { display: none } body { background: none } }'}</style>
    <div className="flex h-[25cm] flex-col items-center justify-center gap-8 text-center">
      <p className="max-w-full text-[2.75rem] leading-tight [font-weight:700] break-words">{salonName}</p>
      <p className="text-[2rem] leading-tight [font-weight:700]">Scan to book your visit</p>
      <Qr qr={qr} label={`QR code for ${link}`} className="size-[12cm] shrink-0" />
      <p className="max-w-full text-[1.625rem] leading-tight [font-weight:600] break-all">{shortLink(link)}</p>
      <p className="text-[1.125rem] leading-normal">Pick a service, a stylist and a time. No app needed.</p>
    </div>
  </div>,
  document.body,
)

/** @param {boolean} [tip]  what to do with the poster and the link (O10) */
export function ShareLink({ salonName, link, tip = false }) {
  const toast = useToast()
  const [qr, setQr] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    qrOf(link).then((made) => { if (current) setQr(made) }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [link])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast.show({ atEnd: true, variant: 'success', message: 'Link copied' })
    } catch { // no clipboard: an old browser, or not allowed
      toast.show({ atEnd: true, variant: 'error', message: 'Could not copy. Select the link and copy it yourself.' })
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 rounded-md border border-border-strong bg-bg-surface px-4 py-3">
        <p className="min-w-0 flex-1 text-body-strong break-words select-all">{shortLink(link)}</p>
        <Button variant="ghost" className="-mr-4" aria-label="Copy link" onClick={copy}>Copy</Button>
      </div>
      <ButtonLink href={whatsappUrl(salonName, link)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</ButtonLink>
      {failed
        ? <Banner variant="warning" title="Could not draw the QR code" message="Check your internet and open this page again. The link works without it." />
        : (
          <div className="flex flex-col items-center gap-2 rounded-md border border-border-strong bg-bg-surface p-4 text-center">
            {qr ? <Qr qr={qr} label={`QR code for ${link}`} className="size-[13rem]" /> : <div aria-hidden="true" className="size-[13rem]" />}
            <p className="text-caption break-words text-text-secondary">{`Scan to book · ${salonName}`}</p>
          </div>
        )}
      {qr && <Button variant="secondary" onClick={() => window.print()}>Print QR poster</Button>}
      {tip && <p className="text-caption text-text-secondary">{failed ? 'Tip: put the link in your Instagram bio.' : 'Put the poster at your reception and add the link to your Instagram bio.'}</p>}
      {qr && <Poster salonName={salonName} link={link} qr={qr} />}
    </div>
  )
}
