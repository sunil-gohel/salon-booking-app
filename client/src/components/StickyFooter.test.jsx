import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StickyFooter } from './StickyFooter.jsx'

describe('StickyFooter', () => {
  it('shows the total, announces it in words, and continues', () => {
    const onAction = vi.fn()
    render(<StickyFooter summary="2 services · 1h 45m" total="₹2,000" spoken="2 services, 1 hour 45 minutes, rupees 2000" onAction={onAction} />)
    const live = screen.getByText('2 services, 1 hour 45 minutes, rupees 2000')
    expect(live.closest('[aria-live="polite"]')).toBeTruthy()
    expect(screen.getByText('₹2,000').closest('[aria-hidden="true"]')).toBeTruthy() // not read twice
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it('disabled: the button stays focusable, gives the reason and does nothing', () => {
    const onAction = vi.fn()
    render(<StickyFooter summary="Pick at least 1 service" total="₹0" spoken="Pick at least 1 service" disabled onAction={onAction} />)
    const b = screen.getByRole('button', { name: 'Continue' })
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(document.getElementById(b.getAttribute('aria-describedby')).textContent).toBe('Pick at least 1 service')
    fireEvent.click(b)
    expect(onAction).not.toHaveBeenCalled()
  })
})
