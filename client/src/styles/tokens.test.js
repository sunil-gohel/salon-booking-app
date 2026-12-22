// @vitest-environment node
import { compile } from '@tailwindcss/node'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import config, { colors } from '../../tailwind.config.js'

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

  it('nothing outside Figma has a class: no Tailwind colors, primitives, odd spacing or sizes', async () => {
    const outside = ['bg-red-500', 'bg-plum-600', 'text-sm', 'p-7', 'gap-9', 'rounded-2xl', 'bg-white']
    const css = await build(outside)
    for (const c of outside) expect(css, c).not.toContain(`.${c}`)
  })

  it('has the 29 semantic colors, 11 spacings, 5 radii and 10 text styles of the Figma file', () => {
    expect(Object.keys(colors)).toHaveLength(29)
    expect(Object.keys(config.theme.spacing)).toHaveLength(11)
    expect(Object.keys(config.theme.borderRadius)).toHaveLength(5)
    expect(Object.keys(config.theme.fontSize)).toHaveLength(10)
  })
})
