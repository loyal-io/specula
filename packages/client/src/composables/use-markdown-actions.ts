import type { ShallowRef } from 'vue'

export interface MarkdownActionHandlers {
  /** Link relativo para outro arquivo da pasta: a tela abre no Specula. `anchor` pode ser vazio. */
  openFile(path: string, anchor: string): void
}

/** Quanto tempo o botão "copiar" mostra o resultado antes de voltar ao texto. */
const FEEDBACK_MS = 1500

/**
 * O que acontece quando se clica dentro do Markdown renderizado. O HTML vem pronto do
 * `renderMarkdown`, então os cliques são tratados no contêiner (um ouvinte só):
 * - `#âncora`: rola até o título, na própria página;
 * - link para outro arquivo da pasta: pede à tela para abrir;
 * - botão "copiar" de link externo: copia a URL (a tela nunca abre o navegador).
 * Também troca a imagem que não carregou por um aviso, sem quebrar a página.
 */
export function useMarkdownActions(
  container: Readonly<ShallowRef<HTMLElement | null>>,
  handlers: MarkdownActionHandlers,
) {
  function scrollToId(id: string): void {
    const root = container.value
    if (!root) return
    if (id === '') {
      root.scrollIntoView({ block: 'start' })
      return
    }
    for (const element of root.querySelectorAll('[id]')) {
      if (element.id === id) {
        element.scrollIntoView({ block: 'start' })
        return
      }
    }
  }

  /** Por botão: o texto original e o temporizador que o devolve (um clique novo reinicia a contagem). */
  const feedback = new WeakMap<
    HTMLElement,
    { label: string | null; timer: ReturnType<typeof setTimeout> }
  >()

  async function copy(button: HTMLElement): Promise<void> {
    const url = button.dataset.mdCopy
    if (url === undefined) return
    const labelBefore = button.textContent
    try {
      await navigator.clipboard.writeText(url)
      button.textContent = 'Copiado'
    } catch {
      button.textContent = 'Não copiou'
    }
    // Se um clique anterior ainda espera para restaurar, o texto de verdade é o dele (o do botão agora
    // é o aviso); cancela a espera antiga e começa outra.
    const previous = feedback.get(button)
    if (previous !== undefined) clearTimeout(previous.timer)
    const label = previous?.label ?? labelBefore
    const timer = setTimeout(() => {
      button.textContent = label
      feedback.delete(button)
    }, FEEDBACK_MS)
    feedback.set(button, { label, timer })
  }

  function onClick(event: MouseEvent): void {
    if (!(event.target instanceof Element)) return

    const copyButton = event.target.closest('[data-md-copy]')
    if (copyButton instanceof HTMLElement) {
      event.preventDefault()
      void copy(copyButton)
      return
    }

    const link = event.target.closest('a[data-md-anchor]')
    if (!(link instanceof HTMLElement)) return
    event.preventDefault()
    const anchor = link.dataset.mdAnchor ?? ''
    const path = link.dataset.mdPath
    if (path === undefined) scrollToId(anchor)
    else handlers.openFile(path, anchor)
  }

  /** O evento `error` não borbulha: o contêiner ouve na captura. */
  function onImageError(event: Event): void {
    const image = event.target
    if (!(image instanceof HTMLImageElement)) return
    const notice = document.createElement('span')
    notice.className = 'md-image-missing'
    notice.textContent =
      image.alt === '' ? 'Imagem indisponível' : `Imagem indisponível: ${image.alt}`
    image.replaceWith(notice)
  }

  return { onClick, onImageError }
}
