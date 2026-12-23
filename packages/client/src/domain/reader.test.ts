import type { ErrorCode, FileContent } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { canRetry, readerView } from './reader.ts'

function content(path: string, text: string): FileContent {
  return { path, text, size: text.length }
}

describe('readerView: sem arquivo', () => {
  test('nada aberto e sem erro: none', () => {
    // Pegaria: tela mostrando "vazio" ou aviso antes de o usuário abrir qualquer arquivo.
    expect(readerView({ file: null, error: null, mode: 'rendered' })).toEqual({ kind: 'none' })
  })
})

describe('readerView: erro vale mais que o arquivo', () => {
  test('erro com arquivo anterior ainda carregado mostra o aviso, não o conteúdo antigo', () => {
    // Pegaria: erro ao abrir B mostrando o texto de A (arquivo antigo mantido em memória).
    const view = readerView({
      file: content('a.ts', 'const a = 1'),
      error: 'not_found',
      mode: 'rendered',
    })
    expect(view).toEqual({ kind: 'notice', reason: 'error', code: 'not_found' })
  })

  test('erro com arquivo vazio carregado ainda é aviso, não "vazio"', () => {
    // Pegaria: checar texto vazio antes do erro.
    const view = readerView({ file: content('a.ts', ''), error: 'git_failed', mode: 'source' })
    expect(view).toMatchObject({ kind: 'notice', code: 'git_failed' })
  })

  test('file_too_large vira too-large e guarda o código', () => {
    // Pegaria: arquivo acima de 1 MB caindo no aviso genérico de erro.
    expect(readerView({ file: null, error: 'file_too_large', mode: 'rendered' })).toEqual({
      kind: 'notice',
      reason: 'too-large',
      code: 'file_too_large',
    })
  })

  test('binary_file vira binary', () => {
    // Pegaria: binário mostrado como erro genérico.
    expect(readerView({ file: null, error: 'binary_file', mode: 'rendered' })).toEqual({
      kind: 'notice',
      reason: 'binary',
      code: 'binary_file',
    })
  })

  test('unsupported_image_type mostra o aviso de binário (decisão 6) e mantém o código', () => {
    // Pegaria: imagem aberta pela árvore virar "erro" ou prometer suporte futuro.
    expect(readerView({ file: null, error: 'unsupported_image_type', mode: 'rendered' })).toEqual({
      kind: 'notice',
      reason: 'binary',
      code: 'unsupported_image_type',
    })
  })

  test.each<ErrorCode>([
    'not_found',
    'not_a_file',
    'path_outside_root',
    'connection_lost',
    'unknown',
  ])('%s vira aviso de erro com o mesmo código', (code) => {
    // Pegaria: código de erro perdido ou trocado ao montar o aviso (a mensagem sai do código).
    expect(readerView({ file: null, error: code, mode: 'rendered' })).toEqual({
      kind: 'notice',
      reason: 'error',
      code,
    })
  })
})

describe('canRetry', () => {
  test.each<ErrorCode>(['connection_lost', 'unknown'])('%s: vale tentar de novo', (code) => {
    expect(canRetry(code)).toBe(true)
  })

  test.each<ErrorCode>([
    'not_found',
    'not_a_file',
    'path_outside_root',
    'file_too_large',
    'binary_file',
    'unsupported_image_type',
  ])('%s: ler de novo daria o mesmo', (code) => {
    // Pegaria: botão "Tentar novamente" que nunca resolve.
    expect(canRetry(code)).toBe(false)
  })
})

describe('readerView: arquivo vazio', () => {
  test('texto vazio de qualquer tipo é "vazio"', () => {
    // Pegaria: arquivo de 0 bytes mostrando tela em branco sem aviso.
    expect(readerView({ file: content('a.ts', ''), error: null, mode: 'rendered' })).toEqual({
      kind: 'empty',
    })
  })

  test('.md vazio também é "vazio", nos dois modos', () => {
    // Pegaria: .md vazio tentando renderizar markdown (ou código) de nada.
    expect(readerView({ file: content('a.md', ''), error: null, mode: 'rendered' }).kind).toBe(
      'empty',
    )
    expect(readerView({ file: content('a.md', ''), error: null, mode: 'source' }).kind).toBe(
      'empty',
    )
  })

  test('só espaços não é vazio', () => {
    // Pegaria: usar trim() e esconder um arquivo que tem conteúdo (espaços, quebras de linha).
    expect(readerView({ file: content('a.txt', '\n'), error: null, mode: 'rendered' })).toEqual({
      kind: 'code',
      path: 'a.txt',
      text: '\n',
    })
  })
})

describe('readerView: markdown ou código', () => {
  test('.md no modo rendered é markdown, com caminho e texto', () => {
    // Pegaria: .md aparecendo como código no modo renderizado.
    expect(
      readerView({ file: content('docs/a.md', '# Oi'), error: null, mode: 'rendered' }),
    ).toEqual({ kind: 'markdown', path: 'docs/a.md', text: '# Oi' })
  })

  test('.md no modo source vira code', () => {
    // Pegaria: o modo Código ser ignorado e o .md continuar renderizado.
    expect(readerView({ file: content('a.md', '# Oi'), error: null, mode: 'source' })).toEqual({
      kind: 'code',
      path: 'a.md',
      text: '# Oi',
    })
  })

  test('extensão maiúscula .MD é markdown', () => {
    // Pegaria: README.MD tratado como código por comparar a extensão sem normalizar.
    expect(
      readerView({ file: content('README.MD', '# Oi'), error: null, mode: 'rendered' }).kind,
    ).toBe('markdown')
  })

  test.each(['a.mdx', 'a.html', 'a.ipynb', 'a.markdown', 'md', 'a.md.bak'])(
    '%s no modo rendered é code (só .md renderiza)',
    (path) => {
      // Pegaria: renderizar .mdx/.html (HTML cru) ou arquivo que só termina parecido com "md".
      expect(readerView({ file: content(path, 'x'), error: null, mode: 'rendered' }).kind).toBe(
        'code',
      )
    },
  )

  test('código comum e arquivo sem extensão são code nos dois modos', () => {
    // Pegaria: arquivo sem extensão (Makefile) quebrando ou sumindo; modo mexendo em não-.md.
    for (const mode of ['rendered', 'source'] as const) {
      expect(readerView({ file: content('Makefile', 'all:'), error: null, mode })).toEqual({
        kind: 'code',
        path: 'Makefile',
        text: 'all:',
      })
      expect(readerView({ file: content('src/a.ts', 'x'), error: null, mode }).kind).toBe('code')
    }
  })
})
