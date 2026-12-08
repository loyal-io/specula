import {
  AppError,
  imageMimeType,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  type FileContent,
} from '@specula/shared'

/** Mesma regra do git: um byte nulo no começo do arquivo = binário. */
const BINARY_SNIFF_BYTES = 8000

export function looksBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0)
}

export function assertSizeAllowed(size: number): void {
  if (size > MAX_FILE_BYTES) throw new AppError('file_too_large')
}

/** Tipo da imagem pela extensão (lista fixa, sem SVG). Falha com `unsupported_image_type`. */
export function assertImageType(filePath: string): string {
  const mimeType = imageMimeType(filePath)
  if (mimeType === null) throw new AppError('unsupported_image_type')
  return mimeType
}

export function assertImageSizeAllowed(size: number): void {
  if (size > MAX_IMAGE_BYTES) throw new AppError('file_too_large')
}

const decoder = new TextDecoder('utf-8')

/** Bytes do disco → conteúdo para a tela. Recusa grande demais e binário. */
export function toFileContent(filePath: string, bytes: Uint8Array): FileContent {
  assertSizeAllowed(bytes.byteLength)
  if (looksBinary(bytes)) throw new AppError('binary_file')
  return { path: filePath, text: decoder.decode(bytes), size: bytes.byteLength }
}
