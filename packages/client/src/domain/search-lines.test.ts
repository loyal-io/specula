import { describe, expect, test } from 'vitest'
import { codeSearchLines } from './search-lines.ts'

describe('codeSearchLines', () => {
  test.each<[string, string, string[]]>([
    ['\\n', 'a\nb', ['a', 'b']],
    ['\\r\\n', 'a\r\nb', ['a', 'b']],
    ['\\r', 'a\rb', ['a', 'b']],
    ['quebra no fim não cria linha vazia', 'a\nb\n', ['a', 'b']],
    ['\\r\\n no fim', 'a\r\n', ['a']],
    ['linha vazia no meio fica', 'a\n\nb', ['a', '', 'b']],
    ['só uma quebra: uma linha vazia', '\n', ['']],
    ['texto vazio', '', ['']],
  ])('%s', (_name, text, lines) => {
    // Pegaria: busca e tela contando linhas diferente (a ocorrência cairia na linha errada).
    expect(codeSearchLines(text)).toEqual(lines)
  })
})
