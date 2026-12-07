import { THEME_CHOICES, type ThemeChoice } from '@specula/shared'
import { computed, getCurrentScope, onScopeDispose, ref, watchEffect } from 'vue'
import { effectiveTheme } from '#domain/view.ts'
import type { ViewStateStore } from './use-view-state.ts'

/** O pedaço do `matchMedia('(prefers-color-scheme: dark)')` que o tema usa. */
export interface SystemDarkQuery {
  readonly matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

export interface ThemeOptions {
  /** Onde escrever o `data-theme`. Padrão: o `<html>`. */
  root?: HTMLElement
  /** O tema do Windows. Padrão: o `matchMedia` do navegador. */
  systemDark?: SystemDarkQuery
}

/**
 * Tema da tela: segue a escolha guardada (`system` acompanha o Windows ao vivo) e escreve
 * `data-theme` no `<html>`, que troca as cores do `main.css`. Instantâneo: o Shiki já gera as
 * duas cores do código.
 */
export function useTheme(store: ViewStateStore, options: ThemeOptions = {}) {
  const root = options.root ?? document.documentElement
  const systemDark = options.systemDark ?? window.matchMedia('(prefers-color-scheme: dark)')

  const systemPrefersDark = ref(systemDark.matches)
  const onSystemChange = (): void => {
    systemPrefersDark.value = systemDark.matches
  }
  systemDark.addEventListener('change', onSystemChange)
  if (getCurrentScope()) {
    onScopeDispose(() => {
      systemDark.removeEventListener('change', onSystemChange)
    })
  }

  const choice = computed(() => store.view.value.global.theme)
  const theme = computed(() => effectiveTheme(choice.value, systemPrefersDark.value))

  watchEffect(() => {
    root.dataset['theme'] = theme.value
  })

  /** O botão de tema: sistema → claro → escuro → sistema. */
  function cycle(): Promise<void> {
    const next = THEME_CHOICES[(THEME_CHOICES.indexOf(choice.value) + 1) % THEME_CHOICES.length]
    return setChoice(next ?? 'system')
  }

  function setChoice(next: ThemeChoice): Promise<void> {
    return store.update((view) => ({ ...view, global: { ...view.global, theme: next } }))
  }

  return { choice, theme, cycle, setChoice }
}
