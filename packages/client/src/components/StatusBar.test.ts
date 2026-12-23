// @vitest-environment jsdom
import type { VersionInfo } from '@specula/shared'
import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import type { LiveSituation } from '#composables/live-situation.ts'
import StatusBar from './StatusBar.vue'

// Spec 001, "Tela", item 4, e "Reconexão": rodapé com a situação do ao vivo e a pasta à esquerda e a
// versão curta à direita; a versão por extenso aparece na dica.

const VERSION: VersionInfo = {
  label: 'Specula 0.1.0 · dev +5 · abc1234',
  details: 'Specula 0.1.0\ndev +5\nabc1234',
  semver: '0.1.0-dev.5+abc1234',
}

function view(
  folderPath: string | null,
  version: VersionInfo | null,
  situation: LiveSituation | null = null,
) {
  return mount(StatusBar, { props: { situation, folderPath, version } })
}

const OFFLINE: LiveSituation = {
  kind: 'offline',
  symbol: '○',
  text: 'Sem conexão',
  detail: 'Tentativa 3 · próxima em 4 s',
}

describe('StatusBar', () => {
  test('mostra o caminho da pasta e a versão curta', () => {
    // Pegaria: rodapé sem a pasta ou sem a versão.
    const text = view('/projetos/exemplo', VERSION).text()
    expect(text).toContain('/projetos/exemplo')
    expect(text).toContain(VERSION.label)
  })

  test('o caminho inteiro da pasta fica na dica (pode aparecer cortado)', () => {
    expect(view('/projetos/exemplo', null).find('[title]').attributes('title')).toBe(
      '/projetos/exemplo',
    )
  })

  test('a versão por extenso fica na dica (title) da versão curta', () => {
    // Pegaria: dica com o texto curto de novo (a spec manda o texto por extenso).
    const label = view(null, VERSION).find('[title]')
    expect(label.text()).toBe(VERSION.label)
    expect(label.attributes('title')).toBe(VERSION.details)
  })

  test('sem versão (ainda não chegou ou falhou), o rodapé fica sem ela, sem aviso', () => {
    // Pegaria: rodapé mostrando "null"/erro quando a versão falha (a spec manda ficar sem aviso).
    const wrapper = view('/projetos/exemplo', null)
    // A única dica é a da pasta.
    expect(wrapper.findAll('[title]').map((tip) => tip.text())).toEqual(['/projetos/exemplo'])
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

  test('a situação vem antes da pasta, com símbolo e texto, numa região aria-live', () => {
    // Pegaria: estado só por cor, ou mudança de conexão que o leitor de tela não anuncia.
    const wrapper = view('/p', null, OFFLINE)
    const region = wrapper.get('[data-testid="live-situation"]')
    expect(region.attributes('aria-live')).toBe('polite')
    expect(region.text()).toBe('○ Sem conexão')
    expect(region.get('[aria-hidden="true"]').text()).toBe('○')
    expect(wrapper.text()).toMatch(/^○ Sem conexão\s*\/p$/)
  })

  test('o detalhe da situação fica na dica; sem detalhe, sem dica', () => {
    // Pegaria: tentativa e código escritos no rodapé, ou dica "undefined" fora do modo dev.
    expect(view('/p', null, OFFLINE).get('[data-kind]').attributes('title')).toBe(OFFLINE.detail)
    const quiet = view('/p', null, { ...OFFLINE, detail: null })
    expect(quiet.get('[data-kind]').attributes('title')).toBeUndefined()
  })

  test('sem situação (conectando), a região existe vazia', () => {
    // Pegaria: região aria-live criada só depois (o leitor de tela perde o 1º anúncio).
    const region = view('/p', VERSION).get('[data-testid="live-situation"]')
    expect(region.text()).toBe('')
  })

  test('texto com marcação HTML na pasta aparece como texto', () => {
    // Pegaria: caminho de pasta malicioso virando HTML no rodapé.
    const wrapper = view('<img src=x onerror=alert(1)>', null)
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toBe('<img src=x onerror=alert(1)>')
  })
})
