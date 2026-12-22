import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Input } from './Input.jsx'

const describedBy = (el) => el.getAttribute('aria-describedby')?.split(' ').map((id) => document.getElementById(id).textContent).join(' ')

describe('Input', () => {
  it('visible label and helper text belong to the field; other props reach it', () => {
    const onChange = vi.fn()
    render(<Input label="Phone number" helperText="We'll send booking updates here" type="tel" autoComplete="tel" onChange={onChange} />)
    const field = screen.getByLabelText('Phone number')
    expect(describedBy(field)).toBe("We'll send booking updates here")
    expect([field.type, field.autocomplete]).toEqual(['tel', 'tel'])
    expect(field.getAttribute('aria-invalid')).toBeNull()
    fireEvent.change(field, { target: { value: '98' } })
    expect(onChange).toHaveBeenCalled()
  })

  it('error: aria-invalid, and the message replaces the helper text', () => {
    render(<Input label="Phone number" helperText="Helper" error="Enter a valid 10-digit mobile number" />)
    const field = screen.getByLabelText('Phone number')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(describedBy(field)).toBe('Enter a valid 10-digit mobile number')
    expect(screen.queryByText('Helper')).toBeNull()
  })

  it('two fields on one page do not share ids', () => {
    render(<><Input label="Name" helperText="a" /><Input label="Email" helperText="b" /></>)
    expect(describedBy(screen.getByLabelText('Name'))).toBe('a')
    expect(describedBy(screen.getByLabelText('Email'))).toBe('b')
  })
})
