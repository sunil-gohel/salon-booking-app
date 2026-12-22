import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { StatusPill } from './StatusPill.jsx'

it.each([
  ['booked', 'Booked'], ['waiting', 'Waiting'], ['in_chair', 'In chair'],
  ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['no_show', 'No-show'],
])('StatusPill %s: icon + word, read as "Status: %s", no focus stop', (status, word) => {
  const { container } = render(<StatusPill status={status} />)
  expect(container.textContent).toBe(`Status: ${word}`)
  expect(container.querySelector('svg').getAttribute('aria-hidden')).toBe('true')
  expect(container.querySelector('button, a, [tabindex]')).toBeNull()
})

it('StatusPill: a status the owner never sees (held) shows nothing instead of crashing the list', () => {
  expect(render(<StatusPill status="held" />).container.innerHTML).toBe('')
})
