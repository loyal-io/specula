import type { ChangeBatch, FileChange } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { EMPTY_PLAN, mergePlans, planChanges, planResync, type LiveView } from './live-plan.ts'

/** Árvore carregada: `src`, `src/app.ts`, `src/lib`, `src/lib/a.ts`, `README.md`. */
const TREE = new Set(['src', 'src/app.ts', 'src/lib', 'src/lib/a.ts', 'README.md'])

function view(openPath: string | null): LiveView {
  return { openPath, inTree: (path) => TREE.has(path) }
}

function batch(...changes: FileChange[]): ChangeBatch {
  return { changes }
}

describe('planChanges', () => {
  test('arquivo aberto modificado: relê', () => {
    expect(
      planChanges(batch({ path: 'src/app.ts', kind: 'modified' }), view('src/app.ts')),
    ).toEqual({
      reloadFile: true,
      fileGone: false,
      reloadTree: false,
    })
  })

  test('arquivo aberto criado (salvamento atômico): relê', () => {
    expect(
      planChanges(batch({ path: 'src/app.ts', kind: 'created' }), view('src/app.ts')),
    ).toMatchObject({
      reloadFile: true,
      fileGone: false,
    })
  })

  test('arquivo aberto apagado: avisa sem buscar e refaz a árvore', () => {
    expect(planChanges(batch({ path: 'src/app.ts', kind: 'deleted' }), view('src/app.ts'))).toEqual(
      {
        reloadFile: false,
        fileGone: true,
        reloadTree: true,
      },
    )
  })

  test('pasta acima do arquivo aberto apagada: avisa sem buscar', () => {
    expect(planChanges(batch({ path: 'src', kind: 'deleted' }), view('src/lib/a.ts'))).toEqual({
      reloadFile: false,
      fileGone: true,
      reloadTree: true,
    })
  })

  test('pasta com nome parecido apagada não afeta o arquivo aberto', () => {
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

  test('apagado que está na árvore: refaz a árvore', () => {
    expect(planChanges(batch({ path: 'README.md', kind: 'deleted' }), view('src/app.ts'))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: true,
    })
  })

  test('apagado que não está na árvore: nada', () => {
    expect(planChanges(batch({ path: 'fora.md', kind: 'deleted' }), view(null))).toEqual(EMPTY_PLAN)
  })

  test('criado que não está na árvore: refaz a árvore', () => {
    expect(planChanges(batch({ path: 'src/novo.ts', kind: 'created' }), view(null))).toEqual({
      reloadFile: false,
      fileGone: false,
      reloadTree: true,
    })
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

  test('sem arquivo aberto: nunca relê nem avisa apagado', () => {
    const plan = planChanges(
      batch({ path: 'src', kind: 'deleted' }, { path: 'src/app.ts', kind: 'modified' }),
      view(null),
    )
    expect(plan).toEqual({ reloadFile: false, fileGone: false, reloadTree: true })
  })
})

describe('planResync', () => {
  test('refaz a árvore e relê o arquivo aberto', () => {
    expect(planResync(view('src/app.ts'))).toEqual({
      reloadFile: true,
      fileGone: false,
      reloadTree: true,
    })
  })

  test('sem arquivo aberto: só a árvore', () => {
    expect(planResync(view(null))).toEqual({ reloadFile: false, fileGone: false, reloadTree: true })
  })
})

describe('mergePlans', () => {
  const RELOAD = { reloadFile: true, fileGone: false, reloadTree: false }
  const GONE = { reloadFile: false, fileGone: true, reloadTree: true }

  test('a árvore vale se qualquer um pede', () => {
    expect(mergePlans(GONE, EMPTY_PLAN).reloadTree).toBe(true)
    expect(mergePlans(EMPTY_PLAN, GONE).reloadTree).toBe(true)
  })

  test('apagado e depois recriado: relê', () => {
    expect(mergePlans(GONE, RELOAD)).toEqual({
      reloadFile: true,
      fileGone: false,
      reloadTree: true,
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
