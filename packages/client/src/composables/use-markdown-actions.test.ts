// @vitest-environment jsdom
import { afterEach, assert, beforeEach, describe, expect, test, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useMarkdownActions } from './use-markdown-actions.ts'

// Cliques dentro do Markdown renderizado (spec 001, "Links" e "Imagens"). O HTML é o que o
// `domain/markdown` gera; aqui só vale o comportamento visível.

const writeText = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  vi.useFakeTimers()
  writeText.mockReset()
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'clipboard')
  document.body.replaceChildren()
})

function mount(html: string) {
  const container = document.createElement('article')
  container.innerHTML = html
  document.body.append(container)
  const openFile = vi.fn<(path: string, anchor: string) => void>()
  const { onClick, onImageError } = useMarkdownActions(shallowRef<HTMLElement | null>(container), {
    openFile,
  })
  container.addEventListener('click', onClick)
  container.addEventListener('error', onImageError, true)
  return { container, openFile }
}

function click(target: Element): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

function find(container: HTMLElement, selector: string): HTMLElement {
  const element = container.querySelector(selector)
  assert(element instanceof HTMLElement, `não achei ${selector}`)
  return element
}

describe('link para outra parte do mesmo arquivo', () => {
  test('rola até o título certo e não abre arquivo nem navega', () => {
    // Pegaria: a âncora recarregar a página/navegar, ou rolar para o título errado.
    const { container, openFile } = mount(
      '<h2 id="md-um">Um</h2><h2 id="md-dois">Dois</h2><a href="#md-dois" data-md-anchor="md-dois">ir</a>',
    )
    const wanted = find(container, '#md-dois')
    const other = find(container, '#md-um')
    const wantedScroll = vi.fn()
    const otherScroll = vi.fn()
    wanted.scrollIntoView = wantedScroll
    other.scrollIntoView = otherScroll

    const event = click(find(container, 'a'))

    expect(event.defaultPrevented).toBe(true)
    expect(wantedScroll).toHaveBeenCalledTimes(1)
    expect(otherScroll).not.toHaveBeenCalled()
    expect(openFile).not.toHaveBeenCalled()
  })

  test('clicar num trecho formatado dentro do link também vale', () => {
    // Pegaria: tratar só o clique direto no <a> (e ignorar `**negrito**` dentro do link).
    const { container } = mount(
      '<h2 id="md-x">X</h2><a href="#md-x" data-md-anchor="md-x"><strong>ir</strong></a>',
    )
    const heading = find(container, '#md-x')
    const headingScroll = vi.fn()
    heading.scrollIntoView = headingScroll
    click(find(container, 'strong'))
    expect(headingScroll).toHaveBeenCalledTimes(1)
  })

  test('âncora vazia leva ao topo do documento; título que não existe não quebra', () => {
    const { container } = mount(
      '<a href="#" data-md-anchor="">topo</a><a href="#md-nada" data-md-anchor="md-nada">sumiu</a>',
    )
    const containerScroll = vi.fn()
    container.scrollIntoView = containerScroll
    const [top, missing] = Array.from(container.querySelectorAll('a'))
    expect(top).toBeDefined()
    expect(missing).toBeDefined()
    if (top) click(top)
    expect(containerScroll).toHaveBeenCalledTimes(1)
    expect(() => {
      if (missing) click(missing)
    }).not.toThrow()
  })
})

describe('link para outro arquivo da pasta', () => {
  test('pede para abrir o arquivo, com a âncora, e não rola a página', () => {
    // Pegaria: o link abrir o endereço `#` do navegador em vez de abrir o arquivo no Specula.
    const { container, openFile } = mount(
      '<h2 id="md-x">X</h2><a href="#" data-md-path="docs/guia.md" data-md-anchor="md-seção">guia</a>',
    )
    const heading = find(container, '#md-x')
    const headingScroll = vi.fn()
    heading.scrollIntoView = headingScroll

    const event = click(find(container, 'a'))

    expect(event.defaultPrevented).toBe(true)
    expect(openFile).toHaveBeenCalledExactlyOnceWith('docs/guia.md', 'md-seção')
    expect(headingScroll).not.toHaveBeenCalled()
  })

  test('sem âncora, avisa com âncora vazia', () => {
    const { container, openFile } = mount(
      '<a href="#" data-md-path="README.md" data-md-anchor="">leia-me</a>',
    )
    click(find(container, 'a'))
    expect(openFile).toHaveBeenCalledExactlyOnceWith('README.md', '')
  })
})

describe('link externo: só mostra e copia', () => {
  const EXTERNAL =
    '<span class="md-external">site<span class="md-url">https://exemplo.com/p</span>' +
    '<button type="button" class="md-copy" data-md-copy="https://exemplo.com/p">Copiar</button></span>'

  test('copiar põe a URL inteira na área de transferência e confirma na tela', async () => {
    // Pegaria: copiar o texto errado, ou não avisar que copiou.
    const { container, openFile } = mount(EXTERNAL)
    const button = find(container, 'button')

    const event = click(button)
    await vi.advanceTimersByTimeAsync(0)

    expect(event.defaultPrevented).toBe(true)
    expect(writeText).toHaveBeenCalledExactlyOnceWith('https://exemplo.com/p')
    expect(button.textContent).not.toBe('Copiar')
    expect(openFile).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(10_000)
    expect(button.textContent).toBe('Copiar')
  })

  test('se copiar falhar, avisa de outro jeito e a página continua funcionando', async () => {
    // Pegaria: erro não tratado (a cópia falha em janela sem foco ou sem permissão).
    writeText.mockRejectedValue(new Error('negado'))
    const { container } = mount(EXTERNAL)
    const button = find(container, 'button')

    click(button)
    await vi.advanceTimersByTimeAsync(0)
    const failureLabel = button.textContent
    expect(failureLabel).not.toBe('Copiar')

    writeText.mockResolvedValue(undefined)
    await vi.advanceTimersByTimeAsync(10_000)
    click(button)
    await vi.advanceTimersByTimeAsync(0)
    expect(button.textContent).not.toBe(failureLabel)
  })

  test('clique duplo em Copiar: o botão sempre volta a "Copiar"', async () => {
    // Pegaria: o 2º clique guardar "Copiado" como texto original e o botão ficar preso em "Copiado".
    const { container } = mount(EXTERNAL)
    const button = find(container, 'button')

    click(button)
    await vi.advanceTimersByTimeAsync(0)
    click(button)
    await vi.advanceTimersByTimeAsync(0)
    expect(button.textContent).not.toBe('Copiar')

    await vi.advanceTimersByTimeAsync(10_000)
    expect(button.textContent).toBe('Copiar')
  })

  test('clique novo reinicia a contagem: o temporizador antigo não devolve "Copiar" antes da hora', async () => {
    // Pegaria: temporizador do 1º clique restaurando o texto no meio do aviso do 2º clique.
    const { container } = mount(EXTERNAL)
    const button = find(container, 'button')

    click(button)
    await vi.advanceTimersByTimeAsync(1000)
    click(button)
    await vi.advanceTimersByTimeAsync(0)
    const feedback = button.textContent
    expect(feedback).not.toBe('Copiar')

    // Passou da hora do 1º clique (1,5 s), mas não da do 2º: o aviso continua na tela.
    await vi.advanceTimersByTimeAsync(1000)
    expect(button.textContent).toBe(feedback)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(button.textContent).toBe('Copiar')
  })

  test('falha seguida de sucesso: o botão não fica preso em "Não copiou"', async () => {
    // Pegaria: o texto original ser lido do botão já trocado pelo aviso de falha.
    writeText.mockRejectedValueOnce(new Error('negado'))
    const { container } = mount(EXTERNAL)
    const button = find(container, 'button')

    click(button)
    await vi.advanceTimersByTimeAsync(0)
    click(button)
    await vi.advanceTimersByTimeAsync(0)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(button.textContent).toBe('Copiar')
  })

  test('clicar na URL ou no texto não faz nada (nunca abre o navegador)', () => {
    const { container, openFile } = mount(EXTERNAL)
    const event = click(find(container, '.md-url'))
    expect(writeText).not.toHaveBeenCalled()
    expect(openFile).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('imagem que não carrega', () => {
  test('é trocada por um aviso com o texto alternativo, sem quebrar a página', () => {
    // Pegaria: ícone de imagem quebrada e layout estourado quando o arquivo some.
    const { container } = mount(
      '<p>antes <img class="md-image" src="/x.png" alt="Logo"> depois</p>',
    )
    find(container, 'img').dispatchEvent(new Event('error'))

    expect(container.querySelector('img')).toBeNull()
    expect(find(container, '.md-image-missing').textContent).toContain('Logo')
    expect(container.textContent).toContain('antes')
    expect(container.textContent).toContain('depois')
  })

  test('sem texto alternativo ainda avisa', () => {
    const { container } = mount('<img class="md-image" src="/x.png" alt="">')
    find(container, 'img').dispatchEvent(new Event('error'))
    expect(find(container, '.md-image-missing').textContent.trim()).not.toBe('')
  })

  test('erro em outro elemento é ignorado', () => {
    const { container } = mount('<span class="md-image-alt">texto</span>')
    find(container, 'span').dispatchEvent(new Event('error'))
    expect(find(container, 'span').textContent).toBe('texto')
  })
})
