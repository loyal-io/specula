// Confere o tema no próprio `tokens.css`: toda cor com par light/dark e contraste WCAG AA nos dois
// modos (spec 001, "O que entra", item 7).
import { assert, describe, expect, test } from 'vitest'
import css from './tokens.css?raw'

type Palette = ReadonlyMap<string, string>

interface ContrastPair {
  /** Texto pede 4.5:1; elemento gráfico que precisa ser visto (ponto, anel de foco), 3:1. */
  kind: 'texto' | 'gráfico'
  fg: string
  bg: string
  min: number
}

const MIN_CONTRAST = { texto: 4.5, gráfico: 3 } as const

function pairs(kind: ContrastPair['kind'], fg: string, bgs: string[]): ContrastPair[] {
  return bgs.map((bg) => ({ kind, fg, bg, min: MIN_CONTRAST[kind] }))
}

const PAIRS: ContrastPair[] = [
  ...pairs('texto', 'fg', ['canvas', 'surface', 'hover', 'selected', 'added-bg', 'removed-bg']),
  ...pairs('texto', 'muted', ['canvas', 'surface', 'hover', 'selected']),
  ...pairs('texto', 'accent', ['canvas', 'surface']),
  ...pairs('texto', 'added', ['canvas', 'surface', 'added-bg']),
  ...pairs('texto', 'removed', ['canvas', 'surface', 'removed-bg']),
  ...pairs('texto', 'live', ['surface']),
  ...pairs('texto', 'fg', ['match-bg', 'match-current-bg']),
  ...pairs('gráfico', 'match-current-ring', ['match-current-bg', 'canvas']),
  ...pairs('gráfico', 'warn', ['surface']),
  ...pairs('gráfico', 'changed', ['surface', 'hover', 'selected']),
  ...pairs('gráfico', 'accent', ['canvas', 'surface', 'hover', 'selected']),
  // Botões (spec 008): texto colorido, o do hover e o texto sobre fundo cheio.
  ...pairs('texto', 'danger', ['canvas', 'surface']),
  ...pairs('texto', 'accent-hover', ['hover']),
  ...pairs('texto', 'danger-hover', ['hover']),
  ...pairs('texto', 'on-accent', ['accent', 'accent-hover']),
  ...pairs('texto', 'on-danger', ['danger', 'danger-hover']),
]

const HEX = /^#[0-9a-f]{6}$/
const VARIABLE = /--sp-([\w-]+):\s*([^;]+);/g

/** As variáveis `--sp-*` do bloco do CSS que começa com `selector`. */
function readPalette(selector: RegExp): Palette {
  const palette = new Map<string, string>()
  const body = new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`).exec(css)?.[1]
  for (const [, name, value] of body?.matchAll(VARIABLE) ?? []) {
    if (name !== undefined && value !== undefined) palette.set(name, value.trim())
  }
  return palette
}

const THEMES: Record<'light' | 'dark', Palette> = {
  light: readPalette(/:root/),
  dark: readPalette(/\[data-theme='dark'\]/),
}

/** Contraste WCAG 2 entre duas cores `#rrggbb`. */
function contrast(a: string, b: string): number {
  const [first, second] = [luminance(a), luminance(b)]
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function luminance(hex: string): number {
  const channel = (start: number): number => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

describe('tema', () => {
  test('toda cor tem par light/dark, em `#rrggbb`', () => {
    const names = [...THEMES.light.keys()].sort()
    expect(names.length).toBeGreaterThan(0)
    expect([...THEMES.dark.keys()].sort()).toEqual(names)
    for (const palette of Object.values(THEMES)) {
      for (const value of palette.values()) expect(value).toMatch(HEX)
    }
  })

  for (const [mode, palette] of Object.entries(THEMES)) {
    describe(mode, () => {
      test.each(PAIRS)('$kind $fg sobre $bg: pelo menos $min:1', ({ fg, bg, min }) => {
        const front = palette.get(fg)
        const back = palette.get(bg)
        assert(front && back, `falta --sp-${fg} ou --sp-${bg}`)
        expect(contrast(front, back)).toBeGreaterThanOrEqual(min)
      })
    })
  }
})
