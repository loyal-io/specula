import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { MAX_CHILDREN } from '@specula/shared'
import { buildChildren, describeFolder, type Entry } from './tree.ts'

function file(path: string): Entry {
  return { path, kind: 'file' }
}

function dir(path: string): Entry {
  return { path, kind: 'directory' }
}

describe('describeFolder', () => {
  const onWindows = process.platform === 'win32'

  // Pegaria: rodapé mostrando o caminho inteiro (ou nada) no lugar do último trecho.
  test.skipIf(onWindows)('nome é o último trecho; caminho é o absoluto', () => {
    expect(describeFolder('/home/ana/projeto')).toEqual({
      name: 'projeto',
      path: '/home/ana/projeto',
    })
  })

  test.runIf(onWindows)('nome é o último trecho; caminho é o absoluto', () => {
    expect(describeFolder('C:\\Projetos\\app')).toEqual({
      name: 'app',
      path: 'C:\\Projetos\\app',
    })
  })

  // Pegaria: nome vazio quando o usuário escolhe uma pasta digitando a barra final.
  test('barra no fim do caminho não deixa o nome vazio', () => {
    const withSlash = describeFolder(path.resolve('projetos', 'app') + path.sep)
    expect(withSlash.name).toBe('app')
    expect(withSlash.path).toBe(path.resolve('projetos', 'app'))
  })

  // Pegaria: nome vazio (rodapé em branco) ao abrir o Specula na raiz do disco (`C:\` ou `/`).
  test('na raiz do disco, o nome é o próprio caminho', () => {
    const diskRoot = path.parse(process.cwd()).root
    expect(describeFolder(diskRoot)).toEqual({ name: diskRoot, path: diskRoot })
  })

  // Pegaria: caminho relativo exibido no rodapé; a spec manda o absoluto.
  test('caminho relativo vira absoluto', () => {
    const info = describeFolder('projeto')
    expect(path.isAbsolute(info.path)).toBe(true)
    expect(info.name).toBe('projeto')
  })
})

describe('buildChildren', () => {
  // Pegaria: pasta filha vir com `children: []`, e a tela achar que está vazia sem ter lido.
  test('pasta filha vem não lida: loaded false e sem children', () => {
    const level = buildChildren('', [dir('src')])
    expect(level.children).toEqual([
      { kind: 'directory', name: 'src', path: 'src', changed: false, loaded: false },
    ])
    expect(level.children[0] && 'children' in level.children[0]).toBe(false)
  })

  // Pegaria: arquivo antes de pasta, ou ordem por maiúscula/minúscula e "10" antes de "2".
  test('pastas primeiro; cada grupo em ordem alfabética, sem diferenciar maiúscula, com números', () => {
    const level = buildChildren('a', [
      file('a/b10.ts'),
      file('a/B2.ts'),
      dir('a/zeta'),
      dir('a/Alfa'),
      file('a/A.ts'),
    ])
    expect(level.children.map((node) => node.name)).toEqual([
      'Alfa',
      'zeta',
      'A.ts',
      'B2.ts',
      'b10.ts',
    ])
  })

  // Pegaria: filho com nome de caminho inteiro, ou `path` da pasta pedida perdido.
  test('o nome é o último trecho, o caminho fica inteiro e a pasta pedida volta junto', () => {
    const level = buildChildren('src/lib', [file('src/lib/util.ts')])
    expect(level.path).toBe('src/lib')
    expect(level.children).toEqual([
      { kind: 'file', name: 'util.ts', path: 'src/lib/util.ts', changed: false },
    ])
  })

  // Pegaria: pasta vazia virar erro, ou `truncated` aparecer sem necessidade.
  test('pasta sem filhos: lista vazia e sem truncated', () => {
    expect(buildChildren('docs', [])).toEqual({ path: 'docs', children: [], truncated: null })
  })

  // Pegaria: a trava errar por um: cortar o último que cabe, ou deixar passar o primeiro a mais.
  test('exatamente MAX_CHILDREN filhos: vêm todos, sem truncated', () => {
    const entries = Array.from({ length: MAX_CHILDREN }, (_, i) => file(`f${String(i)}.txt`))
    const level = buildChildren('', entries)
    expect(level.children).toHaveLength(MAX_CHILDREN)
    expect(level.truncated).toBeNull()
  })

  test('um filho a mais que a trava: vêm os primeiros e truncated diz o total', () => {
    const entries = Array.from({ length: MAX_CHILDREN + 1 }, (_, i) => file(`f${String(i)}.txt`))
    const level = buildChildren('', entries)
    expect(level.children).toHaveLength(MAX_CHILDREN)
    expect(level.truncated).toEqual({ total: MAX_CHILDREN + 1 })
  })

  // Pegaria: cortar antes de ordenar, e a pasta (que vem primeiro) ficar de fora do corte.
  test('o corte vem depois da ordem: a pasta que chegou por último continua dentro', () => {
    const entries = [
      ...Array.from({ length: MAX_CHILDREN }, (_, i) => file(`f${String(i)}.txt`)),
      dir('zzz'),
    ]
    const level = buildChildren('', entries)
    expect(level.children[0]?.name).toBe('zzz')
    expect(level.truncated).toEqual({ total: MAX_CHILDREN + 1 })
  })

  // Pegaria: voltar ao palpite antigo (5.000), que escondia arquivo de pasta comum.
  test('uma pasta de 13.000 filhos (a do `target`) não é cortada', () => {
    const entries = Array.from({ length: 13_000 }, (_, i) => file(`f${String(i)}.txt`))
    expect(buildChildren('', entries).truncated).toBeNull()
  })
})
