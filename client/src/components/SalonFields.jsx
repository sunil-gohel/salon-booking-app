import { useRef, useState } from 'react'
import { mobileDigits } from '../lib/customer.js'
import { formatPhone } from '../lib/format.js'
import { Input } from './Input.jsx'

/**
 * Name, phone and address of the salon: in the sheet of O9 and on the page of O2, step 1.
 * @returns {{ fields: React.ReactNode, dirty: boolean, valid: boolean, check: () => object|undefined }}
 *   check: what to send. Nothing if something is wrong: then the first wrong field has the focus.
 */
export function useSalonForm(salon) {
  const inputs = useRef({})
  const [first] = useState(() => ({
    name: salon.name, phone: formatPhone(salon.phone ?? ''),
    line: salon.address?.line ?? '', area: salon.address?.area ?? '', city: salon.address?.city ?? '',
  }))
  const [form, setForm] = useState(first)
  const [checked, setChecked] = useState(false)
  const wrong = { name: !form.name.trim() && 'Enter the name of your salon', phone: !mobileDigits(form.phone) && 'Enter a 10-digit phone number' }
  const bad = Object.keys(wrong).find((key) => wrong[key])
  const field = (key) => ({
    value: form[key], error: checked && wrong[key], ref: (el) => { inputs.current[key] = el },
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  })
  return {
    dirty: JSON.stringify(form) !== JSON.stringify(first),
    valid: !bad,
    check() {
      setChecked(true)
      if (bad) return void inputs.current[bad].focus()
      const { name, phone, line, area, city } = form
      return { name: name.trim(), phone: `+91${mobileDigits(phone)}`, address: { line: line.trim(), area: area.trim(), city: city.trim() } }
    },
    fields: (
      <>
        <Input label="Salon name" maxLength={80} autoComplete="organization" {...field('name')} />
        <Input label="Phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98250 12345" helperText="Customers call this number" {...field('phone')} />
        <Input label="Shop and street" maxLength={120} autoComplete="address-line1" {...field('line')} />
        <div className="grid grid-cols-2 items-start gap-2">
          <Input label="Area" maxLength={120} autoComplete="address-level3" placeholder="e.g. Satellite" {...field('area')} />
          <Input label="City" maxLength={120} autoComplete="address-level2" placeholder="e.g. Surat" {...field('city')} />
        </div>
      </>
    ),
  }
}
