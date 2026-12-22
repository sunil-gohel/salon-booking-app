import { fireEvent, render, screen } from '@testing-library/react'
import { ChevronLeft } from 'lucide-react'
import { expect, it, vi } from 'vitest'
import { IconButton } from './IconButton.jsx'

it('IconButton: named by its label, icon hidden from screen readers', () => {
  const onClick = vi.fn()
  render(<IconButton icon={ChevronLeft} label="Back to salon" onClick={onClick} />)
  const b = screen.getByRole('button', { name: 'Back to salon' })
  expect(b.type).toBe('button')
  expect(b.querySelector('svg').getAttribute('aria-hidden')).toBe('true')
  fireEvent.click(b)
  expect(onClick).toHaveBeenCalledTimes(1)
})

it('IconButton: disabled is not focusable (Figma A11y note)', () => {
  render(<IconButton icon={ChevronLeft} label="Previous week" disabled />)
  expect(screen.getByRole('button').disabled).toBe(true)
})
