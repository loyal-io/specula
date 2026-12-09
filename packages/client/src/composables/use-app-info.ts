import { AppError, type VersionInfo } from '@specula/shared'
import { shallowRef } from 'vue'
import type { SpeculaApi } from '#data/specula-api.ts'

/** A versão do Specula para o rodapé (`label` à vista, `details` ao passar o mouse). */
export function useAppInfo(api: SpeculaApi) {
  const version = shallowRef<VersionInfo | null>(null)
  /** Falha ao ler a versão: o rodapé só some com ela, sem aviso na tela. */
  const error = shallowRef<AppError | null>(null)

  async function load(): Promise<void> {
    try {
      version.value = await api.version()
      error.value = null
    } catch (caught) {
      error.value = caught instanceof AppError ? caught : new AppError('unknown', { cause: caught })
    }
  }

  return { version, error, load }
}
