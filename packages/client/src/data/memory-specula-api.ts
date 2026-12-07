import { AppError, type FileTree, type VersionInfo, type ViewState } from '@specula/shared'
import { findNode } from '#domain/tree.ts'
import type { SpeculaApi } from './specula-api.ts'

/** O que a pasta de mentira tem. Também serve de base para o server falso da versão real. */
export interface SpeculaSeed {
  tree: FileTree
  /** Texto de cada arquivo da árvore, por caminho. Arquivo da árvore sem texto aqui = `not_found`. */
  contents: Record<string, string>
  version: VersionInfo
  state: ViewState
}

const encoder = new TextEncoder()

/** Server de mentira, para testes da tela. Guarda o estado gravado só na memória. */
export function createMemorySpeculaApi(seed: SpeculaSeed): SpeculaApi {
  // Cópias: o que a tela recebe nunca é o mesmo objeto guardado aqui (como no HTTP).
  let state = structuredClone(seed.state)

  return {
    tree: () => Promise.resolve(structuredClone(seed.tree)),

    content(path) {
      // Dentro do `then`, o que for lançado vira promessa rejeitada (igual à versão real).
      return Promise.resolve().then(() => {
        const node = findNode(seed.tree.root, path)
        if (node?.kind === 'directory') throw new AppError('not_a_file')
        const text = seed.contents[path]
        if (node === null || text === undefined) throw new AppError('not_found')
        return { path, text, size: encoder.encode(text).byteLength }
      })
    },

    version: () => Promise.resolve(structuredClone(seed.version)),

    readState: () => Promise.resolve(structuredClone(state)),

    writeState(view) {
      state = structuredClone(view)
      return Promise.resolve()
    },
  }
}
