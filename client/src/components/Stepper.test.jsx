import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Stepper } from './Stepper.jsx'

it.each([[1, 'Services'], [2, 'Stylist'], [3, 'Date & time'], [4, 'Confirm & pay']])('Stepper %i: "%s" is the current step', (current, name) => {
  const { container } = render(<Stepper current={current} />)
  const nav = screen.getByRole('navigation', { name: 'Booking progress' })
  expect(within(nav).getByText(`Step ${current} of 4`)).toBeTruthy()
  const steps = within(nav).getAllByRole('listitem')
  expect(steps).toHaveLength(4)
  expect(steps.map((s) => s.getAttribute('aria-current'))).toEqual([1, 2, 3, 4].map((n) => (n === current ? 'step' : null)))
  expect(steps[current - 1].textContent).toBe(name)
  expect(container.querySelectorAll('.bg-brand-primary')).toHaveLength(current) // done + current
  expect(container.querySelector('a, button, [tabindex]')).toBeNull()
})
