import type { SpeculaSeed } from './memory-specula-api.ts'

/**
 * Pasta de exemplo para os testes da tela: `src/app.ts` (com acento, para conferir o tamanho em
 * bytes) e um `README.md`, com o estado no padrão.
 */
export const SAMPLE_FOLDER: SpeculaSeed = {
  tree: {
    folder: { name: 'exemplo', path: '/projetos/exemplo' },
    gitAvailable: true,
    root: {
      kind: 'directory',
      name: '',
      path: '',
      changed: true,
      children: [
        {
          kind: 'directory',
          name: 'src',
          path: 'src',
          changed: true,
          children: [{ kind: 'file', name: 'app.ts', path: 'src/app.ts', changed: true }],
        },
        { kind: 'file', name: 'README.md', path: 'README.md', changed: false },
      ],
    },
  },
  contents: { 'src/app.ts': "export const olá = 'mundo'\n", 'README.md': '# Exemplo\n' },
  version: {
    label: 'Specula 0.1.0 · dev +5 · abc1234',
    details: 'Specula 0.1.0\ndev +5\nabc1234',
    semver: '0.1.0-dev.5+abc1234',
  },
  state: {
    global: { theme: 'system', fontSize: 13, markdownMode: 'rendered' },
    folder: { expanded: [], lastFile: null },
  },
}
