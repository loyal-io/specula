// @vitest-environment jsdom
import type { ThemeChoice } from '@specula/shared'
import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import ThemeButton from './ThemeButton.vue'

// Spec 001, "O que entra", item 7 + docs/ux/reader-screen.md seção 5: botão de tema.

function view(choice: ThemeChoice) {
  return mount(ThemeButton, { props: { choice } })
}

const LABELS: [ThemeChoice, string][] = [
  ['system', 'Tema: Sistema'],
  ['light', 'Tema: Claro'],
  ['dark', 'Tema: Escuro'],
]

const CHOICES: ThemeChoice[] = ['system', 'light', 'dark']

describe('ThemeButton', () => {
  test.each(LABELS)('escolha "%s" tem o rótulo "%s" (nome acessível e dica)', (choice, label) => {
    // Pegaria: botão só com ícone, sem nome para o leitor de tela ou sem dica para o mouse.
    const button = view(choice).find('button')
    expect(button.attributes('aria-label')).toBe(label)
    expect(button.attributes('title')).toBe(label)
  })

  test('cada escolha tem um ícone, escondido do leitor de tela', () => {
    // Pegaria: botão sem ícone, ou ícone lido duas vezes pelo leitor de tela.
    for (const choice of CHOICES) {
      const icon = view(choice).find('svg')
      expect(icon.exists()).toBe(true)
      expect(icon.attributes('aria-hidden')).toBe('true')
    }
  })

  test('clicar pede a troca, uma vez por clique', async () => {
    // Pegaria: clique sem evento, ou evento duplicado pulando uma escolha.
    const wrapper = view('system')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('cycle')).toHaveLength(1)
  })

  test('é um botão comum (não envia formulário)', () => {
    // Pegaria: botão dentro de formulário recarregando a página.
    expect(view('dark').find('button').attributes('type')).toBe('button')
  })
})
