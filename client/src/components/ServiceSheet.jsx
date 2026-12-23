// O7 · Add or edit a service. Notes: docs/figma-notes-o7-o8.md.
import { useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { paiseToRupees, rupeesToPaise } from '../lib/format.js'
import { FormSheet } from './FormSheet.jsx'
import { Input } from './Input.jsx'
import { Select } from './Select.jsx'
import { Toggle } from './Toggle.jsx'

const DURATIONS = Array.from({ length: 32 }, (_, i) => (i + 1) * 15) // 15 min to 8 h
const NEW = '+' // the option "New category…"
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

const ERRORS = {
  name: 'Enter a name, e.g. Haircut',
  category: 'Enter a category, at most 40 letters',
  durationMin: 'Choose how long it takes',
  pricePaise: 'Enter a price in ₹, e.g. 500',
}

/**
 * @param {object} [service]  without: a new one
 * @param {string[]} categories  that the salon already has
 * @param {(service: object) => void} onSaved
 */
export function ServiceSheet({ service, categories, onSaved, onClose, onLoggedOut }) {
  const dialog = useRef(null)
  const fields = useRef({})
  const sending = useRef(false)
  const [first] = useState(() => ({
    name: service?.name ?? '', category: service?.category ?? '',
    durationMin: service ? String(service.durationMin) : '', price: service ? paiseToRupees(service.pricePaise) : '',
    isActive: service?.isActive ?? true,
  }))
  const [form, setForm] = useState(first)
  const [typing, setTyping] = useState(!categories.length) // a new category
  const [wrong, setWrong] = useState([])
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  const change = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setWrong((list) => list.filter((x) => x !== (key === 'price' ? 'pricePaise' : key)))
  }
  function mark(list) {
    setWrong(list)
    fields.current[Object.keys(ERRORS).find((key) => list.includes(key))]?.focus() // the first one from the top
  }
  const field = (key) => ({ ref: (el) => { fields.current[key] = el }, error: wrong.includes(key) && ERRORS[key] })

  async function save() {
    if (sending.current) return
    const pricePaise = rupeesToPaise(form.price)
    const category = form.category.trim()
    const body = {
      name: form.name.trim(),
      category: categories.find((c) => same(c, category)) ?? category, // "hair" goes to "Hair"
      durationMin: Number(form.durationMin),
      pricePaise,
      isActive: form.isActive,
    }
    setFailure(null)
    const missing = [!body.name && 'name', typing && categories.length > 0 && !category && 'category', !form.durationMin && 'durationMin', pricePaise === null && 'pricePaise'].filter(Boolean)
    if (missing.length) return mark(missing)
    sending.current = true
    setBusy(true)
    try {
      const r = service ? await api.patch(`/owner/services/${service.id}`, body) : await api.post('/owner/services', body)
      dialog.current?.close() // first: a toast under an open dialog is neither seen nor heard
      onSaved(r.service)
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') return onLoggedOut()
      sending.current = false
      setBusy(false)
      const list = (err.details?.fields ?? []).filter((x) => x in ERRORS)
      if (list.length) mark(list)
      else setFailure({ title: 'Could not save the service', message: err.message })
    }
  }

  const durations = [...new Set([...DURATIONS, ...(service ? [service.durationMin] : [])])].sort((a, b) => a - b)
  return (
    <FormSheet
      ref={dialog} title={service ? 'Edit service' : 'Add service'} dirty={JSON.stringify(form) !== JSON.stringify(first)}
      busy={busy} failure={failure} saveLabel="Save service" onSave={save} onClose={onClose}
    >
      <Input label="Service name" autoComplete="off" maxLength={80} value={form.name} onChange={(e) => change('name', e.target.value)} {...field('name')} />
      {categories.length > 0 && (
        <Select
          label="Category" value={typing ? NEW : form.category} {...(!typing && field('category'))}
          onChange={(e) => { setTyping(e.target.value === NEW); change('category', e.target.value === NEW ? '' : e.target.value) }}
        >
          <option value="">No category</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          <option value={NEW}>New category…</option>
        </Select>
      )}
      {typing && <Input label={categories.length ? 'New category' : 'Category'} autoFocus={categories.length > 0} helperText="E.g. Hair, Skin or Nails" autoComplete="off" maxLength={40} value={form.category} onChange={(e) => change('category', e.target.value)} {...field('category')} />}
      <Select label="Duration" helperText="15-minute steps; this blocks the stylist's time" value={form.durationMin} onChange={(e) => change('durationMin', e.target.value)} {...field('durationMin')}>
        <option value="" disabled>Choose</option>
        {durations.map((min) => <option key={min} value={min}>{`${min} min`}</option>)}
      </Select>
      <Input label="Price" prefix="₹" inputMode="decimal" autoComplete="off" value={form.price} onChange={(e) => change('price', e.target.value)} {...field('pricePaise')} />
      <Toggle label="Show online" description="Customers can book it from your link" checked={form.isActive} onToggle={() => change('isActive', !form.isActive)} />
    </FormSheet>
  )
}
