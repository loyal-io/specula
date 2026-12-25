// Contrato entre o server e o client. Os dois importam só daqui (`@specula/shared`).
export type { VersionInfo } from './app/types.ts'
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
export { parseLiveEvent } from './events/live-event.ts'
export {
  CHANGES_EVENT,
  FAILURE_EVENT,
  READY_EVENT,
  RESYNC_EVENT,
  type ChangeBatch,
  type ChangeKind,
  type FileChange,
  type LiveEvent,
  type LiveEventName,
} from './events/types.ts'
export { MAX_IMAGE_BYTES, imageMimeType } from './files/images.ts'
export {
  IGNORED_DIRECTORIES,
  MAX_CHILDREN,
  MAX_FILE_BYTES,
  type ChildNode,
  type DirectoryChildren,
  type DirectoryNode,
  type FileContent,
  type FileNode,
  type FileTree,
  type FolderInfo,
  type TreeNode,
  type UnreadDirectoryNode,
} from './files/types.ts'
export type { DiffHunk, DiffLine, FileDiff } from './git/types.ts'
export {
  FONT_SIZE,
  MARKDOWN_MODES,
  THEME_CHOICES,
  type FolderState,
  type GlobalState,
  type MarkdownMode,
  type ThemeChoice,
  type ViewState,
} from './state/types.ts'
