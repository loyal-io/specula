import { defineConfig } from 'vitest/config'

// Um projeto por pacote: `pnpm test` na raiz roda os três.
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
          // O Vitest esvazia o CSS importado; o `main.css` passa, para `theme.test.ts` ler as cores.
          css: { include: [/main\.css/] },
        },
      },
      { test: { name: 'scripts', root: 'scripts', environment: 'node' } },
    ],
  },
})
