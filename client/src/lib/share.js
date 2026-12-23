// O10: the booking link as a QR code and as a WhatsApp message.

/** Drawn on this device, no other service sees the link. The package comes only when a QR code is shown. */
export async function qrOf(text) {
  const { encode } = await import('uqr')
  const { data, size } = encode(text, { ecc: 'M', border: 4 }) // M: still readable with a scratch; 4: the quiet zone scanners need
  return { size, path: data.flatMap((row, y) => row.map((dark, x) => dark && `M${x} ${y}h1v1h-1z`)).filter(Boolean).join('') }
}

/** On the screen and on the poster: without https://. What is copied and sent is the whole link. */
export const shortLink = (link) => link.replace(/^https?:\/\//, '')

/** Opens WhatsApp with the text; the owner picks who gets it. */
export const whatsappUrl = (salonName, link) => `https://wa.me/?text=${encodeURIComponent(`Book your visit at ${salonName}: ${link}`)}`
