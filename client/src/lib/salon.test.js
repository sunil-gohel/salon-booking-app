import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answer, missing, ok } from '../test/salon.jsx'
import { clearSalonCache, loadSalon } from './salon.js'

beforeEach(() => { clearSalonCache(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('one request per salon, shared also while it is still running', async () => {
  const f = answer(ok())
  await Promise.all([loadSalon('glow-studio').promise, loadSalon('glow-studio').promise])
  await loadSalon('glow-studio').promise
  expect(f).toHaveBeenCalledTimes(1)
  await loadSalon('other').promise
  expect(f).toHaveBeenCalledTimes(2)
})

it('asks again after 5 minutes: prices and "Open now" change', async () => {
  const f = answer(ok())
  await loadSalon('glow-studio').promise
  vi.advanceTimersByTime(4 * 60_000)
  await loadSalon('glow-studio').promise
  expect(f).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(61_000)
  await loadSalon('glow-studio').promise
  expect(f).toHaveBeenCalledTimes(2)
})

it('an error is not remembered', async () => {
  const f = answer(missing, ok())
  await expect(loadSalon('glow-studio').promise).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect((await loadSalon('glow-studio').promise).salon.name).toBe('Glow Studio')
  expect(f).toHaveBeenCalledTimes(2)
})
