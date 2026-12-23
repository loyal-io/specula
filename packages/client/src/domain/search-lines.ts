// As linhas do código como a tela as mostra (spec 003): é por elas que a busca acha a linha no DOM.

/** Quebra o texto em linhas (`\n`, `\r\n` ou `\r`), sem a linha vazia que sobra depois da última quebra. */
export function codeSearchLines(text: string): string[] {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines.length > 1 && lines.at(-1) === '' && /[\r\n]$/.test(text)) lines.pop()
  return lines
}
