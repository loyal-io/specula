// Árvore e conteúdo de arquivos, como o server manda para o client.
// Todo `path` é relativo à pasta escolhida, com `/` como separador (também no Windows).

/** Acima disso o arquivo não é aberto (`file_too_large`). */
export const MAX_FILE_BYTES = 1024 * 1024

/** Pastas que nunca entram na árvore nem nos avisos ao vivo. */
export const IGNORED_DIRECTORIES = ['.git', 'node_modules', '.nuxt', '.output', 'dist'] as const

export interface FileNode {
  kind: 'file'
  name: string
  path: string
  /** Diferente do último commit (ou novo, ainda sem commit). */
  changed: boolean
}

export interface DirectoryNode {
  kind: 'directory'
  name: string
  path: string
  /** Algum arquivo dentro dela, em qualquer nível, está `changed`. */
  changed: boolean
  /** Pastas primeiro, depois arquivos; cada grupo em ordem alfabética. */
  children: TreeNode[]
}

export type TreeNode = FileNode | DirectoryNode

/** Mais filhos que isso numa pasta: a resposta traz só os primeiros (`truncated`). */
export const MAX_CHILDREN = 5000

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

/** A árvore inteira: a raiz é a própria pasta escolhida (`path` vazio). */
export interface FileTree {
  folder: FolderInfo
  root: DirectoryNode
  /** `false` quando a pasta não é um repositório git (tudo fica `changed: false`). */
  gitAvailable: boolean
}

export interface FileContent {
  path: string
  text: string
  /** Tamanho em bytes no disco. */
  size: number
}
