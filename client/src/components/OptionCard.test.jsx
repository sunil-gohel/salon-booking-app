import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { OptionCard, OptionGroup } from './OptionCard.jsx'

const onSelect = vi.fn()
function Group() {
  const [value, setValue] = useState('any')
  const card = (id, title, rest) => <OptionCard name="who" title={title} selected={value === id} onSelect={() => { onSelect(id); setValue(id) }} {...rest} />
  return (
    <OptionGroup label="Stylist">
      {card('any', 'Any', { description: 'Earliest: Today · 10:30 am' })}
      <h2>Or pick one</h2>
      {card('ravi', 'Ravi', { description: "Doesn't do Hair spa", disabled: true })}
      {card('neha', 'Neha')}
    </OptionGroup>
  )
}
const radio = (name) => screen.getByRole('radio', { name })
const checked = () => screen.getAllByRole('radio').filter((r) => r.checked).map((r) => r.closest('label').textContent)
const press = (key, more) => fireEvent.keyDown(document.activeElement, { key, ...more })
const setup = () => { onSelect.mockClear(); render(<Group />) }

describe('OptionCard in an OptionGroup', () => {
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

  it('arrows move and select; a disabled card gets the focus but the choice stays', () => {
    setup()
    radio(/^Any/).focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(radio(/^Ravi/))
    expect(radio(/^Any/).checked).toBe(true)
    press('ArrowRight')
    expect(document.activeElement).toBe(radio('Neha'))
    expect(radio('Neha').checked).toBe(true)
    press('ArrowDown') // around
    expect(radio(/^Any/).checked).toBe(true)
    press('ArrowUp')
    expect(radio('Neha').checked).toBe(true)
    press('ArrowLeft')
    expect(document.activeElement).toBe(radio(/^Ravi/))
    expect(onSelect.mock.calls).toEqual([['neha'], ['any'], ['neha']])
  })

  it('leaves other keys and browser shortcuts (Alt + ←) alone', () => {
    setup()
    radio(/^Any/).focus()
    for (const [key, more] of [['ArrowLeft', { altKey: true }], ['ArrowDown', { metaKey: true }], ['Tab'], ['a']]) expect(press(key, more)).toBe(true)
    expect(document.activeElement).toBe(radio(/^Any/))
  })
})
