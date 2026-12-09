import { describe, expect, test } from 'vitest'
import { imageMimeType, MAX_IMAGE_BYTES } from './images.ts'

// Spec 001, "Arquivos Markdown": só png, jpg, gif e webp; SVG fica fora; o tipo vem da extensão.

describe('imageMimeType', () => {
  test.each([
    ['logo.png', 'image/png'],
    ['fotos/ferias.jpg', 'image/jpeg'],
    ['fotos/ferias.jpeg', 'image/jpeg'],
    ['anim.gif', 'image/gif'],
    ['a/b/c/capa.webp', 'image/webp'],
  ])('%s → %s', (filePath, mimeType) => {
    // Pegaria: extensão da lista fixa sem tipo, ou tipo trocado (o navegador mostraria errado).
    expect(imageMimeType(filePath)).toBe(mimeType)
  })

  test.each([
    'vetor.svg',
    'vetor.svgz',
    'app.exe',
    'pagina.html',
    'notas.md',
    'documento.pdf',
    'foto.png.exe',
    'foto.png.svg',
    'sem-extensao',
    'foto.',
  ])('%s não é imagem permitida', (filePath) => {
    // Pegaria: SVG (pode levar script) ou binário qualquer sendo servido por `raw`.
    expect(imageMimeType(filePath)).toBeNull()
  })

  test('o ponto de uma PASTA não conta como extensão do arquivo', () => {
    // Pegaria: `versao.png/leia-me` ser tratado como imagem por causa do ponto da pasta.
    expect(imageMimeType('versao.png/leia-me')).toBeNull()
    expect(imageMimeType('v1.2/logo')).toBeNull()
  })
})

describe('imageMimeType: caixa das letras da extensão', () => {
  test.each([
    ['LOGO.PNG', 'image/png'],
    ['fotos/Ferias.JPG', 'image/jpeg'],
    ['fotos/ferias.JpEg', 'image/jpeg'],
    ['anim.GIF', 'image/gif'],
    ['capa.WebP', 'image/webp'],
  ])('%s → %s', (filePath, mimeType) => {
    // Pegaria: captura de tela "Foto.PNG" (comum no Windows) não aparecer no .md por comparar a extensão sem normalizar.
    expect(imageMimeType(filePath)).toBe(mimeType)
  })

  test.each(['vetor.SVG', 'Vetor.Svg', 'vetor.SVGZ', 'app.EXE'])(
    '%s continua recusado',
    (filePath) => {
      // Pegaria: SVG em maiúscula escapando da recusa e sendo servido (pode levar script).
      expect(imageMimeType(filePath)).toBeNull()
    },
  )
})

describe('MAX_IMAGE_BYTES', () => {
  test('existe um limite positivo (a rota recusa imagem acima dele)', () => {
    // Pegaria: limite 0 ou indefinido, que recusaria toda imagem ou nenhuma.
    expect(MAX_IMAGE_BYTES).toBeGreaterThan(0)
    expect(Number.isFinite(MAX_IMAGE_BYTES)).toBe(true)
  })
})
