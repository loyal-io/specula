// Só para testes de componente: o jsdom não tem layout (tudo mede 0) e o virtualizador da árvore
// só desenha o que cabe na janela. Dá à lista uma janela de 560 x 260 px, como uma tela comum.
export const VIEWPORT = { width: 260, height: 560 }

const SIZE_PROPERTIES = ['offsetHeight', 'offsetWidth', 'clientHeight'] as const

/** Liga as medidas; devolve a função que desfaz. */
export function stubViewport(): () => void {
  const originalRect = Object.getOwnPropertyDescriptor(Element.prototype, 'getBoundingClientRect')
  const originalSizes = SIZE_PROPERTIES.map((name) =>
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, name),
  )
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height)
  for (const name of SIZE_PROPERTIES) {
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get: () => (name === 'offsetWidth' ? VIEWPORT.width : VIEWPORT.height),
    })
  }
  return () => {
    if (originalRect !== undefined)
      Object.defineProperty(Element.prototype, 'getBoundingClientRect', originalRect)
    SIZE_PROPERTIES.forEach((name, index) => {
      const original = originalSizes[index]
      if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, name)
      else Object.defineProperty(HTMLElement.prototype, name, original)
    })
  }
}
