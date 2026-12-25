import { describe, expect, test } from 'vitest'
import { IGNORED_DIRECTORIES } from '#files/types.ts'
import { parseLiveEvent } from './live-event.ts'
import type { FileChange } from './types.ts'

// Spec 001, "Ao vivo", seção "Contrato": dado fora do formato vira `null`, nunca exceção.

function changesData(changes: unknown): string {
  return JSON.stringify({ changes })
}

// Objeto parcial: campo não informado não vai no JSON; `undefined` explícito também some do JSON.
function parsedChanges(item: { path?: unknown; kind?: unknown }): unknown {
  return parseLiveEvent('changes', changesData([item]))
}

describe('parseLiveEvent: eventos sem carga', () => {
  test.each(['ready', 'resync'])('%s com {} vira o evento', (name) => {
    expect(parseLiveEvent(name, '{}')).toEqual({ name })
  })

  // Pegaria: aceitar qualquer JSON (null, lista, número) como evento válido e a tela agir sobre lixo.
  test.each(['null', '[]', '42', '"ready"', 'true'])(
    'data que não é objeto JSON (%s) vira null',
    (data) => {
      expect(parseLiveEvent('ready', data)).toBeNull()
      expect(parseLiveEvent('resync', data)).toBeNull()
      expect(parseLiveEvent('changes', data)).toBeNull()
      expect(parseLiveEvent('failure', data)).toBeNull()
    },
  )

  // Pegaria: JSON.parse lançando dentro do handler do EventSource e derrubando a tela.
  test.each(['', '{', '{"a":', 'undefined', '{} {}', "{'a':1}", '\u0000'])(
    'JSON quebrado (%j) vira null, sem exceção',
    (data) => {
      expect(parseLiveEvent('ready', data)).toBeNull()
      expect(parseLiveEvent('changes', data)).toBeNull()
    },
  )

  // Pegaria: aninhamento absurdo estourando a pilha e escapando como exceção.
  test('JSON com aninhamento gigante não lança', () => {
    const data = '['.repeat(200_000)
    expect(() => parseLiveEvent('changes', data)).not.toThrow()
    expect(parseLiveEvent('changes', data)).toBeNull()
  })

  // Pegaria: nome de evento inventado (ou herdado de Object.prototype) tratado como válido.
  test.each([
    '',
    'READY',
    'Ready',
    ' ready',
    'ready ',
    'change',
    'toString',
    'constructor',
    '__proto__',
  ])('nome desconhecido (%j) vira null', (name) => {
    expect(parseLiveEvent(name, '{}')).toBeNull()
  })
})

describe('parseLiveEvent: changes', () => {
  // Pegaria: perder um aviso, trocar a ordem ou o tipo no caminho (estado final por caminho).
  test('lote válido mantém caminho e tipo de cada mudança', () => {
    const data = changesData([
      { path: 'src/a.ts', kind: 'created' },
      { path: 'README.md', kind: 'modified' },
      { path: 'old/b.ts', kind: 'deleted' },
    ])
    expect(parseLiveEvent('changes', data)).toStrictEqual({
      name: 'changes',
      batch: {
        changes: [
          { path: 'src/a.ts', kind: 'created' },
          { path: 'README.md', kind: 'modified' },
          { path: 'old/b.ts', kind: 'deleted' },
        ],
      },
    })
  })

  // Pegaria: `changes` ausente/de outro tipo virando lote vazio e a tela achando que nada mudou.
  test.each([undefined, null, {}, 'a.ts', 7])('changes que não é lista (%j) vira null', (value) => {
    expect(parseLiveEvent('changes', JSON.stringify({ changes: value }))).toBeNull()
  })

  test('objeto sem a chave changes vira null', () => {
    expect(parseLiveEvent('changes', '{}')).toBeNull()
  })

  // Pegaria: o campo `changedFromCommit` (saiu do contrato, volta só no passo 8) vazar para a tela
  // ou campos extras do server atravessarem a validação.
  test('só path e kind passam; campos extras, inclusive changedFromCommit, são descartados', () => {
    const data = changesData([
      { path: 'a.ts', kind: 'modified', changedFromCommit: true, secret: 'x' },
    ])
    expect(parseLiveEvent('changes', data)).toStrictEqual({
      name: 'changes',
      batch: { changes: [{ path: 'a.ts', kind: 'modified' }] },
    })
  })

  // Pegaria: `changedFromCommit` voltar ao tipo antes do passo 8 (type-check falha se voltar).
  test('changedFromCommit saiu do tipo FileChange', () => {
    type HasKey = 'changedFromCommit' extends keyof FileChange ? true : false
    const present: HasKey = false
    expect(present).toBe(false)
  })

  // Pegaria: um item ruim ser ignorado em silêncio, deixando passar um lote pela metade.
  test('um item inválido invalida o lote inteiro', () => {
    const data = changesData([
      { path: 'ok.ts', kind: 'created' },
      { path: '../fora.ts', kind: 'created' },
    ])
    expect(parseLiveEvent('changes', data)).toBeNull()
  })

  test.each([null, 'a.ts', 5, [], [['a.ts', 'created']]])(
    'item que não é objeto (%j) vira null',
    (item) => {
      expect(parseLiveEvent('changes', changesData([item]))).toBeNull()
    },
  )

  // Pegaria: aceitar tipo de mudança fora de created/modified/deleted (ex.: 'renamed', caixa diferente).
  test.each(['renamed', 'CREATED', 'Modified', '', ' deleted', 1, null, undefined, ['created']])(
    'kind inválido (%j) vira null',
    (kind) => {
      expect(parsedChanges({ path: 'a.ts', kind })).toBeNull()
    },
  )

  test('item sem path ou sem kind vira null', () => {
    expect(parseLiveEvent('changes', changesData([{ kind: 'created' }]))).toBeNull()
    expect(parseLiveEvent('changes', changesData([{ path: 'a.ts' }]))).toBeNull()
  })

  test.each([42, null, ['a.ts'], { toString: 'a' }])(
    'path que não é texto (%j) vira null',
    (path) => {
      expect(parsedChanges({ path, kind: 'modified' })).toBeNull()
    },
  )

  // Pegaria: a tela receber caminho absoluto, com .., de unidade do Windows ou com barra invertida
  // (leitura fora da pasta / caminho que não casa com a árvore).
  test.each([
    ['vazio', ''],
    ['absoluto', '/etc/passwd'],
    ['unidade maiúscula', 'C:/Users/x'],
    ['unidade minúscula', 'c:/x'],
    ['unidade sem barra', 'C:x'],
    ['UNC', '//servidor/pasta'],
    ['só ..', '..'],
    ['.. no começo', '../fora.ts'],
    ['.. no meio', 'a/../b.ts'],
    ['.. no fim', 'a/..'],
    ['barra invertida', 'src\\a.ts'],
    ['barra invertida com ..', '..\\a.ts'],
    ['pedaço vazio', 'a//b.ts'],
    ['barra no fim', 'src/'],
    ['ponto no começo', './a.ts'],
    ['ponto no meio', 'a/./b.ts'],
    ['caractere nulo', 'a\u0000.ts'],
    ['grande demais', `${'a'.repeat(1024)}x`],
  ])('caminho inseguro (%s) vira null', (_label, path) => {
    expect(parsedChanges({ path, kind: 'modified' })).toBeNull()
  })

  // Pegaria: filtro rígido demais barrando nomes legítimos que só PARECEM suspeitos.
  test.each([
    'src/a.ts',
    '.env',
    '.github/workflows/ci.yml',
    'a..b',
    '..a',
    'a..',
    '...',
    'dir com espaço/arquivo ç.md',
    'a'.repeat(1024),
  ])('caminho legítimo (%j) passa', (path) => {
    expect(parsedChanges({ path, kind: 'modified' })).toStrictEqual({
      name: 'changes',
      batch: { changes: [{ path, kind: 'modified' }] },
    })
  })

  // Spec 005: nenhuma pasta é escondida, então pasta de dependência ou build ABERTA na tela avisa.
  // Pegaria: a tela descartando o lote INTEIRO (em silêncio) porque um caminho passa por
  // `node_modules`, `.git` ou `dist` (o filtro antigo da lista de ignorados voltando).
  test.each([
    'node_modules/vue/index.js',
    'packages/x/node_modules/p/a.js',
    '.git/HEAD',
    'src/.git/config',
    'dist/app.js',
    '.nuxt/a',
    '.output/server/index.mjs',
    ...IGNORED_DIRECTORIES,
  ])('caminho dentro de pasta de dependência ou build (%j) passa', (path) => {
    expect(parsedChanges({ path, kind: 'modified' })).toStrictEqual({
      name: 'changes',
      batch: { changes: [{ path, kind: 'modified' }] },
    })
  })

  test('um lote com node_modules e arquivo comum chega inteiro', () => {
    const data = changesData([
      { path: 'node_modules/p/a.js', kind: 'created' },
      { path: 'src/a.ts', kind: 'modified' },
    ])
    expect(parseLiveEvent('changes', data)).toStrictEqual({
      name: 'changes',
      batch: {
        changes: [
          { path: 'node_modules/p/a.js', kind: 'created' },
          { path: 'src/a.ts', kind: 'modified' },
        ],
      },
    })
  })

  // Pegaria: contaminação de protótipo via chave __proto__ no JSON vindo de fora.
  test('chave __proto__ no JSON não fornece changes por herança', () => {
    const data = '{"__proto__":{"changes":[{"path":"a.ts","kind":"created"}]}}'
    expect(parseLiveEvent('changes', data)).toBeNull()
    const clean: Record<string, unknown> = {}
    expect(clean.changes).toBeUndefined()
  })
})

describe('parseLiveEvent: failure', () => {
  // Pegaria: a tela não reconhecer a falha do watcher (código novo fora da lista de válidos).
  test('watch_failed vira falha com o código', () => {
    expect(parseLiveEvent('failure', '{"error":{"code":"watch_failed"}}')).toStrictEqual({
      name: 'failure',
      error: { error: { code: 'watch_failed' } },
    })
  })

  // Pegaria: o texto de erro do server (mensagem interna, caminho) chegar à tela; só o código viaja.
  test('só o código atravessa; mensagem e campos extras são descartados', () => {
    const data =
      '{"error":{"code":"watch_failed","message":"EPERM C:\\\\Users\\\\x","stack":"..."}}'
    expect(parseLiveEvent('failure', data)).toStrictEqual({
      name: 'failure',
      error: { error: { code: 'watch_failed' } },
    })
  })

  // Pegaria: aceitar código inexistente ou herdado do protótipo (`toString`) como erro válido.
  test.each([
    'inventado',
    'toString',
    'constructor',
    '__proto__',
    '',
    'WATCH_FAILED',
    5,
    null,
    ['watch_failed'],
  ])('código inválido (%j) vira null', (code) => {
    expect(parseLiveEvent('failure', JSON.stringify({ error: { code } }))).toBeNull()
  })

  test.each([
    {},
    { error: null },
    { error: 'watch_failed' },
    { error: [] },
    { code: 'watch_failed' },
    { error: {} },
  ])('corpo fora do formato (%j) vira null', (body) => {
    expect(parseLiveEvent('failure', JSON.stringify(body))).toBeNull()
  })
})
