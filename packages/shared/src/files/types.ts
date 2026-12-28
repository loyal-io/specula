// Árvore e conteúdo de arquivos, como o server manda para o client.
// Todo `path` é relativo à pasta escolhida, com `/` como separador (também no Windows).

/** Acima disso o arquivo não é aberto (`file_too_large`). */
export const MAX_FILE_BYTES = 1024 * 1024

/** Pastas de dependência e build: só apresentação (a árvore as mostra apagadas). Nada se esconde. */
export const IGNORED_DIRECTORIES = ['.git', 'node_modules', '.nuxt', '.output', 'dist'] as const

export interface FileNode {
  kind: 'file'
  name: string
  path: string
  /** Diferente do último commit (ou novo, ainda sem commit). */
  changed: boolean
}

/**
 * Trava de segurança por pasta, para pasta absurda: acima disso a resposta traz só os primeiros
 * (`truncated`). No uso normal nada é cortado (a tela desenha só as linhas visíveis; spec 005, Revisão 1).
 */
export const MAX_CHILDREN = 100_000

/** Pasta ainda não lida: sem `children`, e `loaded: false` a distingue de uma pasta vazia. */
export interface UnreadDirectoryNode {
  kind: 'directory'
  name: string
  path: string
  changed: boolean
  loaded: false
}

/** Um filho direto de uma pasta, como a rota `children` devolve. */
export type ChildNode = FileNode | UnreadDirectoryNode

/** Resposta de `GET /api/files/children`: só o nível pedido, pastas primeiro. */
export interface DirectoryChildren {
  /** A pasta pedida (`''` = a raiz), normalizada. */
  path: string
  children: ChildNode[]
  /** `null` quando veio tudo; senão `total` é quantos filhos a pasta tem de verdade. */
  truncated: { total: number } | null
}

/** A pasta escolhida, só para exibir (árvore e rodapé). */
export interface FolderInfo {
  /** Último trecho do caminho (o caminho inteiro se a pasta for a raiz do disco). */
  name: string
  /** Caminho absoluto, como o sistema escreve. Nunca usado para abrir arquivos. */
  path: string
}

export interface FileContent {
  path: string
  text: string
  /** Tamanho em bytes no disco. */
  size: number
}
