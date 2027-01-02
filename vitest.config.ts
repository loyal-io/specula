import { defineConfig } from 'vitest/config'

// Um projeto por pacote: `pnpm test` na raiz roda todos.
// O `client` ganha o plugin do Vue e um DOM no passo 5, quando tiver componentes.
export default defineConfig({
  test: {
    // O client ainda não tem testes (passo 5).
    passWithNoTests: true,
    projects: [
      { test: { name: 'shared', root: 'packages/shared', environment: 'node' } },
      { test: { name: 'server', root: 'packages/server', environment: 'node' } },
      {
        // Reaproveita o config da tela (plugin do Vue), para os testes importarem arquivos `.vue`.
        extends: './packages/client/vite.config.ts',
        test: {
          name: 'client',
          root: 'packages/client',
          environment: 'node',
        },
      },
      {
        // Plugin do Vue, para os testes importarem as bases. Teste de componente pede o DOM no
        // próprio arquivo (`// @vitest-environment jsdom`), como no `client`.
        extends: './packages/ui/vite.config.ts',
        test: {
          name: 'ui',
          root: 'packages/ui',
          environment: 'node',
          // O Vitest esvazia o CSS importado; o `tokens.css` passa, para `theme.test.ts` ler as cores.
          css: { include: [/tokens\.css/] },
        },
      },
      { test: { name: 'scripts', root: 'scripts', environment: 'node' } },
    ],
  },
})
