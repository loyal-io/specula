// Contrato entre o server e o client. Os dois importam só daqui (`@specula/shared`).
export {
  AppError,
  errorMessageFor,
  getErrorMessage,
  isErrorCode,
  parseErrorBody,
  toErrorBody,
  type ErrorBody,
  type ErrorCode,
} from './errors/app-error.ts'
export {
  CHANGES_EVENT,
  type ChangeBatch,
  type ChangeKind,
  type FileChange,
} from './events/types.ts'
export {
  IGNORED_DIRECTORIES,
  MAX_FILE_BYTES,
  type DirectoryNode,
  type FileContent,
  type FileNode,
  type FileTree,
  type TreeNode,
} from './files/types.ts'
export type { DiffHunk, DiffLine, FileDiff } from './git/types.ts'
