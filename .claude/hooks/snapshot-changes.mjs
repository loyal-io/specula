// Hook UserPromptSubmit: guarda a impressão digital dos arquivos alterados no começo da resposta.
// O hook Stop compara com ela para saber o que o Claude mudou (e não o que já estava mudado).
import { fingerprint, readHookInput, saveSnapshot } from './shared.mjs'

const input = readHookInput()
saveSnapshot(input.session_id, fingerprint())
