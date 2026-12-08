import { describe, expect, test } from 'vitest'
import { createImageUrl } from './image-url.ts'

// O endereço da imagem tem de levar o caminho INTEIRO ao server, sem que o nome do arquivo mude o
// pedido (spec 001: imagem via `GET /api/files/raw?path=…`).

function pathSentTo(url: string): string | null {
  return new URL(url, 'http://127.0.0.1:4317').searchParams.get('path')
}

describe('createImageUrl', () => {
  test('aponta para a rota raw', () => {
    const url = new URL(createImageUrl('')('img/logo.png'), 'http://127.0.0.1:4317')
    expect(url.pathname).toBe('/api/files/raw')
  })

  test.each([
    'img/logo.png',
    'minhas fotos/férias 2026.png',
    'a&b/c#d/e?f.png',
    'porcentagem 100%.png',
    'a%20b.png',
    'ç/ã/日本.webp',
  ])('o server recebe exatamente o caminho %j', (path) => {
    // Pegaria: `&`, `#`, `?` ou `%` no nome do arquivo cortando ou alterando o caminho pedido.
    expect(pathSentTo(createImageUrl('')(path))).toBe(path)
  })

  test('com endereço base, não duplica a barra e preserva o caminho', () => {
    // Pegaria: `http://127.0.0.1:4317//api/...`.
    const url = createImageUrl('http://127.0.0.1:4317/')('img/a.png')
    expect(url.startsWith('http://127.0.0.1:4317/api/files/raw')).toBe(true)
    expect(url).not.toContain('//api')
    expect(pathSentTo(url)).toBe('img/a.png')
  })
})
