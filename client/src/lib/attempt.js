// One booking attempt = one Idempotency-Key. If the answer gets lost, the next tap sends the same key,
// and the server returns the booking it already made instead of "just booked" (docs/08 §3.4).
// In sessionStorage: it survives a reload, and it is gone with the tab.
const KEY = 'salon-booking:attempt'
let memory = null // when storage is blocked (private mode)

// crypto.randomUUID is missing in older browsers and on http pages other than localhost.
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

/** The attempt for this visit that has no answer yet, or null. @param {string} visit  salon, services, stylist, time */
export function openAttempt(visit) {
  let saved = memory
  try { saved = JSON.parse(sessionStorage.getItem(KEY)) ?? memory } catch { /* blocked or broken */ }
  return saved?.visit === visit && saved.key && saved.slot ? saved : null
}

/** @param {object} slot  kept too: after a reload the time is no longer free — perhaps because of this very attempt */
export function startAttempt(visit, slot) {
  const attempt = openAttempt(visit) ?? { visit, key: uuid(), slot }
  memory = attempt
  try { sessionStorage.setItem(KEY, JSON.stringify(attempt)) } catch { /* memory is enough until a reload */ }
  return attempt
}

/** The server has said what became of it. */
export function endAttempt() {
  memory = null
  try { sessionStorage.removeItem(KEY) } catch { /* nothing was stored */ }
}
