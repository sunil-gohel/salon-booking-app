import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)

// Pages load lazily; on a busy machine the first one takes longer than the default 1 second.
configure({ asyncUtilTimeout: 4000 })

// jsdom knows <dialog> but not its methods. Enough of them for our sheets. (Some tests run without jsdom.)
const dialog = globalThis.HTMLDialogElement?.prototype
if (dialog && !dialog.showModal) {
  dialog.showModal = function showModal() { this.open = true }
  dialog.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}
