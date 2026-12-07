// Confere o tema no próprio `main.css`: toda cor com par light/dark e contraste WCAG AA nos dois
// modos (spec 001, "O que entra", item 7).
import { describe, expect, test } from 'vitest'
import css from './main.css?raw'

type Palette = Map<string, string>

const THEMES = {
  light: readPalette(/:root\s*\{([^}]*)\}/),
  dark: readPalette(/\[data-theme='dark'\]\s*\{([^}]*)\}/),
}

/** Texto sobre fundo: mínimo 4.5:1. */
const TEXT_PAIRS: [string, string[]][] = [
  ['fg', ['canvas', 'surface', 'hover', 'selected', 'added-bg', 'removed-bg']],
  ['muted', ['canvas', 'surface', 'hover', 'selected']],
  ['accent', ['canvas', 'surface']],
  ['added', ['canvas', 'surface', 'added-bg']],
  ['removed', ['canvas', 'surface', 'removed-bg']],
  ['live', ['surface']],
]

/** Elemento gráfico que precisa ser visto (ponto de "alterado", anel de foco): mínimo 3:1. */
const GRAPHIC_PAIRS: [string, string[]][] = [
  ['changed', ['surface', 'hover', 'selected']],
  ['accent', ['canvas', 'surface', 'hover', 'selected']],
]

function readPalette(block: RegExp): Palette {
  const body = block.exec(css)?.[1] ?? ''
  return new Map(
    [...body.matchAll(/--sp-([\w-]+):\s*([^;]+);/g)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  )
}

function color(palette: Palette, name: string): string {
  const value = palette.get(name)
  expect(value, `--sp-${name}`).toMatch(/^#[0-9a-f]{6}$/)
  return value ?? ''
}

/** Contraste WCAG 2 entre duas cores `#rrggbb`. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('tema', () => {
  test('toda cor tem par light/dark, em `#rrggbb`', () => {
    const light = [...THEMES.light.keys()].sort()
    expect(light.length).toBeGreaterThan(0)
    expect([...THEMES.dark.keys()].sort()).toEqual(light)
    for (const palette of Object.values(THEMES)) {
      for (const name of light) color(palette, name)
    }
  })

  for (const [mode, palette] of Object.entries(THEMES)) {
    describe(mode, () => {
      test.each(TEXT_PAIRS.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
        'texto %s sobre %s: pelo menos 4.5:1',
        (fg = '', bg = '') => {
          expect(contrast(color(palette, fg), color(palette, bg))).toBeGreaterThanOrEqual(4.5)
        },
      )

      test.each(GRAPHIC_PAIRS.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
        'gráfico %s sobre %s: pelo menos 3:1',
        (fg = '', bg = '') => {
          expect(contrast(color(palette, fg), color(palette, bg))).toBeGreaterThanOrEqual(3)
        },
      )
    })
  }
})
