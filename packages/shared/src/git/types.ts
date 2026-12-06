// Diff de um arquivo contra o último commit, já interpretado pelo server.

export type DiffLine =
  | { kind: 'context'; text: string; oldNumber: number; newNumber: number }
  | { kind: 'added'; text: string; newNumber: number }
  | { kind: 'removed'; text: string; oldNumber: number }

/** Um trecho do diff (o `@@ -a,b +c,d @@` do git). */
export interface DiffHunk {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: DiffLine[]
}

export interface FileDiff {
  path: string
  /**
   * - `modified`: mudou desde o último commit;
   * - `added`: arquivo novo, ainda sem commit (tudo aparece como `added`);
   * - `unchanged`: igual ao último commit (`hunks` vazio).
   */
  status: 'modified' | 'added' | 'unchanged'
  hunks: DiffHunk[]
}
