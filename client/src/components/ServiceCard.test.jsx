import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ServiceCard } from './ServiceCard.jsx'

const haircut = { name: 'Haircut', durationMin: 45, staffNames: ['Shreya', 'Ravi'], pricePaise: 50000 }

describe('ServiceCard', () => {
  it('is a checkbox that says name, time, stylists and price in words', () => {
    render(<ServiceCard {...haircut} selected={false} onToggle={() => {}} />)
    const box = screen.getByRole('checkbox', { name: 'Haircut, 45 minutes, with Shreya, Ravi, rupees 500' })
    expect(box.checked).toBe(false)
    expect(screen.getByText('45 min · Shreya, Ravi')).toBeTruthy()
    expect(screen.getByText('₹500')).toBeTruthy()
  })

  it('a tap anywhere, Space (native click) and Enter toggle it once each', () => {
    const onToggle = vi.fn()
    render(<ServiceCard {...haircut} selected onToggle={onToggle} />)
    const box = screen.getByRole('checkbox')
    expect(box.checked).toBe(true)
    fireEvent.click(screen.getByText('₹500'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    fireEvent.click(box)
    expect(onToggle).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onToggle).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(box, { key: 'Enter', repeat: true }) // key held down
    fireEvent.keyDown(box, { key: 'a' })
    expect(onToggle).toHaveBeenCalledTimes(3)
  })

  it('unavailable: can be focused and read with its reason, but not changed', () => {
    const onToggle = vi.fn()
    render(<ServiceCard {...haircut} unavailable="Not available right now" onToggle={onToggle} />)
    const box = screen.getByRole('checkbox', { name: /Haircut, Not available right now, rupees 500/ })
    expect(box.getAttribute('aria-disabled')).toBe('true')
    expect(box.disabled).toBe(false)
    fireEvent.click(box)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onToggle).not.toHaveBeenCalled()
    expect(box.checked).toBe(false)
  })
})
