import { describe, expect, test } from 'vitest'
import { checkCommit, isPackageManifest, type CommitInput } from './rules.ts'

const packageScopes = {
  client: 'packages/client',
  server: 'packages/server',
  shared: 'packages/shared',
}

function check(message: string, files: string[] = [], extra: Partial<CommitInput> = {}) {
  return checkCommit({ message, files, packageScopes, versionChanges: [], ...extra })
}

describe('formato', () => {
  test.each([
    'feat: adiciona a árvore',
    'fix(client): corrige o contraste do modo light',
    'feat(server)!: muda os argumentos do comando',
    'feat!: muda a porta padrão',
    'chore: atualiza o hook\n',
    'docs: explica o versionamento\n# comentário do git\n',
  ])('aceita %j', (message) => {
    expect(
      check(
        message,
        ['packages/client/src/a.ts'].filter(() => message.includes('client')),
      ),
    ).toEqual([])
  })

  test.each([
    ['', 'Formato'],
    ['adiciona a árvore', 'Formato'],
    ['feat:adiciona', 'Formato'],
    ['feat: ', 'Formato'],
    ['feat(): adiciona', 'Formato'],
    ['Feat: adiciona', 'Formato'],
    ['wip: testando', 'Tipo `wip` não existe'],
    ['feat: Adiciona a árvore', 'minúscula'],
    ['feat: adiciona a árvore.', 'ponto final'],
    [`feat: ${'a'.repeat(70)}`, 'máximo é 72'],
    ['feat: adiciona a árvore\n\ncorpo explicando', 'só a linha de assunto'],
    ['chore: lança\n\nRelease-As: 0.1', 'só a linha de assunto'],
    ['chore: lança\nRelease-As: 0.1.0', 'só a linha de assunto'],
    ['feat: lança\n\nRelease-As: 0.1.0', 'só vale em commit `chore`'],
  ])('recusa %j', (message, expected) => {
    expect(check(message).join(' ')).toContain(expected)
  })
})

describe('rodapé Release-As', () => {
  test('chore com o rodapé é aceito', () => {
    expect(check('chore: lança a versão 0.1.0\n\nRelease-As: 0.1.0')).toEqual([])
  })
})

describe('escopo', () => {
  test('escopo inexistente é recusado', () => {
    expect(check('fix(tela): corrige', ['packages/client/a.ts']).join(' ')).toContain(
      'Escopo `tela` não existe',
    )
  })

  test('escopo de pacote cobre a pasta dele, os docs e o catálogo', () => {
    expect(
      check('feat(client): usa o shiki', [
        'packages/client/src/a.ts',
        'docs/specs/001-reader.md',
        'pnpm-workspace.yaml',
        'pnpm-lock.yaml',
      ]),
    ).toEqual([])
  })

  test('escopo de pacote não cobre outro pacote', () => {
    const problems = check('fix(client): corrige', [
      'packages/client/src/a.ts',
      'packages/server/src/b.ts',
    ])
    expect(problems.join(' ')).toContain('não cobre estes arquivos: packages/server/src/b.ts')
  })

  test('nome de pasta parecido não engana (`client-x` não é `client`)', () => {
    expect(check('fix(client): corrige', ['packages/client-x/a.ts'])).toHaveLength(1)
  })

  test('sem escopo, qualquer arquivo vale', () => {
    expect(check('feat: junta tudo', ['packages/client/a.ts', 'packages/server/b.ts'])).toEqual([])
  })

  test.each([
    [
      'chore(deps): atualiza o vue',
      ['pnpm-workspace.yaml', 'pnpm-lock.yaml', 'packages/client/package.json'],
      true,
    ],
    ['chore(deps): atualiza o vue', ['packages/client/src/a.ts'], false],
    ['ci: roda os testes', ['.github/workflows/ci.yml'], true],
    ['chore(ci): roda os testes', ['.github/workflows/ci.yml'], true],
    ['chore(ci): roda os testes', ['package.json'], false],
    [
      'chore(release): versão 0.2.0',
      ['package.json', 'CHANGELOG.md', '.release-please-manifest.json'],
      true,
    ],
    ['chore(release): versão 0.2.0', ['packages/client/src/a.ts'], false],
  ])('%j em %j → aceito: %s', (message, files, accepted) => {
    expect(check(message, files).length === 0).toBe(accepted)
  })

  test('`release` só com `chore`', () => {
    expect(check('feat(release): versão 0.2.0', ['CHANGELOG.md']).join(' ')).toContain(
      'só vale com o tipo `chore`',
    )
  })
})

describe('versões', () => {
  test('a versão da raiz não muda fora do commit de release', () => {
    const problems = check('feat: sobe a versão', ['package.json'], {
      versionChanges: [{ file: 'package.json', before: '0.1.0', after: '0.2.0' }],
    })
    expect(problems.join(' ')).toContain('só muda no commit de release')
  })

  test('no commit de release, a versão da raiz pode mudar', () => {
    const problems = check('chore(release): versão 0.2.0', ['package.json'], {
      versionChanges: [{ file: 'package.json', before: '0.1.0', after: '0.2.0' }],
    })
    expect(problems).toEqual([])
  })

  test('mexer no package.json da raiz sem mudar a versão é livre', () => {
    const problems = check('build: adiciona o script de build', ['package.json'], {
      versionChanges: [{ file: 'package.json', before: '0.1.0', after: '0.1.0' }],
    })
    expect(problems).toEqual([])
  })

  test('pacote interno nunca sai do 0.0.0, nem na release', () => {
    const problems = check('chore(release): versão 0.2.0', ['package.json'], {
      versionChanges: [{ file: 'packages/client/package.json', before: '0.0.0', after: '0.2.0' }],
    })
    expect(problems.join(' ')).toContain('Pacote interno fica sempre em `0.0.0`')
  })

  test('pacote interno novo em 0.0.0 é aceito', () => {
    const problems = check('feat: cria o pacote desktop', ['apps/desktop/package.json'], {
      versionChanges: [{ file: 'apps/desktop/package.json', before: null, after: '0.0.0' }],
    })
    expect(problems).toEqual([])
  })
})

describe('isPackageManifest', () => {
  test.each([
    ['package.json', true],
    ['packages/client/package.json', true],
    ['apps/desktop/package.json', true],
    ['packages/client/src/package.json', false],
    ['node_modules/vue/package.json', false],
  ])('%s → %s', (file, expected) => {
    expect(isPackageManifest(file)).toBe(expected)
  })
})
