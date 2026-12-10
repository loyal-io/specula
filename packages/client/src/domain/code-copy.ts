// Cópia do arquivo inteiro na tela de código virtualizada (spec 002, "Cópia", nível 1).

/**
 * O texto que "selecionar tudo + copiar" entrega: as linhas como a tela as mostra, separadas por
 * `\n` (também quando o arquivo usa `\r\n` ou `\r`), sem a linha vazia que a quebra final criaria.
 */
export function copiedText(text: string): string {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  return lines.join('\n')
}
