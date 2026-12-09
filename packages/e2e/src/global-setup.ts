import { mkdir, rm } from 'node:fs/promises'
import { EVIDENCE_DIR, WORK_DIR } from './paths.ts'

/** Começa limpo: cópias de fixture e evidência de execuções anteriores saem. */
export default async function globalSetup(): Promise<void> {
  await Promise.all(
    [WORK_DIR, EVIDENCE_DIR].map((directory) => rm(directory, { recursive: true, force: true })),
  )
  await mkdir(EVIDENCE_DIR, { recursive: true })
}
