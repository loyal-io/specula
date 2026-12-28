// Textos de arquivo grande e binário: os de docs/ux/reader-screen.md (seção 3). Fonte única.
// Erros com código, iguais no server e no client. O server manda só o código; a tela mostra a
// mensagem pelo código (`getErrorMessage`). Código novo: chave e mensagem aqui + caso no teste.

const ERROR_MESSAGES = {
  invalid_request: 'A solicitação tem um formato inválido.',
  request_too_large: 'A solicitação excede o tamanho permitido.',
  host_not_allowed: 'Solicitação recusada: o Specula aceita apenas conexões deste computador.',
  path_outside_root: 'O caminho está fora da pasta selecionada.',
  not_found: 'O arquivo ou a pasta não existe mais.',
  not_a_file: 'O caminho corresponde a uma pasta, não a um arquivo.',
  not_a_directory: 'O caminho corresponde a um arquivo, não a uma pasta.',
  file_too_large: 'O arquivo excede o limite de 1 MB e não pode ser exibido.',
  binary_file: 'Arquivo binário. O Specula exibe apenas arquivos de texto.',
  unsupported_image_type: 'Tipo de imagem não suportado (só png, jpg, gif e webp).',
  not_a_git_repository: 'A pasta não é um repositório git: sem marcação de mudança nem diff.',
  git_failed: 'Não foi possível obter os dados do Git.',
  connection_lost: 'A conexão com o Specula foi interrompida.',
  watch_failed: 'O acompanhamento ao vivo da pasta está indisponível no momento.',
  unknown: 'Ocorreu um erro inesperado.',
} as const satisfies Record<string, string>

export type ErrorCode = keyof typeof ERROR_MESSAGES

/** Formato do corpo de erro que o server devolve. */
export interface ErrorBody {
  error: { code: ErrorCode }
}

export class AppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, options?: { cause?: unknown }) {
    super(ERROR_MESSAGES[code], options)
    this.name = 'AppError'
    this.code = code
  }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && Object.hasOwn(ERROR_MESSAGES, value)
}

export function errorMessageFor(code: ErrorCode): string {
  return ERROR_MESSAGES[code]
}

/** Mensagem para a tela: a do `AppError`, ou a genérica para qualquer outro erro. */
export function getErrorMessage(error: unknown): string {
  return error instanceof AppError ? error.message : ERROR_MESSAGES.unknown
}

export function toErrorBody(error: unknown): ErrorBody {
  return { error: { code: error instanceof AppError ? error.code : 'unknown' } }
}

/** Lê o corpo de erro do server; `null` se não estiver no formato combinado. */
export function parseErrorBody(value: unknown): AppError | null {
  if (typeof value !== 'object' || value === null || !('error' in value)) return null
  const inner = value.error
  if (typeof inner !== 'object' || inner === null || !('code' in inner)) return null
  return isErrorCode(inner.code) ? new AppError(inner.code) : null
}
