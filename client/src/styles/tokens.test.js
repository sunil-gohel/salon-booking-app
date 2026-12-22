// @vitest-environment node
import { compile } from '@tailwindcss/node'
import { glob, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import config, { borderWidths, colors, sizes } from '../../tailwind.config.js'

// The real CSS Tailwind builds from src/styles/index.css for a list of class names.
const file = fileURLToPath(new URL('./index.css', import.meta.url))
const build = async (classes) => (await compile(await readFile(file, 'utf8'), { base: fileURLToPath(new URL('.', import.meta.url)), onDependency() {} })).build(classes)

describe('design tokens', () => {
  it('Figma names become classes with the Figma values', async () => {
    const css = await build(['bg-brand-primary', 'text-text-secondary', 'p-4', 'rounded-md', 'text-body-strong', 'tablet:p-6'])
    expect(css).toMatch(/\.bg-brand-primary\s*{\s*background-color: #6E3466/i)
    expect(css).toMatch(/\.text-text-secondary\s*{\s*color: #5C5551/i)
    expect(css).toMatch(/\.p-4\s*{\s*padding: 1rem/)
    expect(css).toMatch(/\.rounded-md\s*{\s*border-radius: 0\.625rem/)
    expect(css).toMatch(/\.text-body-strong\s*{[^}]*font-size: 0\.875rem/)
    expect(css).toContain('768px')
  })

  it('overlay/scrim is text/primary at 50 %, and the sheets use it', async () => {
    expect(await build(['backdrop:bg-overlay-scrim'])).toMatch(/::backdrop\s*{\s*background-color: #1A171680/i)
    expect(colors['overlay-scrim']).toBe(`${colors['text-primary']}80`)
    expect(await readFile('src/components/Sheet.jsx', 'utf8')).toContain('backdrop:bg-overlay-scrim')
  })

  it('sizes, border widths and the toast shadow', async () => {
    const css = await build(['size-touch', 'h-control', 'min-w-button-min-width', 'size-icon-sm', 'size-icon-md', 'size-icon-lg', 'border-width-strong', 'outline-width-strong', 'border', 'shadow-toast'])
    const rule = (name) => css.match(new RegExp(`\\.${name}\\s*{([^}]*)}`))?.[1]
    expect(rule('size-touch')).toMatch(/width: 2\.75rem;\s*height: 2\.75rem/)
    expect(rule('h-control')).toContain('height: 3rem')
    expect(rule('min-w-button-min-width')).toContain('min-width: 6rem')
    expect(rule('size-icon-sm')).toContain('width: 1rem')
    expect(rule('size-icon-md')).toContain('width: 1.25rem')
    expect(rule('size-icon-lg')).toContain('width: 1.5rem')
    expect(rule('border')).toContain('border-width: 1px')
    expect(rule('border-width-strong')).toContain('border-width: 2px')
    expect(rule('outline-width-strong')).toContain('outline-width: 2px')
    expect(rule('shadow-toast')).toMatch(/0 4px 16px .*rgb\(0 0 0 \/ 0\.16\)/)
  })

  it('customer pages are at most 560 wide, owner pages are not; skeletons are border/default', async () => {
    expect(await build(['max-w-customer'])).toMatch(/max-width: 35rem/)
    const page = (name) => readFile(`src/${name}.jsx`, 'utf8')
    for (const name of ['pages/SalonPage', 'pages/StepPage', 'pages/WithSalon', 'components/StickyFooter']) {
      expect(await page(name), name).toContain('max-w-customer')
      expect(await page(name), name).not.toContain('768px')
    }
    for (const name of ['pages/OwnerLayout', 'pages/OwnerTodayPage']) expect(await page(name), name).not.toContain('max-w-customer')
    expect(await page('pages/WithSalon')).toContain('bg-border-default')
  })

  it('components use these tokens, not the raw numbers', async () => {
    const raw = /\[(44|48|88|96)px\]|\bh-12\b|(border|outline)-[12]\b|size=\{\d+\}|rounded-\[\d/
    const found = []
    for await (const f of glob('src/{components,pages}/*.jsx')) {
      if (!f.includes('.test.') && raw.test(await readFile(f, 'utf8'))) found.push(`${f}: ${raw.exec(await readFile(f, 'utf8'))[0]}`)
    }
    expect(found).toEqual([])
  })

  it('nothing outside Figma has a class: no Tailwind colors, primitives, odd spacing or sizes', async () => {
    const outside = ['bg-red-500', 'bg-plum-600', 'text-sm', 'p-7', 'gap-9', 'rounded-2xl', 'bg-white', 'shadow-lg']
    const css = await build(outside)
    for (const c of outside) expect(css, c).not.toContain(`.${c}`)
  })

  it('has the 30 semantic colors, 11 spacings, 5 radii, 6 sizes, 2 border widths and 10 text styles of the Figma file', () => {
    expect(Object.keys(colors)).toHaveLength(30)
    expect(Object.keys(config.theme.spacing)).toHaveLength(11)
    expect(Object.keys(config.theme.borderRadius)).toHaveLength(5)
    expect(Object.keys(sizes)).toHaveLength(6)
    expect(Object.keys(borderWidths)).toHaveLength(2)
    expect(Object.keys(config.theme.fontSize)).toHaveLength(10)
  })
})
