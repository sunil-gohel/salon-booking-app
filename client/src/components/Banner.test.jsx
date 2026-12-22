import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { Banner } from './Banner.jsx'

describe('Banner', () => {
  it.each(['info', 'success', 'warning'])('%s is announced politely', (variant) => {
    render(<Banner variant={variant} title="Slot held" message="Pay within 10 minutes." />)
    expect(screen.getByRole('status').textContent).toBe('Slot heldPay within 10 minutes.')
  })

  it('error is announced at once, and its title can take the focus', () => {
    const titleRef = createRef()
    render(<Banner variant="error" title="Payment failed" titleRef={titleRef} />)
    expect(screen.getByRole('alert').textContent).toBe('Payment failed')
    titleRef.current.focus()
    expect(document.activeElement.textContent).toBe('Payment failed')
  })
})
