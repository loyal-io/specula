import { AppError } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import { useAppInfo } from './use-app-info.ts'

describe('useAppInfo', () => {
  test('começa sem versão e sem erro', () => {
    const { version, error } = useAppInfo(createMemorySpeculaApi(SAMPLE_FOLDER))
    expect(version.value).toBeNull()
    expect(error.value).toBeNull()
  })

  test('load traz a versão do server', async () => {
    // Pegaria: o rodapé sem a versão.
    const info = useAppInfo(createMemorySpeculaApi(SAMPLE_FOLDER))
    await info.load()
    expect(info.version.value).toEqual(SAMPLE_FOLDER.version)
    expect(info.error.value).toBeNull()
  })

  test('falha com código do server: guarda o mesmo código', async () => {
    const api = createMemorySpeculaApi(SAMPLE_FOLDER)
    const info = useAppInfo({
      ...api,
      version: () => Promise.reject(new AppError('connection_lost')),
    })
    await info.load()
    expect(info.version.value).toBeNull()
    expect(info.error.value?.code).toBe('connection_lost')
  })

  test('falha qualquer vira erro "unknown", sem estourar', async () => {
    const api = createMemorySpeculaApi(SAMPLE_FOLDER)
    const info = useAppInfo({ ...api, version: () => Promise.reject(new TypeError('rede')) })
    await info.load()
    expect(info.error.value?.code).toBe('unknown')
  })

  test('nova leitura com sucesso limpa o erro', async () => {
    const api = createMemorySpeculaApi(SAMPLE_FOLDER)
    let fail = true
    const info = useAppInfo({
      ...api,
      version: () => (fail ? Promise.reject(new AppError('connection_lost')) : api.version()),
    })
    await info.load()
    expect(info.error.value).not.toBeNull()
    fail = false
    await info.load()
    expect(info.error.value).toBeNull()
    expect(info.version.value).toEqual(SAMPLE_FOLDER.version)
  })
})
