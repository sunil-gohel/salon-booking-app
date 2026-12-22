import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { Button, ButtonLink } from './Button.jsx'

describe('Button', () => {
  it('is a native button that never submits a form by accident', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Book now</Button>)
    const b = screen.getByRole('button', { name: 'Book now' })
    expect(b.type).toBe('button')
    fireEvent.click(b)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('loading: only a spinner to see, the words for screen readers, and no second tap', () => {
    const onClick = vi.fn()
    render(<Button loading loadingLabel="Booking…" onClick={onClick}>Book now</Button>)
    const b = screen.getByRole('button', { name: 'Booking…' })
    expect(b.getAttribute('aria-busy')).toBe('true')
    // The label is still there, invisible: it holds the width. The spinner lies on top.
    const label = screen.getByText('Book now')
    expect([label.className.includes('invisible'), label.getAttribute('aria-hidden')]).toEqual([true, 'true'])
    expect(screen.getByText('Booking…').className).toBe('sr-only')
    expect(b.querySelectorAll('svg')).toHaveLength(1)
    fireEvent.click(b)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('disabled: can still be focused (so the reason is read), but does nothing, not even submit', () => {
    const onClick = vi.fn(), onSubmit = vi.fn((e) => e.preventDefault())
    render(<form onSubmit={onSubmit}><Button type="submit" disabled aria-describedby="why" onClick={onClick}>Pay</Button><p id="why">Select a time first</p></form>)
    const b = screen.getByRole('button')
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(b.getAttribute('aria-describedby')).toBe('why')
    b.focus()
    expect(document.activeElement).toBe(b)
    fireEvent.click(b)
    expect(onClick).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('ButtonLink', () => {
  it('looks like a Button but is a real link, inside the app and outside', () => {
    render(<MemoryRouter><ButtonLink to="/s/glow-studio/book">Book now</ButtonLink><ButtonLink href="tel:+91980" variant="secondary">Call</ButtonLink></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Book now' }).getAttribute('href')).toBe('/s/glow-studio/book')
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+91980')
  })
})
