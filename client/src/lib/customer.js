// What this device remembers about its customer. No account, nothing leaves the phone.
const KEY = 'salon-booking:customer'

/** Name and mobile number of the last booking. Storage can be blocked (private mode): then just empty. */
export function rememberedCustomer() {
  try {
    const { name, phone } = JSON.parse(localStorage.getItem(KEY)) ?? {}
    return { name: typeof name === 'string' ? name : '', phone: typeof phone === 'string' ? phone : '' }
  } catch {
    return { name: '', phone: '' }
  }
}

export function rememberCustomer({ name, phone }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ name, phone }))
  } catch { /* booking works without it */ }
}

/** "+91 98250-12345", "098250 12345" or "9825012345" → "9825012345"; anything else → null */
export function mobileDigits(text) {
  const digits = text.replace(/[\s()-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '')
  return /^\d{10}$/.test(digits) ? digits : null
}

// Times booked (or held) by this customer: going back to C5 must not say that somebody else "just booked" them.
const own = new Set()
export const rememberOwnTime = (slug, date, time) => own.add(`${slug} ${date} ${time}`)
export const isOwnTime = (slug, date, time) => own.has(`${slug} ${date} ${time}`)
