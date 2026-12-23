// O10, and the last step of O2: the link, the QR code, WhatsApp and the poster. Notes: docs/figma-notes-o2-o9-o10.md.
import { Printer, Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { qrOf, whatsappUrl } from '../lib/share.js'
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
      <p className="max-w-full text-[2.75rem] leading-tight [font-weight:600] break-words">{salonName}</p>
      <Qr qr={qr} label={`QR code for ${link}`} className="size-[11cm] shrink-0" />
      <p className="text-[2rem] leading-tight [font-weight:600]">Scan to book</p>
      <p className="max-w-full text-[1.25rem] leading-normal break-all">{link}</p>
    </div>
  </div>,
  document.body,
)

export function ShareLink({ salonName, link }) {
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
      <div className="flex items-center gap-2 rounded-md border border-border-strong bg-bg-surface py-1 pr-1 pl-4">
        <p className="min-w-0 flex-1 break-all select-all">{link}</p>
        <Button variant="ghost" aria-label="Copy link" onClick={copy}>Copy</Button>
      </div>
      {failed
        ? <Banner variant="warning" title="Could not draw the QR code" message="Check your internet and open this page again. The link works without it." />
        : (
          <div className="flex flex-col items-center gap-2 rounded-md border border-border-default bg-bg-surface p-4 text-center">
            {qr ? <Qr qr={qr} label={`QR code for ${link}`} className="size-[12rem]" /> : <div aria-hidden="true" className="size-[12rem]" />}
            <p className="text-caption break-words text-text-secondary">{`Scan to book · ${salonName}`}</p>
          </div>
        )}
      <ButtonLink icon={Share2} href={whatsappUrl(salonName, link)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</ButtonLink>
      {qr && <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print QR poster</Button>}
      <p className="text-caption text-text-secondary">Tip: put the poster at your reception and the link in your Instagram bio. To keep the poster as a file, choose “Save as PDF” when printing.</p>
      {qr && <Poster salonName={salonName} link={link} qr={qr} />}
    </div>
  )
}
