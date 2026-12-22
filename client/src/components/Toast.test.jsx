import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast } from './Toast.jsx'

let toast
function Grab() { toast = useToast(); return <button>Page button</button> }
const show = (t) => act(() => toast.show(t))
const pass = (ms) => act(() => vi.advanceTimersByTime(ms))
beforeEach(() => { vi.useFakeTimers(); render(<ToastProvider><Grab /></ToastProvider>) })
afterEach(() => vi.useRealTimers())

describe('Toast', () => {
  it('the live region is there before the message, and the focus stays where it was', () => {
    const region = screen.getByRole('status')
    expect(region.textContent).toBe('')
    screen.getByText('Page button').focus()
    show({ message: 'Link copied', variant: 'success' })
    expect(region.textContent).toContain('Link copied')
    expect(document.activeElement.textContent).toBe('Page button')
  })

  it('hides after 6 s, but not while hovered or focused', () => {
    show({ message: 'New booking', actionLabel: 'View', onAction() {} })
    pass(5000)
    fireEvent.mouseEnter(screen.getByText('New booking').parentElement)
    pass(20_000)
    expect(screen.queryByText('New booking')).not.toBeNull()
    act(() => screen.getByRole('button', { name: 'View' }).focus())
    fireEvent.mouseLeave(screen.getByText('New booking').parentElement)
    pass(20_000) // still focused
    expect(screen.queryByText('New booking')).not.toBeNull()
    act(() => screen.getByRole('button', { name: 'View' }).blur())
    pass(5999)
    expect(screen.queryByText('New booking')).not.toBeNull()
    pass(1)
    expect(screen.queryByText('New booking')).toBeNull()
  })

  it('error stays until the X is pressed, with or without an action', () => {
    show({ message: 'Could not save', variant: 'error' })
    pass(60_000)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Could not save')).toBeNull()

    const onAction = vi.fn()
    show({ message: 'Still offline', variant: 'error', actionLabel: 'Retry', onAction })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Still offline')).toBeNull()
    expect(onAction).not.toHaveBeenCalled()
  })

  it('other toasts have no X', () => {
    show({ message: 'Link copied', variant: 'success' })
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('one at a time: a new one replaces the old and gets its own 6 s', () => {
    show({ message: 'First' })
    pass(5000)
    show({ message: 'Second' })
    expect(screen.queryByText('First')).toBeNull()
    pass(5000)
    expect(screen.queryByText('Second')).not.toBeNull()
    pass(1000)
    expect(screen.queryByText('Second')).toBeNull()
  })

  it('the action runs and closes the toast', () => {
    const onAction = vi.fn()
    show({ message: 'New booking', actionLabel: 'View', onAction })
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('New booking')).toBeNull()
  })
})
