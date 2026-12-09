import { randomUUID } from 'node:crypto'
import { cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { MAX_FILE_BYTES } from '@specula/shared'
import { FIXTURES_DIR, WORK_DIR } from './paths.ts'

export type FixtureFolder = 'projeto' | 'vazio'

export interface Workspace {
  /** A pasta que o Specula abre: cópia da fixture (a original nunca muda). */
  root: string
  /** Vira o `APPDATA` do server: o `state.json` do teste nunca toca o de ninguém. */
  appData: string
}

/**
 * Copia a fixture para uma pasta nova e gera o que não vale a pena guardar no git: o PNG e os
 * arquivos grandes. Cada teste ganha a sua cópia, então um teste nunca enxerga o estado de outro.
 */
export async function createWorkspace(folder: FixtureFolder): Promise<Workspace> {
  const base = path.join(WORK_DIR, randomUUID().slice(0, 8))
  const root = path.join(base, folder)
  await cp(path.join(FIXTURES_DIR, folder), root, { recursive: true })
  if (folder === 'projeto') await generateFiles(root)
  return { root, appData: path.join(base, 'appdata') }
}

async function generateFiles(root: string): Promise<void> {
  await mkdir(path.join(root, 'img'), { recursive: true })
  await mkdir(path.join(root, 'anexos'), { recursive: true })

  // Os limites vêm do contrato (`@specula/shared`): se mudarem, o teste acompanha.
  const tooLarge = repeatTo(MAX_FILE_BYTES + 1_000, 'linha de texto de exemplo, sem sentido\n')
  const nearLimit = repeatTo(MAX_FILE_BYTES - 100_000, 'Paragrafo de exemplo com texto neutro.\n\n')

  await Promise.all([
    writeFile(path.join(root, 'img', 'logo.png'), solidPng(96, 48, [37, 99, 235])),
    writeFile(path.join(root, 'anexos', 'grande.txt'), tooLarge),
    writeFile(path.join(root, 'anexos', 'enorme.md'), `# Documento grande\n\n${nearLimit}`),
    // Byte nulo no começo = binário (mesma regra do git).
    writeFile(path.join(root, 'anexos', 'binario.bin'), Buffer.from([0, 1, 2, 3, 255, 254, 0, 9])),
  ])
}

/** Repete a linha até passar de `bytes` (só ASCII: um caractere é um byte). */
function repeatTo(bytes: number, line: string): string {
  return line.repeat(Math.ceil(bytes / line.length))
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}

/** Um PNG de uma cor só (RGB 8 bits), feito à mão para não guardar binário no repositório. */
function solidPng(width: number, height: number, color: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8) // 8 bits, RGB, sem filtro nem entrelaçamento

  const row = Buffer.alloc(1 + width * 3) // o primeiro byte da linha é o filtro (0)
  for (let x = 0; x < width; x++) row.set(color, 1 + x * 3)
  const raw = Buffer.concat(Array.from({ length: height }, () => row))

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
