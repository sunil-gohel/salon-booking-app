import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { FilterChip, FilterRadio } from './FilterChip.jsx'
import { RadioGroup } from './RadioGroup.jsx'

it('is a checkbox: role, aria-checked, and it can be reached with Tab', () => {
  const onToggle = vi.fn()
  const { rerender } = render(<FilterChip label="Haircut" onToggle={onToggle} />)
  const chip = () => screen.getByRole('checkbox', { name: 'Haircut' })
  expect(chip().getAttribute('role')).toBe('checkbox')
  expect(chip().getAttribute('aria-checked')).toBe('false')
  expect(chip().className).toContain('border-border-strong') // 4.7 on white; WCAG asks for 3
  // A real <button>: Space and Tab come from the browser, and it never submits a form.
  expect([chip().tagName, chip().type, chip().tabIndex]).toEqual(['BUTTON', 'button', 0])
  fireEvent.click(chip())
  expect(onToggle).toHaveBeenCalledTimes(1)
  rerender(<FilterChip label="Haircut" selected onToggle={onToggle} />)
  expect(chip().getAttribute('aria-checked')).toBe('true')
})

it('selected is shown by a check mark too, not by color alone', () => {
  const { container, rerender } = render(<FilterChip label="Haircut" />)
  expect(container.querySelector('svg')).toBeNull()
  rerender(<FilterChip label="Haircut" selected />)
  expect(container.querySelector('svg').getAttribute('aria-hidden')).toBe('true')
})

it('the tag is part of the name, with a pause before it', () => {
  render(<FilterChip label="Hair spa" tag="Not shown online" />)
  expect(screen.getByRole('checkbox', { name: 'Hair spa, Not shown online' })).toBeTruthy()
})

it('FilterRadio: looks the same, but is a radio; a tap on the chosen one takes it off', () => {
  const onSelect = vi.fn(), onClear = vi.fn()
  render(
    <RadioGroup label="Date">
      {['Today', 'Tomorrow'].map((name) => <FilterRadio key={name} name="date" label={name} selected={name === 'Today'} onSelect={() => onSelect(name)} onClear={onClear} />)}
    </RadioGroup>,
  )
  const [today, tomorrow] = screen.getAllByRole('radio')
  expect([today.checked, tomorrow.checked]).toEqual([true, false])
  expect(today.closest('label').querySelector('svg')).toBeTruthy()
  fireEvent.click(tomorrow)
  expect([onSelect.mock.calls, onClear.mock.calls]).toEqual([[['Tomorrow']], []])
  fireEvent.click(today)
  expect([onSelect.mock.calls.length, onClear.mock.calls.length]).toEqual([1, 1])
  today.focus()
  fireEvent.keyDown(today, { key: 'ArrowRight' })
  expect(document.activeElement).toBe(tomorrow)
})
