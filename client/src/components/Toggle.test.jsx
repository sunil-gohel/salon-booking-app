// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Toggle, ToggleRow } from './Toggle.jsx'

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

  it('disabled does nothing', () => {
    const onToggle = vi.fn()
    render(<Toggle disabled label="Monday" onToggle={onToggle} />)
    fireEvent.click(screen.getByRole('switch'))
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('ToggleRow: the words open, only the switch switches', () => {
    const onToggle = vi.fn(), onOpen = vi.fn()
    render(<ToggleRow label="Haircut" description="45 min" openLabel="Edit Haircut, 45 minutes" switchLabel="Haircut, shown online" checked onOpen={onOpen} onToggle={onToggle} />)
    fireEvent.click(screen.getByText('45 min'))
    expect([onOpen.mock.calls.length, onToggle.mock.calls.length]).toEqual([1, 0])
    fireEvent.click(screen.getByRole('switch', { name: 'Haircut, shown online' }))
    expect([onOpen.mock.calls.length, onToggle.mock.calls.length]).toEqual([1, 1])
  })
})
