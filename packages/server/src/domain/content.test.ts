import { AppError, MAX_FILE_BYTES } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { looksBinary, toFileContent } from './content.ts'

const encode = (text: string) => new TextEncoder().encode(text)

function codeOf(run: () => unknown): string | null {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : 'not-app-error'
  }
}

describe('looksBinary', () => {
  test('texto com acento e emoji não é binário', () => {
    expect(looksBinary(encode('const nome = "João" // ✨\n'))).toBe(false)
  })

  test('byte nulo no começo é binário', () => {
    expect(looksBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]))).toBe(true)
  })

  test('byte nulo depois dos primeiros 8000 bytes não conta', () => {
    const bytes = new Uint8Array(9000).fill(0x61)
    bytes[8500] = 0
    expect(looksBinary(bytes)).toBe(false)
  })

  test('arquivo vazio não é binário', () => {
    expect(looksBinary(new Uint8Array())).toBe(false)
  })
})

describe('toFileContent', () => {
  test('decodifica UTF-8 e informa o tamanho em bytes', () => {
    expect(toFileContent('src/a.ts', encode('olá'))).toEqual({
      path: 'src/a.ts',
      text: 'olá',
      size: 4,
    })
  })

  test('exatamente no limite ainda abre', () => {
    const bytes = new Uint8Array(MAX_FILE_BYTES).fill(0x61)
    expect(toFileContent('a.txt', bytes).size).toBe(MAX_FILE_BYTES)
  })

  test('um byte acima do limite é recusado', () => {
    const bytes = new Uint8Array(MAX_FILE_BYTES + 1).fill(0x61)
    expect(codeOf(() => toFileContent('a.txt', bytes))).toBe('file_too_large')
  })

  test('binário é recusado', () => {
    expect(codeOf(() => toFileContent('a.png', new Uint8Array([1, 0, 2])))).toBe('binary_file')
  })
})
