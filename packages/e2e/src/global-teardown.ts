import { writeIndex } from './steps-log.ts'

/** No fim da execução, monta o `INDEX.md` da evidência (só existe no modo evidência). */
export default async function globalTeardown(): Promise<void> {
  await writeIndex()
}
