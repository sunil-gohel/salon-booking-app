import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { expect, it, vi } from 'vitest'
import { Sheet } from './Sheet.jsx'

function Open({ onClose, onCancel }) {
  const ref = useRef(null)
  return <Sheet ref={ref} labelledBy="t" onClose={onClose} onCancel={onCancel}><h2 id="t">Title</h2></Sheet>
}
const tapOn = (from, to = from) => { fireEvent.pointerDown(from); fireEvent.click(to) }

it('a tap on the dark part closes it, a tap inside does not', () => {
  const onClose = vi.fn()
  render(<Open onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: 'Title' })
  tapOn(screen.getByText('Title'))
  tapOn(screen.getByText('Title'), dialog) // text selected with the mouse, let go outside
  expect(onClose).not.toHaveBeenCalled()
  tapOn(dialog)
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('the owner of the sheet can keep it open, as with Esc', () => {
  const onClose = vi.fn()
  render(<Open onClose={onClose} onCancel={(e) => e.preventDefault()} />)
  tapOn(screen.getByRole('dialog'))
  expect(onClose).not.toHaveBeenCalled()
})
