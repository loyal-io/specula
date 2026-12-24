import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { filesWithForeignUsers, isReleaseVersion, usersIn } from './installer-checks.ts'

describe('isReleaseVersion', () => {
  test('aceita só a versão da release, sem dev', () => {
    expect(isReleaseVersion('v0.1.0', 'Specula 0.1.0\n')).toBe(true)
    expect(isReleaseVersion('v0.1.0-rc.1', 'Specula 0.1.0-rc.1')).toBe(true)
    expect(isReleaseVersion('v0.1.0', 'Specula 0.1.0 · dev +5 · abc1234')).toBe(false)
    expect(isReleaseVersion('v0.1.0', 'Specula 0.0.9')).toBe(false)
  })
})

describe('usersIn', () => {
  test('acha o usuário em ASCII, com barra normal ou invertida', () => {
    expect(usersIn(Buffer.from('x C:\\Users\\Maria\\.cargo\\registry y'))).toEqual(['maria'])
    expect(usersIn(Buffer.from('c:/Users/Joao/proj'))).toEqual(['joao'])
  })

  test('acha o usuário em UTF-16', () => {
    expect(usersIn(Buffer.from('C:\\Users\\Ana\\x', 'utf16le'))).toEqual(['ana'])
  })

  test('sem caminho de usuário, nada', () => {
    expect(usersIn(Buffer.from('D:\\a\\specula\\src e C:\\Windows'))).toEqual([])
  })
})

describe('filesWithForeignUsers', () => {
  let base = ''
  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'specula-checks-'))
    await writeFile(path.join(base, 'ok.bin'), 'C:\\Users\\runneradmin\\.cargo')
    await writeFile(path.join(base, 'ruim.bin'), 'C:\\Users\\Pessoa\\.cargo')
  })
  afterAll(() => rm(base, { recursive: true, force: true }))

  test('só acusa quem cita outro usuário que não o permitido', () => {
    expect(filesWithForeignUsers([base], 'runneradmin')).toEqual([path.join(base, 'ruim.bin')])
  })
})
