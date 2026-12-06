// Versão do Specula, como o server manda para a tela (`GET /api/app/version`).
// Formato descrito em docs/versioning.md ("Versão de desenvolvimento").

export interface VersionInfo {
  /** Linha curta, para o rodapé e o `specula --version`: `Specula 0.4.0 · dev +5 · abc1234*`. */
  label: string
  /** Por extenso, para quem passa o mouse no rodapé. Uma informação por linha. */
  details: string
  /** Forma SemVer, para máquina (logs, app da fase B): `0.4.0-dev.5+abc1234`. Nunca na tela. */
  semver: string
}
