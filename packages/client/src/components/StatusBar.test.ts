// @vitest-environment jsdom
import type { VersionInfo } from '@specula/shared'
import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import StatusBar from './StatusBar.vue'

// Spec 001, "Tela", item 4: rodapé com a pasta à esquerda e a versão curta à direita; a versão por
// extenso aparece na dica. "Ao vivo" só entra no passo 7.

const VERSION: VersionInfo = {
  label: 'Specula 0.1.0 · dev +5 · abc1234',
  details: 'Specula 0.1.0\ndev +5\nabc1234',
  semver: '0.1.0-dev.5+abc1234',
}

function view(folderPath: string | null, version: VersionInfo | null) {
  return mount(StatusBar, { props: { folderPath, version } })
}

describe('StatusBar', () => {
  test('mostra o caminho da pasta e a versão curta', () => {
    // Pegaria: rodapé sem a pasta ou sem a versão.
    const text = view('/projetos/exemplo', VERSION).text()
    expect(text).toContain('/projetos/exemplo')
    expect(text).toContain(VERSION.label)
  })

  test('a versão por extenso fica na dica (title) da versão curta', () => {
    // Pegaria: dica com o texto curto de novo (a spec manda o texto por extenso).
    const label = view('/p', VERSION).find('[title]')
    expect(label.text()).toBe(VERSION.label)
    expect(label.attributes('title')).toBe(VERSION.details)
  })

  test('sem versão (ainda não chegou ou falhou), o rodapé fica sem ela, sem aviso', () => {
    // Pegaria: rodapé mostrando "null"/erro quando a versão falha (a spec manda ficar sem aviso).
    const wrapper = view('/projetos/exemplo', null)
    expect(wrapper.find('[title]').exists()).toBe(false)
    expect(wrapper.text()).toBe('/projetos/exemplo')
  })

  test('sem pasta (árvore não chegou), não escreve "null"', () => {
    // Pegaria: a palavra "null" no rodapé enquanto a árvore carrega.
    const text = view(null, VERSION).text()
    expect(text).not.toContain('null')
    expect(text).toBe(VERSION.label)
  })

  test('sem pasta e sem versão, o rodapé fica vazio', () => {
    // Pegaria: texto solto no rodapé antes de qualquer dado.
    expect(view(null, null).text()).toBe('')
  })

  test('não mostra "Ao vivo" (entra só no passo 7)', () => {
    // Pegaria: situação "Ao vivo" aparecendo antes de existir o canal de eventos.
    expect(view('/p', VERSION).text()).not.toContain('Ao vivo')
  })

  test('texto com marcação HTML na pasta aparece como texto', () => {
    // Pegaria: caminho de pasta malicioso virando HTML no rodapé.
    const wrapper = view('<img src=x onerror=alert(1)>', null)
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toBe('<img src=x onerror=alert(1)>')
  })
})
