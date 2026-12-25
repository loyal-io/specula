import { describe, expect, test } from 'vitest'
import {
  AppError,
  errorMessageFor,
  getErrorMessage,
  isErrorCode,
  parseErrorBody,
  toErrorBody,
  type ErrorCode,
} from './app-error.ts'

// Lista explícita: código novo sem caso aqui faz o `satisfies` falhar no type-check.
const ALL_CODES = [
  'invalid_request',
  'request_too_large',
  'host_not_allowed',
  'path_outside_root',
  'not_found',
  'not_a_file',
  'not_a_directory',
  'file_too_large',
  'binary_file',
  'unsupported_image_type',
  'not_a_git_repository',
  'git_failed',
  'connection_lost',
  'watch_failed',
  'unknown',
] as const satisfies readonly ErrorCode[]

type MissingCode = Exclude<ErrorCode, (typeof ALL_CODES)[number]>
const noMissingCode: [MissingCode] extends [never] ? true : MissingCode = true

describe('AppError', () => {
  test('a lista do teste cobre todos os códigos', () => {
    expect(noMissingCode).toBe(true)
  })

  test.each(ALL_CODES)('%s tem mensagem própria', (code) => {
    const error = new AppError(code)
    expect(error.code).toBe(code)
    expect(error.message).toBe(errorMessageFor(code))
    expect(error.message.length).toBeGreaterThan(0)
  })

  test('cada código tem uma mensagem diferente', () => {
    const messages = new Set(ALL_CODES.map(errorMessageFor))
    expect(messages.size).toBe(ALL_CODES.length)
  })

  test('guarda a causa', () => {
    const cause = new Error('ENOENT')
    expect(new AppError('not_found', { cause }).cause).toBe(cause)
  })
})

describe('getErrorMessage', () => {
  test('usa a mensagem do AppError', () => {
    expect(getErrorMessage(new AppError('binary_file'))).toBe(errorMessageFor('binary_file'))
  })

  test.each([new Error('interno'), 'texto', null, undefined])(
    'qualquer outra coisa vira a mensagem genérica (%s)',
    (error) => {
      expect(getErrorMessage(error)).toBe(errorMessageFor('unknown'))
    },
  )
})

describe('isErrorCode', () => {
  test('aceita só códigos conhecidos', () => {
    expect(isErrorCode('not_found')).toBe(true)
    expect(isErrorCode('toString')).toBe(false)
    expect(isErrorCode('nao_existe')).toBe(false)
    expect(isErrorCode(42)).toBe(false)
  })
})

describe('corpo de erro (server → client)', () => {
  test('ida e volta preservam o código', () => {
    const body = toErrorBody(new AppError('path_outside_root'))
    expect(body).toEqual({ error: { code: 'path_outside_root' } })
    expect(parseErrorBody(body)?.code).toBe('path_outside_root')
  })

  test('erro que não é AppError vira unknown, sem vazar a mensagem interna', () => {
    expect(toErrorBody(new Error('senha=123'))).toEqual({ error: { code: 'unknown' } })
  })

  test.each([null, 'x', {}, { error: null }, { error: {} }, { error: { code: 'inventado' } }])(
    'formato inesperado devolve null (%j)',
    (value) => {
      expect(parseErrorBody(value)).toBeNull()
    },
  )
})
