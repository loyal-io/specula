import { describe, expect, test } from 'vitest'
import { createChangeAccumulator, type HintedPath } from './change-accumulator.ts'

// Spec 001, "Rajadas e debounce": caminhos distintos por lote, até 500; passou, o lote vira um
// único `resync`. `rename` vence `change`.

function sortedPaths(paths: readonly HintedPath[]): HintedPath[] {
  return [...paths].sort((a, b) => a.path.localeCompare(b.path))
}

function addMany(acc: ReturnType<typeof createChangeAccumulator>, count: number): void {
  for (let index = 0; index < count; index++) acc.add(`dir/arquivo-${String(index)}.ts`, 'change')
}

describe('estado inicial e take', () => {
  // Pegaria: o timer disparar um lote vazio (aviso à toa) por achar que há algo pendente.
  test('vazio: nada pendente e take devolve lote vazio sem estouro', () => {
    const acc = createChangeAccumulator()
    expect(acc.pending).toBe(false)
    expect(acc.size).toBe(0)
    expect(acc.take()).toEqual({ overflowed: false, paths: [] })
  })

  // Pegaria: lote repetido (caminhos antigos reaparecendo no lote seguinte).
  test('take devolve os caminhos e zera o acumulador', () => {
    const acc = createChangeAccumulator()
    acc.add('a.ts', 'change')
    acc.add('b.ts', 'rename')
    expect(acc.pending).toBe(true)
    expect(acc.size).toBe(2)

    expect(sortedPaths(acc.take().paths)).toEqual([
      { path: 'a.ts', hint: 'change' },
      { path: 'b.ts', hint: 'rename' },
    ])
    expect(acc.pending).toBe(false)
    expect(acc.size).toBe(0)
    expect(acc.take()).toEqual({ overflowed: false, paths: [] })
  })

  // Pegaria: nomes que são propriedades de Object (guardar em `{}` em vez de Map).
  test.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'aceita o nome de arquivo %s',
    (name) => {
      const acc = createChangeAccumulator()
      acc.add(name, 'change')
      acc.add(name, 'change')
      expect(acc.size).toBe(1)
      expect(acc.take().paths).toEqual([{ path: name, hint: 'change' }])
    },
  )
})

describe('deduplicação e dica', () => {
  // Pegaria: o mesmo arquivo salvo 1000 vezes contar 1000 vezes e estourar o lote (ou virar 1000 avisos).
  test('mesmo caminho várias vezes vale um só e não estoura', () => {
    const acc = createChangeAccumulator()
    for (let index = 0; index < 5_000; index++) acc.add('src/a.ts', 'change')
    expect(acc.size).toBe(1)
    expect(acc.take()).toEqual({
      overflowed: false,
      paths: [{ path: 'src/a.ts', hint: 'change' }],
    })
  })

  // Pegaria: arquivo criado e depois alterado no mesmo lote perder o `created` (aviso errado: modified).
  test.each([
    [['change', 'rename'], 'rename'],
    [['rename', 'change'], 'rename'],
    [['rename', 'rename'], 'rename'],
    [['change', 'change'], 'change'],
    [['change', 'change', 'rename', 'change'], 'rename'],
  ] as const)('eventos %j no mesmo caminho dão dica %s', (hints, expected) => {
    const acc = createChangeAccumulator()
    for (const hint of hints) acc.add('a.ts', hint)
    expect(acc.take().paths).toEqual([{ path: 'a.ts', hint: expected }])
  })

  // Pegaria: dica de um caminho vazar para outro.
  test('dicas são por caminho', () => {
    const acc = createChangeAccumulator()
    acc.add('a.ts', 'rename')
    acc.add('b.ts', 'change')
    expect(sortedPaths(acc.take().paths)).toEqual([
      { path: 'a.ts', hint: 'rename' },
      { path: 'b.ts', hint: 'change' },
    ])
  })

  // Pegaria: caminhos que só diferem na caixa ou na barra serem fundidos por engano.
  test('caminhos diferentes ficam separados', () => {
    const acc = createChangeAccumulator()
    acc.add('a.ts', 'change')
    acc.add('A.ts', 'change')
    acc.add('src/a.ts', 'change')
    expect(acc.size).toBe(3)
  })
})

describe('teto de 500 caminhos', () => {
  // Pegaria: erro de uma unidade no teto (estourar com 500, ou deixar passar 501).
  test('500 caminhos distintos ainda formam um lote normal', () => {
    const acc = createChangeAccumulator()
    addMany(acc, 500)
    expect(acc.size).toBe(500)
    const batch = acc.take()
    expect(batch.overflowed).toBe(false)
    expect(batch.paths).toHaveLength(500)
  })

  // Pegaria: mandar 501+ caminhos num lote só (tela e server sobrecarregados) em vez de um `resync`.
  test('o 501º caminho distinto vira um único estouro, sem caminhos', () => {
    const acc = createChangeAccumulator()
    addMany(acc, 501)
    expect(acc.pending).toBe(true)
    expect(acc.take()).toEqual({ overflowed: true, paths: [] })
  })

  // Pegaria: a memória do lote crescer sem limite numa rajada de 10 000 arquivos.
  test('depois do estouro nada é guardado, por maior que seja a rajada', () => {
    const acc = createChangeAccumulator()
    addMany(acc, 10_000)
    expect(acc.size).toBe(0)
    expect(acc.pending).toBe(true)
    expect(acc.take()).toEqual({ overflowed: true, paths: [] })
  })

  // Pegaria: estouro "grudar" e todo lote seguinte virar resync para sempre (ou nunca zerar).
  test('o estouro vale para um lote só; o seguinte volta ao normal', () => {
    const acc = createChangeAccumulator()
    addMany(acc, 600)
    acc.take()
    expect(acc.pending).toBe(false)
    expect(acc.size).toBe(0)

    acc.add('novo.ts', 'rename')
    expect(acc.take()).toEqual({
      overflowed: false,
      paths: [{ path: 'novo.ts', hint: 'rename' }],
    })
  })

  // Pegaria: os caminhos guardados antes do estouro vazarem no lote do resync.
  test('o estouro não leva os caminhos que já estavam guardados', () => {
    const acc = createChangeAccumulator()
    acc.add('antes.ts', 'rename')
    addMany(acc, 600)
    expect(acc.take().paths).toEqual([])
  })

  // Pegaria: repetir caminho já conhecido (inclusive trocando a dica) contar como novo e estourar.
  test('repetir caminhos com o lote cheio não estoura', () => {
    const acc = createChangeAccumulator()
    addMany(acc, 500)
    acc.add('dir/arquivo-0.ts', 'change')
    acc.add('dir/arquivo-1.ts', 'rename')
    expect(acc.size).toBe(500)
    const batch = acc.take()
    expect(batch.overflowed).toBe(false)
    expect(batch.paths).toHaveLength(500)
  })

  // Pegaria: limite fixo ignorando o argumento (teste de unidade rápido sem criar 500 caminhos).
  test('aceita um teto menor', () => {
    const acc = createChangeAccumulator(3)
    for (const name of ['a', 'b', 'c']) acc.add(name, 'change')
    expect(acc.pending).toBe(true)
    acc.add('d', 'change')
    expect(acc.take()).toEqual({ overflowed: true, paths: [] })
  })
})

describe('pending', () => {
  // Pegaria: o servidor achar que não há nada a enviar quando só houve estouro (resync perdido).
  test('estouro conta como pendente mesmo com size 0', () => {
    const acc = createChangeAccumulator(1)
    acc.add('a', 'change')
    acc.add('b', 'change')
    expect(acc.size).toBe(0)
    expect(acc.pending).toBe(true)
  })

  test('pendente só com caminhos guardados e falso de novo depois do take', () => {
    const acc = createChangeAccumulator()
    expect(acc.pending).toBe(false)
    acc.add('a.ts', 'change')
    expect(acc.pending).toBe(true)
    acc.take()
    expect(acc.pending).toBe(false)
  })
})
