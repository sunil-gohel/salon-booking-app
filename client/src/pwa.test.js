// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { colors } from '../tailwind.config.js'

const root = new URL('../', import.meta.url)

it('manifest: icons exist in the size they claim, colors are the design tokens', async () => {
  const m = JSON.parse(await readFile(new URL('public/manifest.webmanifest', root), 'utf8'))
  for (const icon of m.icons) {
    const png = await readFile(new URL(`public${icon.src}`, root))
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.src).toBe(icon.sizes) // PNG header
  }
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  expect([m.theme_color, m.background_color]).toEqual([colors['brand-primary'], colors['bg-canvas']])
  expect(await readFile(new URL('index.html', root), 'utf8')).toContain(`name="theme-color" content="${m.theme_color}"`)
})
