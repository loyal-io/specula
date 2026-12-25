import {
  AppError,
  type ChildNode,
  type FileNode,
  type FolderInfo,
  type VersionInfo,
  type ViewState,
} from '@specula/shared'
import type { SpeculaApi } from './specula-api.ts'

/** Uma pasta da pasta de mentira, já com tudo o que tem dentro (a API devolve um nível por vez). */
export interface SeedDirectory {
  kind: 'directory'
  name: string
  path: string
  changed: boolean
  /** Pastas primeiro, depois arquivos, como o server entrega. */
  children: SeedNode[]
}

export type SeedNode = FileNode | SeedDirectory

/** O que a pasta de mentira tem. Também serve de base para o server falso da versão real. */
export interface SpeculaSeed {
  folder: FolderInfo
  /** A raiz da pasta (`path` vazio). */
  root: SeedDirectory
  /** Texto de cada arquivo da árvore, por caminho. Arquivo da árvore sem texto aqui = `not_found`. */
  contents: Record<string, string>
  version: VersionInfo
  state: ViewState
}

const encoder = new TextEncoder()

/** O nó com esse caminho, descendo só pelas pastas que podem conter o caminho. */
function findSeedNode(node: SeedNode, path: string): SeedNode | null {
  if (node.path === path) return node
  if (node.kind === 'file') return null
  const child = node.children.find(
    (candidate) => candidate.path === path || path.startsWith(`${candidate.path}/`),
  )
  return child ? findSeedNode(child, path) : null
}

/** Como o server entrega um filho: pasta sempre não lida, sem `children`. */
function toChildNode(node: SeedNode): ChildNode {
  if (node.kind === 'file') return { ...node }
  return {
    kind: 'directory',
    name: node.name,
    path: node.path,
    changed: node.changed,
    loaded: false,
  }
}

/** Server de mentira, para testes da tela. Guarda o estado gravado só na memória. */
export function createMemorySpeculaApi(seed: SpeculaSeed): SpeculaApi {
  // Cópias: o que a tela recebe nunca é o mesmo objeto guardado aqui (como no HTTP).
  let state = structuredClone(seed.state)

  return {
    folder: () => Promise.resolve(structuredClone(seed.folder)),

    children(path) {
      return Promise.resolve().then(() => {
        const node = findSeedNode(seed.root, path)
        if (node === null) throw new AppError('not_found')
        if (node.kind === 'file') throw new AppError('not_a_directory')
        return { path, children: node.children.map(toChildNode), truncated: null }
      })
    },

    content(path) {
      // Dentro do `then`, o que for lançado vira promessa rejeitada (igual à versão real).
      return Promise.resolve().then(() => {
        const node = findSeedNode(seed.root, path)
        if (node?.kind === 'directory') throw new AppError('not_a_file')
        const text = seed.contents[path]
        if (node === null || text === undefined) throw new AppError('not_found')
        return { path, text, size: encoder.encode(text).byteLength }
      })
    },

    version: () => Promise.resolve(structuredClone(seed.version)),

    readState: () => Promise.resolve(structuredClone(state)),

    // O server de mentira não observa nada: aceita o conjunto e não faz mais nada.
    watchFolders: () => Promise.resolve(),

    writeState(view) {
      state = structuredClone(view)
      return Promise.resolve()
    },
  }
}
