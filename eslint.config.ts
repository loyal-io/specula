import type { Rule } from 'eslint'
import skipFormatting from 'eslint-config-prettier/flat'
import betterTailwind from 'eslint-plugin-better-tailwindcss'
import pluginVue from 'eslint-plugin-vue'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

// Regras de dependência entre pacotes e camadas (docs/specs/001-reader.md, "Quem pode importar quem").
// Cada pasta recebe UMA lista completa de imports proibidos: no ESLint, a última config que casa
// com o arquivo substitui as opções da regra, não soma. Por isso as listas são montadas aqui.

interface ForbiddenImport {
  regex: string
  message: string
  /** `true` deixa passar `import type` (o tipo some na compilação). */
  allowTypeImports?: boolean
}

const CODE = '**/*.{ts,mts,vue}'

const parentFolder: ForbiddenImport = {
  regex: '^\\.\\./',
  message:
    'Sem `../`: use o apelido da camada (`#domain/...`) ou o nome do pacote (`@specula/...`).',
}
const clientPackage: ForbiddenImport = {
  regex: '^@specula/client($|/)',
  message: 'Ninguém importa o `client`: ele fica na ponta.',
}
const serverPackage: ForbiddenImport = {
  regex: '^@specula/server($|/)',
  message: '`shared` não conhece o `server`.',
}
const serverCodeFromClient: ForbiddenImport = {
  regex: '^@specula/server($|/)',
  message: 'Do `server`, o `client` só importa tipos: use `import type`.',
  allowTypeImports: true,
}
const uiPackage: ForbiddenImport = {
  regex: '^@specula/ui($|/)',
  message: 'Só o `client` usa o `ui`.',
}
const uiInternals: ForbiddenImport = {
  regex: '^@specula/ui/',
  message: 'Do `ui`, só a entrada pública: importe de `@specula/ui`.',
}
const speculaPackages: ForbiddenImport = {
  regex: '^@specula/',
  message: 'O `ui` não conhece o produto: texto e tipo do Specula chegam por prop ou slot.',
}
const nodeBuiltins: ForbiddenImport = {
  regex: '^node:',
  message: 'Este código roda no navegador: sem módulos do Node.',
}
const nodeIo: ForbiddenImport = {
  regex: '^node:(?!path$)',
  message: '`domain/` é puro: sem I/O (só `node:path`, que é cálculo).',
}
const vueAndUi: ForbiddenImport = {
  regex: '^(vue|shiki|@vue/.*|reka-ui|tailwind-variants|tailwind-merge|@lucide/vue)($|/)',
  message: 'Aqui não tem tela: sem Vue, Shiki, Reka UI, Tailwind nem ícones.',
}
const honoServer: ForbiddenImport = {
  regex: '^(hono(?!/client$)|@hono/)',
  message: 'No `client`, do Hono só o `hono/client`.',
}
const honoAll: ForbiddenImport = {
  regex: '^(hono|@hono/)($|/)',
  message: 'O Hono fica só na camada `http`.',
}

const rawErrorThrow = {
  selector: "ThrowStatement > NewExpression[callee.name=/Error$/][callee.name!='AppError']",
  message: 'Erro é `AppError` com código (`@specula/shared`).',
}
const setIntervalCall = {
  selector: "CallExpression[callee.name='setInterval']",
  message: 'Sem `setInterval`: parado, nada roda. Use `setTimeout` de uso único e cancele.',
}
const setIntervalMember = {
  selector: "CallExpression[callee.property.name='setInterval']",
  message: 'Sem `setInterval`: parado, nada roda. Use `setTimeout` de uso único e cancele.',
}

// `bg-red-500`, `dark:text-white`, `border-black/20`…: a paleta de fábrica do Tailwind.
const TAILWIND_PALETTE =
  '-(?:(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe)-\\d{2,3}|black|white)(?:/|!|$)'
const PALETTE_MESSAGE = 'Cor só por variável do tema (`bg-surface`, `text-muted`…).'

function layers(names: string[], message: string): ForbiddenImport {
  return { regex: `^#(${names.join('|')})/`, message }
}

function forbid(name: string, files: string[], patterns: ForbiddenImport[]) {
  return {
    name: `specula/imports/${name}`,
    files,
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: patterns.map(({ regex, message, allowTypeImports }) => ({
            regex,
            message,
            ...(allowTypeImports === true ? { allowTypeImports } : {}),
          })),
        },
      ],
    },
  }
}

const shared = 'packages/shared/src'
const server = 'packages/server/src'
const client = 'packages/client/src'
const ui = 'packages/ui/src'

const sharedBase = [
  parentFolder,
  clientPackage,
  serverPackage,
  uiPackage,
  nodeBuiltins,
  vueAndUi,
  honoAll,
]
const serverBase = [parentFolder, clientPackage, uiPackage, vueAndUi]
const clientBase = [parentFolder, serverCodeFromClient, uiInternals, nodeBuiltins, honoServer]

// Prefixo "S" nos componentes do `ui` (spec 008): o ESLint não traz regra para nome de arquivo.
// Na base, confere o arquivo; na entrada, que o componente sai com o nome do próprio arquivo.
const UI_COMPONENT_FILE = /^S[A-Z][A-Za-z0-9]*\.vue$/

function fileName(source: string): string {
  return source.split(/[\\/]/).at(-1) ?? source
}

const uiPrefix: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      file: 'Componente do `ui` começa com "S" (`SButton.vue`).',
      name: 'Exporte o componente com o nome do arquivo: `{{expected}}`.',
    },
  },
  create(context) {
    const current = fileName(context.filename)
    if (current.endsWith('.vue')) {
      return {
        Program(node) {
          if (!UI_COMPONENT_FILE.test(current)) context.report({ node, messageId: 'file' })
        },
      }
    }

    /** Nome local de cada componente importado, para conferir o `export { … }` que vem depois. */
    const imported = new Map<string, string>()
    return {
      ImportDeclaration(node) {
        const source = String(node.source.value)
        if (!source.endsWith('.vue')) return
        const expected = fileName(source).slice(0, -'.vue'.length)
        for (const { local } of node.specifiers) {
          imported.set(local.name, expected)
          if (local.name !== expected) {
            context.report({ node, messageId: 'name', data: { expected } })
          }
        }
      },
      ExportNamedDeclaration(node) {
        const source = node.source ? String(node.source.value) : null
        for (const specifier of node.specifiers) {
          const { local, exported } = specifier
          if (local.type !== 'Identifier' || exported.type !== 'Identifier') continue
          const expected = source?.endsWith('.vue')
            ? fileName(source).slice(0, -'.vue'.length)
            : imported.get(local.name)
          if (expected !== undefined && exported.name !== expected) {
            context.report({ node: specifier, messageId: 'name', data: { expected } })
          }
        }
      },
    }
  },
}

export default defineConfig(
  {
    name: 'specula/ignores',
    // `packages/e2e/fixtures`: pasta de exemplo que os testes E2E abrem; é conteúdo, não código.
    // `.e2e-output`: o que a última execução gerou (cópias da fixture, evidência).
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/coverage/',
      'packages/e2e/fixtures/',
      'packages/e2e/.e2e-output/',
      // Rust; a página local da casca (`ui/`) é JS puro, fora do TypeScript do projeto.
      'apps/desktop/src-tauri/',
    ],
  },

  ...tseslint.configs.strictTypeChecked,
  ...pluginVue.configs['flat/recommended'],
  {
    name: 'specula/parser',
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
      },
    },
  },
  {
    // Configs da raiz e hooks do Claude não pertencem a nenhum pacote (nem a um `tsconfig`).
    name: 'specula/config-files',
    files: [
      '*.{js,mjs,ts}',
      '.claude/**/*.mjs',
      'packages/*/bin/*.mjs',
      'apps/desktop/scripts/*.mjs',
      'scripts/*.mjs',
    ],
    ...tseslint.configs.disableTypeChecked,
  },

  forbid('shared', [`${shared}/${CODE}`], sharedBase),

  forbid('server', [`${server}/${CODE}`], serverBase),
  forbid(
    'server/domain',
    [`${server}/domain/${CODE}`],
    [
      ...serverBase,
      nodeIo,
      honoAll,
      layers(['data', 'http'], '`domain/` é a base: não importa outras camadas.'),
    ],
  ),
  forbid(
    'server/data',
    [`${server}/data/${CODE}`],
    [...serverBase, honoAll, layers(['http'], '`data/` só conhece `domain/`.')],
  ),

  forbid('client', [`${client}/${CODE}`], clientBase),
  forbid(
    'client/domain',
    [`${client}/domain/${CODE}`],
    [
      ...clientBase,
      vueAndUi,
      layers(
        ['data', 'composables', 'components'],
        '`domain/` é a base: não importa outras camadas.',
      ),
    ],
  ),
  forbid(
    'client/data',
    [`${client}/data/${CODE}`],
    [
      ...clientBase,
      vueAndUi,
      layers(['composables', 'components'], '`data/` só conhece `domain/`.'),
    ],
  ),
  forbid(
    'client/composables',
    [`${client}/composables/${CODE}`],
    [...clientBase, layers(['components'], 'Composable não conhece componentes.')],
  ),
  forbid(
    'client/components',
    [`${client}/components/${CODE}`],
    [...clientBase, layers(['data'], 'Componente usa composables, nunca `data/` direto.')],
  ),

  // Bases de tela (spec 007): sem nada do Specula. `base/` é a única camada com código, e a entrada
  // (`index.ts`) não tem apelido, então uma base não consegue importá-la.
  forbid('ui', [`${ui}/${CODE}`], [parentFolder, speculaPackages, nodeBuiltins, honoAll]),

  {
    name: 'specula/ui-prefix',
    files: [`${ui}/base/**/*.vue`, `${ui}/index.ts`],
    plugins: { specula: { rules: { 'ui-prefix': uiPrefix } } },
    rules: { 'specula/ui-prefix': 'error' },
  },

  // E2E: caixa-preta. Fala com o app só pelo navegador e pelo processo do server, então só
  // conhece o contrato (`@specula/shared`): nunca `server` nem `client`, nem `../`.
  forbid('e2e', ['packages/e2e/**/*.ts'], [parentFolder, clientPackage, serverPackage, uiPackage]),
  {
    // Classes do Tailwind: só as que existem e sem conflito (`p-2 p-4`). A ordem e as quebras de
    // linha ficam com o Prettier (`prettier-plugin-tailwindcss`), por isso só as de correção.
    name: 'specula/tailwind',
    files: [`${client}/${CODE}`, `${ui}/${CODE}`],
    plugins: { 'better-tailwindcss': betterTailwind },
    // O Tailwind está instalado só no `client`: o plugin procura a partir de lá.
    settings: { 'better-tailwindcss': { cwd: 'packages/client', entryPoint: 'src/main.css' } },
    rules: {
      ...betterTailwind.configs['correctness-error'].rules,
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-deprecated-classes': 'error',
      // Cor só vem de variável, com par light/dark. Cor solta (`#fff`, `rgb(`): `repo-rules.test.ts`.
      'better-tailwindcss/no-restricted-classes': [
        'error',
        { restrict: [{ pattern: TAILWIND_PALETTE, message: PALETTE_MESSAGE }] },
      ],
    },
  },
  {
    // `v-html` só aqui (spec 001, "Arquivos Markdown"): o HTML vem só do `renderMarkdown` (HTML do
    // documento vira texto, links e imagens filtrados, atributos escapados) e tem teste de XSS.
    name: 'specula/markdown-view',
    files: [`${client}/components/MarkdownView.vue`],
    rules: { 'vue/no-v-html': 'off' },
  },
  {
    // `eslint-disable` não tem efeito: exceção de verdade vai aqui, com o motivo.
    name: 'specula/no-inline-config',
    linterOptions: { noInlineConfig: true },
  },
  {
    // Sem `as` para calar o TypeScript (o `as const` continua livre), sem `!` para driblar o
    // `noUncheckedIndexedAccess`, e tipo sempre com `import type` (o `client` depende disso).
    name: 'specula/typescript',
    files: [CODE],
    rules: {
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Erro que sai do código é sempre `AppError` com código (`@specula/shared`): a tela depende disso.
    name: 'specula/app-error',
    files: [`packages/*/src/${CODE}`],
    rules: { 'no-restricted-syntax': ['error', rawErrorThrow] },
  },
  {
    // Ao vivo sem `setInterval` (spec 001, passo 7): parado, nada roda e nada trafega. Só
    // `setTimeout` de uso único, que se cancela. Repete o `throw` porque a regra substitui a
    // lista inteira da config anterior (a última que casa com o arquivo vale).
    name: 'specula/no-set-interval',
    files: [`${server}/${CODE}`, `${client}/${CODE}`],
    rules: {
      'no-restricted-syntax': ['error', rawErrorThrow, setIntervalCall, setIntervalMember],
    },
  },

  {
    // Exceção de verdade, com o motivo: o auxiliar de teste (subir o server, esperar a linha de
    // pronto) falha com `Error` e a mensagem inteira, que vai para o relatório do Playwright.
    // `AppError` com código é regra do código de produto (a tela mostra a mensagem pelo código).
    // Fica depois de `specula/app-error`: a última config que casa com o arquivo é a que vale.
    name: 'specula/e2e-errors',
    files: ['packages/e2e/**/*.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },

  skipFormatting,
)
