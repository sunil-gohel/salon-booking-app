// Design tokens, copied 1:1 from the Figma variables and text styles (docs/04, docs/design-system-state.md).
// Same names as in Figma, "/" becomes "-":  brand/primary → bg-brand-primary, space/4 → p-4,
// radius/md → rounded-md, Body/Default → text-body-default.
// This REPLACES Tailwind's own theme: a color or spacing that is not in Figma has no class.

// Primitives: only for the aliases below, never used directly in a component (docs/04 rule 2).
const plum = { 50: '#F7F1F6', 100: '#EEDFEC', 200: '#DCBFD8', 300: '#C394BC', 400: '#A56A9C', 500: '#86487D', 600: '#6E3466', 700: '#5A2853', 800: '#461F41', 900: '#2F1530' }
const gold = { 50: '#FDF8EC', 100: '#FAEDC9', 200: '#F4DA93', 300: '#EBC25C', 400: '#DFAA35', 500: '#C8901F', 600: '#A67217', 700: '#805515' }
const neutral = { 0: '#FFFFFF', 50: '#FAF8F7', 100: '#F3F0EE', 200: '#E6E1DE', 300: '#CFC8C4', 400: '#A39B96', 500: '#7A726D', 600: '#5C5551', 700: '#423C39', 800: '#2B2725', 900: '#1A1716' }
const green = { 50: '#E7F6EE', 600: '#177A4C' }
const amber = { 50: '#FFF4E0', 600: '#955A00' }
const red = { 50: '#FDECEA', 600: '#C2362F' }
const blue = { 50: '#EAF1FE', 600: '#2563EB' }

export const colors = {
  'bg-canvas': neutral[50],
  'bg-surface': neutral[0],
  'bg-subtle': neutral[100],
  'text-primary': neutral[900],
  'text-secondary': neutral[600],
  'text-disabled': neutral[400],
  'text-on-brand': neutral[0],
  'text-brand': plum[600],
  'border-default': neutral[200],
  'border-strong': neutral[500],
  'border-hover': neutral[600],
  'border-focus': plum[500],
  'brand-primary': plum[600],
  'brand-primary-hover': plum[700],
  'brand-primary-pressed': plum[800],
  'brand-primary-subtle': plum[50],
  'brand-primary-muted': plum[100],
  'accent-gold': gold[400],
  'accent-gold-strong': gold[700],
  'accent-gold-subtle': gold[50],
  'accent-on-gold': plum[900],
  'status-success': green[600],
  'status-success-subtle': green[50],
  'status-warning': amber[600],
  'status-warning-subtle': amber[50],
  'status-error': red[600],
  'status-error-subtle': red[50],
  'status-info': blue[600],
  'status-info-subtle': blue[50],
  'overlay-scrim': `${neutral[900]}80`, // text/primary at 50 %: the page behind a sheet
}

// px in Figma, rem here: text and layout grow when someone sets a larger font size in the browser.
const rem = (px) => (px === 0 ? '0px' : `${px / 16}rem`)
const type = (size, line, weight, spacing = 0) => [rem(size), { lineHeight: rem(line), fontWeight: String(weight), letterSpacing: spacing ? `${spacing}px` : '0' }]

// size/touch → size-touch, size/control → h-control, size/icon-md → size-icon-md
export const sizes = { 'icon-sm': rem(16), 'icon-md': rem(20), 'icon-lg': rem(24), touch: rem(44), control: rem(48), 'button-min-width': rem(96) }
// border-width/strong → border-width-strong. "width" stays in the name: border-border-strong is a color.
export const borderWidths = { 'width-default': '1px', 'width-strong': '2px' }

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    // 360 is the base (no prefix): design mobile first.
    screens: { tablet: '768px', desktop: '1440px' },
    colors: { transparent: 'transparent', current: 'currentColor', ...colors },
    spacing: Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16].map((n) => [n, rem(n * 4)])),
    size: sizes, width: sizes, height: sizes, minWidth: sizes,
    maxWidth: { ...sizes, customer: rem(560) }, // customer pages (C1–C10); owner pages use the full width
    borderWidth: { DEFAULT: borderWidths['width-default'], ...borderWidths },
    outlineWidth: borderWidths,
    boxShadow: { toast: '0 4px 16px rgb(0 0 0 / 0.16)' }, // effect style Shadow/Toast
    borderRadius: { sm: rem(6), md: rem(10), lg: rem(16), xl: rem(24), full: '999px' },
    fontFamily: { sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'] },
    fontSize: {
      display: type(32, 40, 700, -0.5),
      'heading-h1': type(24, 32, 700, -0.3),
      'heading-h2': type(20, 28, 600, -0.2),
      'heading-h3': type(18, 26, 600),
      'body-large': type(16, 24, 400),
      'body-default': type(14, 20, 400),
      'body-strong': type(14, 20, 600),
      'label-button': type(15, 20, 600),
      caption: type(12, 16, 500, 0.2),
      price: type(18, 24, 700),
    },
    animation: { spin: 'spin 1s linear infinite' },
    keyframes: { spin: { to: { transform: 'rotate(360deg)' } } },
  },
}
