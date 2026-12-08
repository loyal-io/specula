/** `.md` abre renderizado; `.mdx`, `.html` e notebooks aparecem como código (spec 001, passo 5b). */
export function isMarkdownFile(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.md')
}
