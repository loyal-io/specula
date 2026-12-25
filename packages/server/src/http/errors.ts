import type { ErrorCode } from '@specula/shared'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Status HTTP de cada código de erro. O corpo leva só o código (`toErrorBody`). */
export const STATUS_BY_CODE = {
  invalid_request: 400,
  request_too_large: 413,
  host_not_allowed: 403,
  path_outside_root: 403,
  not_found: 404,
  not_a_file: 422,
  not_a_directory: 422,
  file_too_large: 413,
  binary_file: 415,
  unsupported_image_type: 415,
  not_a_git_repository: 409,
  git_failed: 502,
  connection_lost: 503,
  watch_failed: 503,
  unknown: 500,
} as const satisfies Record<ErrorCode, ContentfulStatusCode>
