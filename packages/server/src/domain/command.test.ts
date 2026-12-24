import { describe, expect, test } from 'vitest'
import path from 'node:path'
import {
  DEFAULT_PORT,
  MESSAGES,
  appPath,
  formatReadyLine,
  parseCommand,
  parseLaunch,
} from './command.ts'

describe('parseCommand', () => {
  test('pasta: porta padrão, que pode andar', () => {
    expect(parseCommand(['.'], undefined)).toEqual({
      kind: 'serve',
      folder: '.',
      port: DEFAULT_PORT,
      fixedPort: false,
      app: false,
    })
  })

  test('--app: porta escolhida pelo sistema; SPECULA_PORT ainda manda', () => {
    expect(parseCommand(['.', '--app'], undefined)).toEqual({
      kind: 'serve',
      folder: '.',
      port: 0,
      fixedPort: true,
      app: true,
    })
    expect(parseCommand(['--app', '.'], '4318')).toMatchObject({ port: 4318, app: true })
  })

  test('--version ganha de tudo', () => {
    expect(parseCommand(['--version'], undefined)).toEqual({ kind: 'version' })
    expect(parseCommand(['.', '--version', '--xyz'], 'abc')).toEqual({ kind: 'version' })
  })

  test.each([
    ['4318', 4318],
    ['0', 0],
    ['65535', 65535],
  ])('SPECULA_PORT=%s fixa a porta', (value, port) => {
    expect(parseCommand(['.'], value)).toMatchObject({ port, fixedPort: true })
  })

  test.each(['', 'abc', '-1', '65536', '1.5', ' 80', '0x10', '123456'])(
    'SPECULA_PORT=%j é recusada',
    (value) => {
      expect(parseCommand(['.'], value)).toEqual({
        kind: 'error',
        message: MESSAGES.invalidPort(value),
      })
    },
  )

  test.each([
    [[], MESSAGES.missingFolder],
    [[''], MESSAGES.missingFolder],
    [['.', '--no-open'], MESSAGES.unknownOption('--no-open')],
    [['a', 'b'], MESSAGES.tooManyFolders],
    [['.', '--open'], MESSAGES.unknownOption('--open')],
  ])('%j → erro', (args, message) => {
    expect(parseCommand(args, undefined)).toEqual({ kind: 'error', message })
  })
})

describe('parseLaunch (o comando `specula`)', () => {
  test('pasta: abre o app nela', () => {
    expect(parseLaunch(['.'])).toEqual({ kind: 'open', folder: '.' })
  })

  test('`--app` é só do server: para quem usa, não existe', () => {
    expect(parseLaunch(['.', '--app'])).toEqual({
      kind: 'error',
      message: MESSAGES.unknownOption('--app'),
    })
  })
})

test('formatReadyLine: prefixo + JSON numa linha', () => {
  expect(formatReadyLine({ url: 'http://127.0.0.1:52341', version: '0.1.0-dev.5+abc1234' })).toBe(
    'specula:ready {"url":"http://127.0.0.1:52341","version":"0.1.0-dev.5+abc1234"}',
  )
})

describe('appPath', () => {
  test('instalado: o app fica ao lado do cli', () => {
    expect(appPath({ built: true, here: 'inst', root: 'raiz' })).toBe(
      path.join('inst', 'Specula.exe'),
    )
  })

  test('a partir do código: o app fica em dist/ na raiz', () => {
    expect(appPath({ built: false, here: 'src', root: 'raiz' })).toBe(
      path.join('raiz', 'dist', 'Specula.exe'),
    )
  })
})
