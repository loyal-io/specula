import { describe, expect, test } from 'vitest'
import { ancestorsOf } from './tree.ts'

describe('ancestorsOf', () => {
  test('lista as pastas da mais externa para a mais interna, sem o arquivo', () => {
    // Pegaria: ordem invertida, ou incluir o próprio arquivo na lista.
    expect(ancestorsOf('src/lib/a.ts')).toEqual(['src', 'src/lib'])
  })

  test('cada item é o caminho completo, não só o nome da pasta', () => {
    // Pegaria: devolver ['src', 'lib'] (nomes soltos) que não casam com `path` dos nós da árvore.
    expect(ancestorsOf('a/b/c/d.md')).toEqual(['a', 'a/b', 'a/b/c'])
  })

  test('arquivo na raiz não tem ancestrais', () => {
    // Pegaria: devolver [''] ou a própria raiz para um arquivo solto.
    expect(ancestorsOf('README.md')).toEqual([])
  })

  test('caminho vazio (a raiz) não tem ancestrais', () => {
    // Pegaria: devolver [''] para a raiz.
    expect(ancestorsOf('')).toEqual([])
  })

  test('um nível', () => {
    // Pegaria: erro de "off by one" que perde a pasta única.
    expect(ancestorsOf('src/a.ts')).toEqual(['src'])
  })

  test('pasta com ponto no nome é mantida', () => {
    // Pegaria: tratar ".github" ou "v1.2" como arquivo e cortar errado.
    expect(ancestorsOf('.github/workflows/ci.yml')).toEqual(['.github', '.github/workflows'])
  })

  test('chamadas repetidas devolvem listas independentes', () => {
    // Pegaria: reaproveitar um array compartilhado que uma chamada altera para a outra.
    const first = ancestorsOf('a/b/c.ts')
    first.push('x')
    expect(ancestorsOf('a/b/c.ts')).toEqual(['a', 'a/b'])
  })
})
