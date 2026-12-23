// @vitest-environment jsdom
import { errorMessageFor, type ErrorCode } from '@specula/shared'
import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import FileNotice from './FileNotice.vue'

// Spec 001, subpasso 5.6 + docs/ux/tela-leitor.md (seção 3): aviso no lugar do conteúdo.

type Kind = 'none' | 'empty' | 'gone' | 'too-large' | 'binary' | 'error'

function notice(kind: Kind, code?: ErrorCode) {
  const wrapper = mount(FileNotice, { props: code === undefined ? { kind } : { kind, code } })
  return wrapper.find('p')
}

function lines(paragraph: ReturnType<typeof notice>): string[] {
  return paragraph.findAll('span').map((span) => span.text())
}

const TOO_LARGE =
  'Arquivo grande demais para abrir (mais de 1 MB). O Specula não abre arquivos desse tamanho.'

const TEXTS: [Kind, string][] = [
  ['none', 'Escolha um arquivo na árvore'],
  ['empty', 'Este arquivo está vazio.'],
  ['too-large', TOO_LARGE],
  ['binary', 'Arquivo binário. O Specula só mostra texto.'],
]

const STATUS_KINDS: Kind[] = ['none', 'empty', 'gone', 'too-large', 'binary']

describe('FileNotice', () => {
  test.each(TEXTS)('"%s" mostra o texto do desenho de UX', (kind, text) => {
    // Pegaria: texto diferente do aprovado no desenho (ou o texto técnico do app-error no lugar).
    expect(notice(kind).text()).toBe(text)
  })

  test.each(STATUS_KINDS)('"%s" é um aviso de situação (role=status), não um alerta', (kind) => {
    // Pegaria: leitor de tela anunciando como erro uma situação normal (arquivo vazio, nenhum escolhido).
    expect(notice(kind).attributes('role')).toBe('status')
  })

  test('apagado: título e linha de apoio, sem botão', () => {
    // Pegaria: aviso sem dizer o que fazer, ou com ação que a tela não tem.
    const paragraph = notice('gone')
    expect(paragraph.findAll('span').map((span) => span.text())).toEqual([
      'Este arquivo foi apagado.',
      'Ele não está mais na pasta. Escolha outro arquivo na árvore.',
    ])
    expect(paragraph.find('button').exists()).toBe(false)
  })

  test('erro é um alerta (role=alert) com a mensagem do código', () => {
    // Pegaria: falha de leitura sem ser anunciada, ou mensagem que não vem do código do erro.
    const paragraph = notice('error', 'not_found')
    expect(paragraph.attributes('role')).toBe('alert')
    expect(lines(paragraph)).toEqual([
      'Não foi possível abrir este arquivo.',
      errorMessageFor('not_found'),
    ])
  })

  test('erro ao ler a pasta: alerta com o texto da pasta e o motivo', () => {
    const wrapper = mount(FileNotice, { props: { kind: 'tree-error', code: 'connection_lost' } })
    expect(wrapper.find('p').attributes('role')).toBe('alert')
    expect(lines(wrapper.find('p'))).toEqual([
      'Não foi possível ler a pasta.',
      errorMessageFor('connection_lost'),
    ])
  })

  test('"Tentar de novo" só aparece quando pedido, e o clique avisa', async () => {
    const wrapper = mount(FileNotice, { props: { kind: 'error', code: 'unknown' } })
    expect(wrapper.find('button').exists()).toBe(false)
    await wrapper.setProps({ retry: true })
    await wrapper.find('button').trigger('click')
    expect(wrapper.find('button').text()).toBe('Tentar de novo')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  test('cada código de erro mostra a sua mensagem', () => {
    // Pegaria: todo erro com o mesmo texto genérico.
    const codes: ErrorCode[] = ['not_found', 'path_outside_root', 'connection_lost', 'git_failed']
    const texts = codes.map((code) => lines(notice('error', code))[1])
    expect(texts).toEqual(codes.map((code) => errorMessageFor(code)))
    expect(new Set(texts).size).toBe(codes.length)
  })

  test('erro sem código cai na mensagem genérica, sem escrever "undefined"', () => {
    // Pegaria: aviso vazio ou com "undefined" quando o código não chegou.
    const paragraph = notice('error')
    expect(lines(paragraph)[1]).toBe(errorMessageFor('unknown'))
    expect(paragraph.text()).not.toContain('undefined')
  })

  test.each<[Kind, ErrorCode]>([
    ['too-large', 'file_too_large'],
    ['binary', 'binary_file'],
  ])('"%s" mostra exatamente a mensagem de errorMessageFor(%s)', (kind, code) => {
    // Pegaria: o aviso e a mensagem do erro divergirem de novo (dois textos para a mesma situação).
    expect(notice(kind).text()).toBe(errorMessageFor(code))
    // E o código que vier junto não troca o texto do tipo.
    expect(notice(kind, 'not_found').text()).toBe(errorMessageFor(code))
  })

  test('o código é ignorado quando o tipo não é erro', () => {
    // Pegaria: aviso de "grande demais" trocado pela mensagem do erro só porque veio um código junto.
    expect(notice('too-large', 'file_too_large').text()).toBe(TOO_LARGE)
    expect(notice('none', 'not_found').attributes('role')).toBe('status')
  })
})
