// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest'
import { effectScope } from 'vue'
import { useCopyAll } from './use-copy-all.ts'

// Spec 002, "Cópia", nível 1. O jsdom não tem `ClipboardEvent`: o `copy` é um `Event` com um
// `clipboardData` falso que guarda o que a tela entregou.

const TEXT = 'linha 1\r\nlinha 2\r\nlinha 3\r\n'

/** Escopos abertos: cada teste fecha os seus, senão os ouvintes passam para o próximo. */
const scopes: ReturnType<typeof effectScope>[] = []

function setup(withText: boolean | (() => string | null) = true) {
  const tree = document.createElement('button')
  const root = document.createElement('div')
  root.append(document.createElement('div'))
  const field = document.createElement('input')
  document.body.append(tree, root, field)
  const scope = effectScope()
  scopes.push(scope)
  scope.run(() => {
    const text = withText === true ? () => TEXT : withText
    useCopyAll(text === false ? { root: () => root } : { root: () => root, text })
  })
  return { tree, root, field, scope }
}

function pressSelectAll(init: KeyboardEventInit = { key: 'a', ctrlKey: true }): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { ...init, cancelable: true })
  document.dispatchEvent(event)
  return event
}

/** Dispara o `copy` e devolve o texto entregue (`undefined`: a tela não interferiu). */
function copy(): string | undefined {
  let copied: string | undefined
  const event = new Event('copy', { cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      setData: (_type: string, value: string) => {
        copied = value
      },
    },
  })
  document.dispatchEvent(event)
  return event.defaultPrevented ? copied : undefined
}

/** Se a seleção do documento é exatamente o conteúdo de `element`. */
function selectsOnly(element: HTMLElement): boolean {
  const range = window.getSelection()?.getRangeAt(0)
  return (
    range?.startContainer === element &&
    range.endContainer === element &&
    range.endOffset === element.childNodes.length
  )
}

afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
  document.body.replaceChildren()
  window.getSelection()?.removeAllRanges()
})

describe('useCopyAll', () => {
  test('Ctrl+A seleciona só o código, mesmo com o foco fora dele (sem clique antes)', () => {
    // Pegaria: Ctrl+A selecionando a tela toda (árvore, barras) em vez do texto do arquivo.
    const { tree, root } = setup()
    tree.focus()
    expect(pressSelectAll().defaultPrevented).toBe(true)
    expect(selectsOnly(root)).toBe(true)
  })

  test('copiar essa seleção entrega o arquivo inteiro, em linhas com \\n', () => {
    // Pegaria: copiar só as linhas montadas no DOM, ou linhas em branco a mais da cópia nativa.
    setup()
    pressSelectAll()
    expect(copy()).toBe('linha 1\nlinha 2\nlinha 3')
  })

  test('teclado não latino: vale pela tecla física', () => {
    const { root } = setup()
    expect(pressSelectAll({ key: 'ф', code: 'KeyA', ctrlKey: true }).defaultPrevented).toBe(true)
    expect(selectsOnly(root)).toBe(true)
    // AZERTY: a tecla física `KeyA` é o `Q`; Ctrl+Q não seleciona.
    expect(pressSelectAll({ key: 'q', code: 'KeyA', ctrlKey: true }).defaultPrevented).toBe(false)
  })

  test('num campo de texto e com Shift: nativo', () => {
    // Pegaria: Ctrl+A num campo selecionando o código em vez do que foi digitado.
    const { field } = setup()
    expect(pressSelectAll({ key: 'a', ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false)
    field.focus()
    expect(pressSelectAll().defaultPrevented).toBe(false)
  })

  test('outra seleção (um trecho) é copiada pelo navegador, sem interferência', () => {
    const { root } = setup()
    window.getSelection()?.selectAllChildren(root.firstElementChild ?? root)
    expect(copy()).toBeUndefined()
  })

  test('sem texto (Markdown renderizado): Ctrl+A seleciona só o conteúdo e a cópia é nativa', () => {
    // Pegaria: o renderizado copiando o texto-fonte em vez do que se vê, ou selecionando a tela toda.
    const { root } = setup(false)
    expect(pressSelectAll().defaultPrevented).toBe(true)
    expect(selectsOnly(root)).toBe(true)
    expect(copy()).toBeUndefined()
  })

  test('texto só às vezes: copia o arquivo enquanto há texto, depois fica com o navegador', () => {
    // Pegaria: o renderizado ainda em conversão copiando só a parte já convertida.
    let source: string | null = TEXT
    const { root } = setup(() => source)
    pressSelectAll()
    expect(selectsOnly(root)).toBe(true)
    expect(copy()).toBe('linha 1\nlinha 2\nlinha 3')
    source = null
    expect(copy()).toBeUndefined()
  })

  test('ao sair: nada é interceptado', () => {
    // Pegaria: ouvinte esquecido no documento depois de trocar de arquivo ou de modo.
    const { scope } = setup()
    scope.stop()
    expect(pressSelectAll().defaultPrevented).toBe(false)
  })
})
