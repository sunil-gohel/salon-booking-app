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
  expect(m.icons.map((i) => [i.sizes, i.purpose])).toEqual([['192x192', undefined], ['512x512', undefined], ['512x512', 'maskable']])
  expect([m.theme_color, m.background_color]).toEqual([colors['brand-primary'], colors['bg-canvas']])
  expect([m.name, m.short_name]).toEqual(['SalonBook', 'SalonBook'])
  const html = await readFile(new URL('index.html', root), 'utf8')
  expect(html).toContain('<title>SalonBook</title>')
  expect(html).toContain(`name="theme-color" content="${m.theme_color}"`)
})

it('favicon: the app icon of the Figma Logo, in the brand color, and every icon the page links exists', async () => {
  const svg = await readFile(new URL('public/icons/icon.svg', root), 'utf8')
  expect(svg).toContain('viewBox="0 0 64 64"')
  expect(svg).toContain(`rx="16" fill="${colors['brand-primary']}"`)
  const html = await readFile(new URL('index.html', root), 'utf8')
  const links = [...html.matchAll(/rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1])
  expect(links).toEqual(['/icons/icon-192.png', '/icons/icon.svg', '/icons/apple-touch-icon.png'])
  for (const href of links) await readFile(new URL(`public${href}`, root))
})
