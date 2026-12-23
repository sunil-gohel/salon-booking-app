// O10 without a QR code: the package could not be loaded (offline).
import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { answerOwner, openOwner, salonData, setWide } from '../test/owner.jsx'
import { ok } from '../test/salon.jsx'

vi.mock('socket.io-client', () => import('../test/owner.jsx'))
vi.mock('uqr', () => { throw new Error('offline') })
afterEach(() => vi.unstubAllGlobals())

it('no QR code: a warning, no poster to print, and the link still works', async () => {
  setWide(false)
  answerOwner({ 'GET /owner/salon': ok(salonData()) })
  await openOwner('/owner/share')
  expect((await screen.findByText('Could not draw the QR code')).parentElement.textContent).toContain('The link works without it.')
  expect([screen.queryByRole('button', { name: /Print/ }), screen.queryByRole('img'), document.querySelector('body > .print\\:block'), screen.queryByText(/poster/)]).toEqual([null, null, null, null])
  expect(screen.getByText('Tip: put the link in your Instagram bio.')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Share on WhatsApp' })).toBeTruthy()
})
