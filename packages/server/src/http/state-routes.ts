import { AppError } from '@specula/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { validator } from 'hono/validator'
import type { StateStore } from '#data/state-store.ts'
import { parseViewState } from '#domain/state.ts'

/** Folga larga para o estado de uma pasta (2000 caminhos curtos cabem). */
export const MAX_STATE_BYTES = 256 * 1024

/** Corpo do `PUT`: formato conferido inteiro, inclusive os caminhos (sem `../`). */
const viewBody = validator('json', (value) => {
  const view = parseViewState(value)
  if (!view) throw new AppError('invalid_request')
  return view
})

/** Grupo `/api/state`: o que o Specula lembra (o geral e desta pasta). Única rota que grava. */
export function stateRoutes(state: StateStore) {
  return new Hono()
    .get('/', async (c) => c.json(await state.read()))
    .put(
      '/',
      bodyLimit({
        maxSize: MAX_STATE_BYTES,
        onError: () => {
          throw new AppError('request_too_large')
        },
      }),
      viewBody,
      async (c) => {
        await state.write(c.req.valid('json'))
        return c.body(null, 204)
      },
    )
}
