import type { ChangeBatch, FileChange } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { EMPTY_PLAN, mergePlans, planChanges, planResync, type LiveView } from './live-plan.ts'

/** Árvore carregada: `src`, `src/app.ts`, `src/lib`, `src/lib/a.ts`, `README.md`. */
const TREE = new Set(['src', 'src/app.ts', 'src/lib', 'src/lib/a.ts', 'README.md'])
/** Pastas já lidas: a raiz e `src`. `src/lib` e `docs` nunca foram abertas. */
const READ = ['', 'src']

function view(openPath: string | null, read: readonly string[] = READ): LiveView {
  const folders = new Set(read)
  return {
    openPath,
    inTree: (path) => TREE.has(path),
    isRead: (folder) => folders.has(folder),
  }
}

function batch(...changes: FileChange[]): ChangeBatch {
  return { changes }
}

describe('planChanges', () => {
  test('arquivo aberto modificado: relê, sem tocar na árvore', () => {
    // Pegaria: reler pasta à toa quando só o conteúdo mudou.
    expect(
      planChanges(batch({ path: 'src/app.ts', kind: 'modified' }), view('src/app.ts')),
    ).toEqual({ reloadFile: true, fileGone: false, reloadTree: false, reloadFolders: [] })
  })

  test('arquivo aberto criado (salvamento atômico): relê e não pede a pasta', () => {
    // Pegaria: salvamento atômico (apaga e cria) piscar a pasta; o arquivo já está na árvore.
    expect(planChanges(batch({ path: 'src/app.ts', kind: 'created' }), view('src/app.ts'))).toEqual(
      { reloadFile: true, fileGone: false, reloadTree: false, reloadFolders: [] },
    )
  })

  test('arquivo aberto apagado: avisa sem buscar e relê só a pasta pai dele', () => {
    // Pegaria: recarregar a raiz inteira (spec 005: "recarrega os filhos da pasta pai").
    expect(planChanges(batch({ path: 'src/app.ts', kind: 'deleted' }), view('src/app.ts'))).toEqual(
      { reloadFile: false, fileGone: true, reloadTree: false, reloadFolders: ['src'] },
    )
  })

  test('pasta acima do arquivo aberto apagada: avisa sem buscar e relê o pai da pasta', () => {
    expect(planChanges(batch({ path: 'src', kind: 'deleted' }), view('src/lib/a.ts'))).toEqual({
      reloadFile: false,
      fileGone: true,
      reloadTree: false,
      reloadFolders: [''],
    })
  })

  test('pasta com nome parecido apagada não afeta o arquivo aberto', () => {
    // Pegaria: comparar prefixo sem a barra (`src/li` não é pai de `src/lib/a.ts`).
    expect(planChanges(batch({ path: 'src/li', kind: 'deleted' }), view('src/lib/a.ts'))).toEqual(
      EMPTY_PLAN,
    )
  })

  test('o aviso do próprio arquivo vence o da pasta acima', () => {
    const plan = planChanges(
      batch({ path: 'src/lib', kind: 'deleted' }, { path: 'src/lib/a.ts', kind: 'created' }),
      view('src/lib/a.ts'),
    )
    expect(plan).toMatchObject({ reloadFile: true, fileGone: false })
  })

  test('apagado na raiz: relê a raiz (pai vazio)', () => {
    // Pegaria: pai de arquivo da raiz calculado errado (`''` virar `.` ou ficar de fora).
    expect(planChanges(batch({ path: 'README.md', kind: 'deleted' }), view('src/app.ts'))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: false,
      reloadFolders: [''],
    })
  })

  test('criado na raiz e fora da árvore: relê a raiz', () => {
    expect(planChanges(batch({ path: 'novo.md', kind: 'created' }), view(null))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: false,
      reloadFolders: [''],
    })
  })

  test('criado em subpasta já lida: relê só essa subpasta', () => {
    // Pegaria: o ao vivo reler a raiz (ou a árvore toda) por causa de um arquivo numa subpasta.
    expect(planChanges(batch({ path: 'src/novo.ts', kind: 'created' }), view(null))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: false,
      reloadFolders: ['src'],
    })
  })

  test('apagado em subpasta já lida: relê só essa subpasta', () => {
    expect(
      planChanges(batch({ path: 'src/lib/a.ts', kind: 'deleted' }), view(null, ['src/lib'])),
    ).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: false,
      reloadFolders: ['src/lib'],
    })
  })

  test('pasta pai nunca lida: o aviso é ignorado', () => {
    // Pegaria: pedir ao server uma pasta que a tela nem mostra (custo à toa, e cria leitura fantasma).
    expect(planChanges(batch({ path: 'docs/novo.md', kind: 'created' }), view(null))).toEqual(
      EMPTY_PLAN,
    )
    expect(planChanges(batch({ path: 'src/lib/b.ts', kind: 'created' }), view(null))).toEqual(
      EMPTY_PLAN,
    )
  })

  test('pasta pai não lida não impede a pasta lida do mesmo lote', () => {
    const plan = planChanges(
      batch({ path: 'docs/x.md', kind: 'created' }, { path: 'src/novo.ts', kind: 'created' }),
      view(null),
    )
    expect(plan.reloadFolders).toEqual(['src'])
  })

  test('apagado que não está na árvore: nada', () => {
    expect(planChanges(batch({ path: 'fora.md', kind: 'deleted' }), view(null))).toEqual(EMPTY_PLAN)
  })

  test('criado que já está na árvore: nada', () => {
    expect(planChanges(batch({ path: 'README.md', kind: 'created' }), view(null))).toEqual(
      EMPTY_PLAN,
    )
  })

  test('modificado de outro arquivo: nada', () => {
    expect(planChanges(batch({ path: 'README.md', kind: 'modified' }), view('src/app.ts'))).toEqual(
      EMPTY_PLAN,
    )
  })

  test('vários caminhos na mesma pasta: ela entra uma vez só', () => {
    // Pegaria: rajada de 50 arquivos criados virar 50 pedidos da mesma pasta.
    const plan = planChanges(
      batch(
        { path: 'src/a.ts', kind: 'created' },
        { path: 'src/b.ts', kind: 'created' },
        { path: 'src/app.ts', kind: 'deleted' },
      ),
      view(null),
    )
    expect(plan.reloadFolders).toEqual(['src'])
  })

  test('caminhos em pastas diferentes: cada pasta entra, sem ordem fixa', () => {
    const plan = planChanges(
      batch({ path: 'src/a.ts', kind: 'created' }, { path: 'raiz.ts', kind: 'created' }),
      view(null),
    )
    expect([...plan.reloadFolders].sort()).toEqual(['', 'src'])
  })

  test('sem arquivo aberto: nunca relê nem avisa apagado', () => {
    const plan = planChanges(
      batch({ path: 'src', kind: 'deleted' }, { path: 'src/app.ts', kind: 'modified' }),
      view(null),
    )
    expect(plan).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: false,
      reloadFolders: [''],
    })
  })

  test('um lote de avisos nunca pede a árvore inteira', () => {
    // Pegaria: o `reloadTree` voltar por engano (ele é só de resync e reconexão).
    const plan = planChanges(
      batch(
        { path: 'src', kind: 'deleted' },
        { path: 'novo.md', kind: 'created' },
        { path: 'src/app.ts', kind: 'deleted' },
      ),
      view('src/app.ts'),
    )
    expect(plan.reloadTree).toBe(false)
  })
})

describe('planResync', () => {
  test('refaz a árvore e relê o arquivo aberto; sem lista de pastas', () => {
    // Pegaria: resync reler a árvore e ainda as pastas (pedido em dobro).
    expect(planResync(view('src/app.ts'))).toEqual({
      reloadFile: true,
      fileGone: false,
      reloadTree: true,
      reloadFolders: [],
    })
  })

  test('sem arquivo aberto: só a árvore', () => {
    expect(planResync(view(null))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: true,
      reloadFolders: [],
    })
  })
})

describe('mergePlans', () => {
  const RELOAD = { ...EMPTY_PLAN, reloadFile: true }
  const GONE = { ...EMPTY_PLAN, fileGone: true, reloadFolders: ['src'] }
  const TREE_PLAN = { ...EMPTY_PLAN, reloadTree: true }

  test('a árvore vale se qualquer um pede', () => {
    expect(mergePlans(TREE_PLAN, EMPTY_PLAN).reloadTree).toBe(true)
    expect(mergePlans(EMPTY_PLAN, TREE_PLAN).reloadTree).toBe(true)
  })

  test('as pastas são a união, sem repetir', () => {
    // Pegaria: perder as pastas do plano antigo ao juntar, ou ler a mesma pasta duas vezes.
    const older = { ...EMPTY_PLAN, reloadFolders: ['src', ''] }
    const newer = { ...EMPTY_PLAN, reloadFolders: ['src', 'src/lib'] }
    expect([...mergePlans(older, newer).reloadFolders].sort()).toEqual(['', 'src', 'src/lib'])
  })

  test('uma árvore inteira e uma pasta no mesmo plano: as duas partes ficam', () => {
    // Pegaria: a janela oculta perder as pastas quando um resync chega no meio.
    const merged = mergePlans({ ...EMPTY_PLAN, reloadFolders: ['src'] }, TREE_PLAN)
    expect(merged.reloadTree).toBe(true)
    expect(merged.reloadFolders).toEqual(['src'])
  })

  test('apagado e depois recriado: relê, e a pasta continua marcada', () => {
    expect(mergePlans(GONE, RELOAD)).toEqual({
      reloadFile: true,
      fileGone: false,
      reloadTree: false,
      reloadFolders: ['src'],
    })
  })

  test('relido e depois apagado: apagado', () => {
    expect(mergePlans(RELOAD, GONE)).toEqual(GONE)
  })

  test('um plano mais novo que não fala do arquivo mantém o antigo', () => {
    expect(mergePlans(GONE, EMPTY_PLAN)).toEqual(GONE)
    expect(mergePlans(RELOAD, EMPTY_PLAN)).toEqual(RELOAD)
  })

  test('juntar com o vazio não muda nada', () => {
    expect(mergePlans(EMPTY_PLAN, EMPTY_PLAN)).toEqual(EMPTY_PLAN)
  })
})
