import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Select } from './Select.jsx'

it('is a native select with a visible label, as high as an Input', () => {
  const onChange = vi.fn()
  render(<Select label="Stylist" helperText="Who does it" value="a" onChange={onChange}><option value="a">All stylists</option><option value="b">Ravi</option></Select>)
  const field = screen.getByLabelText('Stylist')
  expect(field.tagName).toBe('SELECT')
  expect(field.className).toContain('text-body-large') // 16: below that, Safari on an iPhone zooms in
  expect(field.parentElement.className).toContain('h-control') // 48
  expect(field.parentElement.querySelector('svg').getAttribute('class')).toContain('size-icon-md') // 20
  expect(document.getElementById(field.getAttribute('aria-describedby')).textContent).toBe('Who does it')
  fireEvent.change(field, { target: { value: 'b' } })
  expect(onChange).toHaveBeenCalledTimes(1)
})

it('an error is announced with it', () => {
  render(<Select label="Ends" error="Must be later than the start"><option>1</option></Select>)
  expect(screen.getByLabelText('Ends').getAttribute('aria-invalid')).toBe('true')
})
