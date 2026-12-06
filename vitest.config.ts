import { defineConfig } from 'vitest/config'

// Um projeto por pacote: `pnpm test` na raiz roda os três.
// O `client` ganha o plugin do Vue e um DOM no passo 5, quando tiver componentes.
export default defineConfig({
  test: {
    // server e client ainda sem testes (passos 3 e 5).
    passWithNoTests: true,
    projects: [
      { test: { name: 'shared', root: 'packages/shared', environment: 'node' } },
      { test: { name: 'server', root: 'packages/server', environment: 'node' } },
      { test: { name: 'client', root: 'packages/client', environment: 'node' } },
    ],
  },
})
