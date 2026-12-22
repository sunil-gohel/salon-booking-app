import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DateChip } from './DateChip.jsx'
import { OptionCard } from './OptionCard.jsx'
import { RadioGroup } from './RadioGroup.jsx'
import { TimeSlotChip } from './TimeSlotChip.jsx'

const onSelect = vi.fn()
function Group() {
  const [value, setValue] = useState('any')
  const card = (id, title, rest) => <OptionCard name="who" title={title} selected={value === id} onSelect={() => { onSelect(id); setValue(id) }} {...rest} />
  return (
    <RadioGroup label="Stylist">
      {card('any', 'Any', { description: 'Earliest: Today · 10:30 am' })}
      <h2>Or pick one</h2>
      {card('ravi', 'Ravi', { description: "Doesn't do Hair spa", disabled: true })}
      {card('neha', 'Neha')}
    </RadioGroup>
  )
}
const radio = (name) => screen.getByRole('radio', { name })
const checked = () => screen.getAllByRole('radio').filter((r) => r.checked).map((r) => r.closest('label').textContent)
const press = (key, more) => fireEvent.keyDown(document.activeElement, { key, ...more })
const setup = () => { onSelect.mockClear(); render(<Group />) }

describe('OptionCard in an RadioGroup', () => {
  it('is a radio group with a name; each card says its title and description', () => {
    setup()
    expect(screen.getByRole('radiogroup', { name: 'Stylist' })).toBeTruthy()
    expect(radio('Any, Earliest: Today, 10:30 am').checked).toBe(true)
    expect(radio('Neha').checked).toBe(false)
    // One name = one Tab stop, the browser's own radio behaviour.
    expect(new Set(screen.getAllByRole('radio').map((r) => r.name))).toEqual(new Set(['who']))
  })

  it('a tap anywhere on the card selects it', () => {
    setup()
    fireEvent.click(screen.getAllByText('Neha').at(-1))
    expect(radio('Neha').checked).toBe(true)
    expect(onSelect.mock.calls).toEqual([['neha']])
  })

  it('disabled: focusable and read with its reason, but a tap or Space changes nothing', () => {
    setup()
    const ravi = radio("Ravi, Doesn't do Hair spa")
    expect([ravi.disabled, ravi.getAttribute('aria-disabled')]).toEqual([false, 'true'])
    fireEvent.click(ravi)
    fireEvent.click(screen.getByText("Doesn't do Hair spa"))
    expect(onSelect).not.toHaveBeenCalled()
    expect(checked()).toHaveLength(1)
    expect(radio(/^Any/).checked).toBe(true)
  })

  it('arrows only move the focus, also onto a disabled card and around the ends', () => {
    setup()
    radio(/^Any/).focus()
    const order = [['ArrowDown', /^Ravi/], ['ArrowRight', 'Neha'], ['ArrowDown', /^Any/], ['ArrowUp', 'Neha'], ['ArrowLeft', /^Ravi/]]
    for (const [key, name] of order) {
      expect(press(key)).toBe(false) // the browser must not select by itself
      expect(document.activeElement).toBe(radio(name))
    }
    expect(onSelect).not.toHaveBeenCalled()
    expect(radio(/^Any/).checked).toBe(true)
  })

  it('leaves other keys and browser shortcuts (Alt + ←) alone', () => {
    setup()
    radio(/^Any/).focus()
    for (const [key, more] of [['ArrowLeft', { altKey: true }], ['ArrowDown', { metaKey: true }], ['Tab'], ['a']]) expect(press(key, more)).toBe(true)
    expect(document.activeElement).toBe(radio(/^Any/))
  })
})

describe('DateChip', () => {
  const chip = (props) => render(<DateChip date="2026-12-16" status="open" free={6} onSelect={onSelect} {...props} />)

  it('shows weekday, date and free times, and says them in words', () => {
    chip()
    expect(['Wed', '16', '6 free'].every((t) => screen.getByText(t))).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Wed 16 Dec, 6 free times' }))
    expect(onSelect).toHaveBeenCalled()
  })

  it('one free time is not "1 free times"', () => {
    chip({ free: 1, selected: true })
    expect(screen.getByRole('radio', { name: 'Wed 16 Dec, 1 free time' }).checked).toBe(true)
  })

  it.each([['full', 'Full'], ['closed', 'Closed']])('%s: visible, focusable, not selectable', (status, word) => {
    onSelect.mockClear()
    chip({ status, free: 0 })
    const r = screen.getByRole('radio', { name: `Wed 16 Dec, ${status}` })
    expect(screen.getByText(word)).toBeTruthy()
    expect([r.disabled, r.getAttribute('aria-disabled')]).toEqual([false, 'true'])
    fireEvent.click(r)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('TimeSlotChip', () => {
  it('12-hour time without am/pm to see (the group says it), with it to hear', () => {
    render(<TimeSlotChip name="t" time="14:45" stylist="Ravi" onSelect={onSelect} />)
    expect(screen.getByText('2:45')).toBeTruthy()
    expect(screen.getByRole('radio', { name: '2:45 pm, with Ravi' })).toBeTruthy()
  })

  it('taken: struck through, "Booked", not selectable', () => {
    onSelect.mockClear()
    render(<TimeSlotChip name="t" time="09:30" taken onSelect={onSelect} />)
    const r = screen.getByRole('radio', { name: '9:30 am, booked' })
    expect(screen.getByText('9:30').className).toContain('line-through')
    expect(screen.getByText('Booked')).toBeTruthy()
    fireEvent.click(r)
    expect([r.getAttribute('aria-disabled'), onSelect.mock.calls.length]).toEqual(['true', 0])
  })
})
