import { describe, expect, test } from 'vitest'
import { describeVersion, isReleaseVersion, releaseTag } from './version.ts'

const COMMIT = 'abc1234def5678abc1234def5678abc1234def56'

describe('describeVersion', () => {
  test('release', () => {
    expect(describeVersion({ version: '0.4.0', origin: { kind: 'release' } })).toEqual({
      label: 'Specula 0.4.0',
      details: 'Release 0.4.0',
      semver: '0.4.0',
    })
  })

  test('código, depois de uma release, sem alterações', () => {
    const info = describeVersion({
      version: '0.4.0',
      origin: { kind: 'source', since: 'release', commitsSince: 5, commit: COMMIT, dirty: false },
    })
    expect(info.label).toBe('Specula 0.4.0 · dev +5 · abc1234')
    expect(info.semver).toBe('0.4.0-dev.5+abc1234')
    expect(info.details.split('\n')).toEqual([
      '5 commits depois da 0.4.0',
      `Commit ${COMMIT}`,
      'Sem alterações fora de commit',
    ])
  })

  test('código com alterações sem commit ganha `*`', () => {
    const info = describeVersion({
      version: '0.4.0',
      origin: { kind: 'source', since: 'release', commitsSince: 5, commit: COMMIT, dirty: true },
    })
    expect(info.label).toBe('Specula 0.4.0 · dev +5 · abc1234*')
    expect(info.semver).toBe('0.4.0-dev.5+abc1234')
    expect(info.details).toContain('Com alterações sem commit')
  })

  test('antes da primeira release, conta desde o começo', () => {
    const info = describeVersion({
      version: '0.0.0',
      origin: { kind: 'source', since: 'start', commitsSince: 15, commit: COMMIT, dirty: false },
    })
    expect(info.label).toBe('Specula 0.0.0 · dev +15 · abc1234')
    expect(info.details).toContain('15 commits desde o começo do repositório (ainda sem release)')
  })

  test('singular com 1 commit; 0 commits é a própria release', () => {
    const origin = { kind: 'source', since: 'release', commit: COMMIT, dirty: false } as const
    const one = describeVersion({ version: '0.4.0', origin: { ...origin, commitsSince: 1 } })
    expect(one.details).toContain('1 commit depois da 0.4.0')
    const zero = describeVersion({ version: '0.4.0', origin: { ...origin, commitsSince: 0 } })
    expect(zero.label).toBe('Specula 0.4.0 · dev +0 · abc1234')
  })

  test('código fora de um repositório git', () => {
    const info = describeVersion({ version: '0.4.0', origin: { kind: 'source-without-git' } })
    expect(info.label).toBe('Specula 0.4.0 · dev')
    expect(info.semver).toBe('0.4.0-dev')
  })
})

describe('isReleaseVersion', () => {
  test.each(['0.0.0', '0.4.0', '1.12.3', '0.4.0-rc.1'])('%s vale', (text) => {
    expect(isReleaseVersion(text)).toBe(true)
  })

  test.each(['', 'v0.4.0', '0.4', '0.4.0 ', '0.4.0;rm', '0.4.0-'])('%j não vale', (text) => {
    expect(isReleaseVersion(text)).toBe(false)
  })
})

test('releaseTag', () => {
  expect(releaseTag('0.4.0-rc.1')).toBe('v0.4.0-rc.1')
})
