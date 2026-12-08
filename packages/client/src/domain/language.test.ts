import { describe, expect, test } from 'vitest'
import { extensionOf, languageFor } from './language.ts'

describe('extensionOf', () => {
  test('devolve a extensão em minúsculas, sem o ponto', () => {
    // Pegaria: extensão maiúscula (.MD, .TS) não reconhecida.
    expect(extensionOf('src/App.TS')).toBe('ts')
    expect(extensionOf('README.Md')).toBe('md')
  })

  test('arquivo sem extensão: vazio', () => {
    // Pegaria: Makefile devolvendo "makefile" ou o nome inteiro como extensão.
    expect(extensionOf('Makefile')).toBe('')
    expect(extensionOf('src/LICENSE')).toBe('')
  })

  test('arquivo oculto sem extensão (.gitignore) não tem extensão', () => {
    // Pegaria: .gitignore virando extensão "gitignore".
    expect(extensionOf('.gitignore')).toBe('')
    expect(extensionOf('src/.env')).toBe('')
  })

  test('só vale o último ponto', () => {
    // Pegaria: a.test.ts devolvendo "test.ts"; .eslintrc.json devolvendo "eslintrc.json".
    expect(extensionOf('a.test.ts')).toBe('ts')
    expect(extensionOf('.eslintrc.json')).toBe('json')
  })

  test('ponto numa pasta não conta como extensão do arquivo', () => {
    // Pegaria: "v1.2/LICENSE" devolvendo "2/license".
    expect(extensionOf('v1.2/LICENSE')).toBe('')
    expect(extensionOf('pkg.d/run')).toBe('')
  })

  test('nome terminado em ponto: sem extensão', () => {
    // Pegaria: erro ou extensão inventada em "arquivo.".
    expect(extensionOf('arquivo.')).toBe('')
  })

  test('caminho vazio não quebra', () => {
    // Pegaria: exceção ao receber string vazia.
    expect(extensionOf('')).toBe('')
  })
})

describe('languageFor', () => {
  test.each([
    ['a.ts', 'typescript'],
    ['a.js', 'javascript'],
    ['a.vue', 'vue'],
    ['a.json', 'json'],
    ['a.css', 'css'],
    ['a.html', 'html'],
    ['a.md', 'markdown'],
    ['a.yaml', 'yaml'],
    ['a.yml', 'yaml'],
    ['a.toml', 'toml'],
    ['a.sh', 'bash'],
    ['a.py', 'python'],
    ['a.rs', 'rust'],
    ['a.go', 'go'],
    ['a.sql', 'sql'],
  ])('%s usa a linguagem %s (lista aprovada)', (path, language) => {
    // Pegaria: linguagem da lista aprovada faltando ou apontando para o nome errado do Shiki
    // (ex.: sh → "sh" em vez de "bash", rs → "rs").
    expect(languageFor(path)).toBe(language)
  })

  test('extensão maiúscula acha a mesma linguagem', () => {
    // Pegaria: App.TS ou Build.SH caindo em texto simples.
    expect(languageFor('App.TS')).toBe('typescript')
    expect(languageFor('RUN.SH')).toBe('bash')
  })

  test('fora da lista, sem extensão ou só com nome oculto: text', () => {
    // Pegaria: Shiki recebendo linguagem inexistente (erro ao destacar) em vez de texto simples.
    expect(languageFor('a.xyz')).toBe('text')
    expect(languageFor('Makefile')).toBe('text')
    expect(languageFor('.gitignore')).toBe('text')
    expect(languageFor('notes.txt')).toBe('text')
  })

  test('usa a última extensão e ignora pontos de pastas', () => {
    // Pegaria: "a.ts.bak" virando typescript; "v1.ts/LICENSE" virando typescript.
    expect(languageFor('a.ts.bak')).toBe('text')
    expect(languageFor('v1.ts/LICENSE')).toBe('text')
    expect(languageFor('src/a.test.ts')).toBe('typescript')
  })
})
