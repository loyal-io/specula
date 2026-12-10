// O "próximo quadro" da tela, injetável para testar (spec 001, "Atualização gradual").

/** Marca uma tarefa para o próximo quadro e devolve a função que a desmarca. */
export type FrameScheduler = (task: () => void) => () => void

/** O padrão: `requestAnimationFrame` (com a janela oculta, o navegador segura os quadros). */
export const animationFrame: FrameScheduler = (task) => {
  const id = requestAnimationFrame(() => {
    task()
  })
  return () => {
    cancelAnimationFrame(id)
  }
}
