import { describe, expect, test } from 'vitest'
import { isApiPath, isLocalHost } from './hosts.ts'

describe('isLocalHost', () => {
  test.each(['127.0.0.1:4317', '127.0.0.1', 'localhost:4317', 'LOCALHOST:1', '[::1]:4317'])(
    '%s é local',
    (host) => {
      expect(isLocalHost(host)).toBe(true)
    },
  )

  test.each([
    undefined,
    '',
    'evil.com',
    'evil.com:4317',
    '127.0.0.1.evil.com',
    'localhost.evil.com',
    'evil.com@127.0.0.1',
    '127.0.0.1/x',
    '127.0.0.1 evil.com',
    '0.0.0.0:4317',
    '[::]:4317',
  ])('%j é recusado', (host) => {
    expect(isLocalHost(host)).toBe(false)
  })
})

describe('isApiPath', () => {
  test.each(['/api', '/api/', '/api/files/folder', '/api/files/content?path=a.ts'])(
    '%s é da API',
    (url) => {
      expect(isApiPath(url)).toBe(true)
    },
  )

  test.each(['/', '/index.html', '/apix', '/src/api/x.ts', '/@vite/client'])(
    '%s é da tela',
    (url) => {
      expect(isApiPath(url)).toBe(false)
    },
  )
})
