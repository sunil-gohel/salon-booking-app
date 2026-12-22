// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Toggle } from './Toggle.jsx'

describe('Toggle', () => {
  it('a switch with its label and state', () => {
    const onToggle = vi.fn()
    const { rerender } = render(<Toggle label="Monday" onToggle={onToggle} />)
    const toggle = screen.getByRole('switch', { name: 'Monday' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(<Toggle label="Monday" checked onToggle={onToggle} />)
    expect(toggle.getAttribute('aria-checked')).toBe('true')
  })

  it('only the track: the label is still spoken; disabled does nothing', () => {
    const onToggle = vi.fn()
    render(<Toggle trackOnly disabled label="Haircut, shown online" onToggle={onToggle} />)
    const toggle = screen.getByRole('switch', { name: 'Haircut, shown online' })
    expect(toggle.textContent).toBe('')
    fireEvent.click(toggle)
    expect(onToggle).not.toHaveBeenCalled()
  })
})
