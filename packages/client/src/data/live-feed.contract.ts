import { AppError, type ChangeBatch } from '@specula/shared'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { LiveFeed, LiveNotice, LiveStatus } from './live-feed.ts'
import type { LiveServerControls } from './memory-live-feed.ts'

const BATCH: ChangeBatch = {
  changes: [
    { path: 'src/app.ts', kind: 'modified' },
    { path: 'src/novo.ts', kind: 'created' },
  ],
}

/** Todo `LiveFeed` precisa passar aqui. `create` monta o fluxo e o server de mentira do outro lado. */
export function runLiveFeedContract(
  name: string,
  create: () => { feed: LiveFeed; server: LiveServerControls },
): void {
  describe(`LiveFeed (${name})`, () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    function start() {
      const { feed, server } = create()
      const notices: LiveNotice[] = []
      const statuses: LiveStatus[] = []
      const cancel = feed.subscribe({
        onNotice: (notice) => notices.push(notice),
        onStatus: (status) => statuses.push(status),
      })
      return { server, notices, statuses, cancel, last: () => statuses.at(-1) }
    }

    test('abre uma conexão e fica `connecting` até o `ready`', () => {
      const { server, notices, last } = start()
      expect(server.openCount()).toBe(1)
      expect(last()).toEqual({ kind: 'connecting' })
      expect(notices).toEqual([])
    })

    test('`ready` marca `live` e chega como aviso', () => {
      const { server, notices, last } = start()
      server.ready()
      expect(last()).toEqual({ kind: 'live' })
      expect(notices).toEqual([{ name: 'ready' }])
    })

    test('repassa `changes` e `resync` já lidos', () => {
      const { server, notices } = start()
      server.ready()
      server.changes(BATCH)
      server.resync()
      expect(notices).toEqual([
        { name: 'ready' },
        { name: 'changes', batch: BATCH },
        { name: 'resync' },
      ])
    })

    test('aviso fora do formato vira `resync`', () => {
      const { server, notices } = start()
      server.ready()
      server.sendRaw('changes', 'não é json')
      server.sendRaw(
        'changes',
        JSON.stringify({ changes: [{ path: 'C:/fora.ts', kind: 'modified' }] }),
      )
      expect(notices.slice(1)).toEqual([{ name: 'resync' }, { name: 'resync' }])
    })

    test('conectado e parado: nenhum timer', () => {
      const { server } = start()
      server.ready()
      expect(vi.getTimerCount()).toBe(0)
    })

    test('queda: fecha, mostra `offline` e reabre depois de 1 s', () => {
      const { server, last } = start()
      server.ready()
      server.drop()
      expect(server.openCount()).toBe(0)
      expect(last()).toEqual({ kind: 'offline', attempt: 1, retryInMs: 1000 })
      expect(vi.getTimerCount()).toBe(1)

      vi.advanceTimersByTime(999)
      expect(server.openedCount()).toBe(1)
      vi.advanceTimersByTime(1)
      expect(server.openCount()).toBe(1)
      expect(server.openedCount()).toBe(2)
      expect(vi.getTimerCount()).toBe(0)
    })

    test('espera crescente: 1, 2, 4, 8 e depois sempre 10 s, sem desistir', () => {
      const { server, statuses } = start()
      for (let index = 0; index < 7; index += 1) {
        server.drop()
        vi.runOnlyPendingTimers()
      }
      const waits = statuses.flatMap((status) =>
        status.kind === 'offline' ? [status.retryInMs] : [],
      )
      expect(waits).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000, 10_000])
      expect(server.openCount()).toBe(1)
    })

    test('a espera volta a 1 s depois do `ready`', () => {
      const { server, last } = start()
      server.drop()
      vi.runOnlyPendingTimers()
      server.drop()
      vi.runOnlyPendingTimers()
      server.ready()
      server.drop()
      expect(last()).toEqual({ kind: 'offline', attempt: 1, retryInMs: 1000 })
    })

    test('reabrir não volta a `connecting`: fica no aviso até o `ready`', () => {
      const { server, statuses } = start()
      server.drop()
      vi.runOnlyPendingTimers()
      expect(statuses.filter((status) => status.kind === 'connecting')).toHaveLength(1)
    })

    test('`failure`: fecha, mostra `unavailable` com o código e tenta de novo', () => {
      const { server, notices, last } = start()
      server.ready()
      server.fail('watch_failed')
      expect(server.openCount()).toBe(0)
      const status = last()
      expect(status).toMatchObject({ kind: 'unavailable', attempt: 1, retryInMs: 1000 })
      expect(status?.kind === 'unavailable' && status.error).toBeInstanceOf(AppError)
      expect(status).toMatchObject({ error: { code: 'watch_failed' } })
      expect(notices).toEqual([{ name: 'ready' }])

      vi.runOnlyPendingTimers()
      expect(server.openCount()).toBe(1)
    })

    test('cancelar fecha a conexão e não deixa timer', () => {
      const { server, cancel } = start()
      server.ready()
      cancel()
      expect(server.openCount()).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    })

    test('cancelar durante a espera: nenhum timer e nenhuma conexão nova', () => {
      const { server, cancel, statuses } = start()
      server.drop()
      const before = statuses.length
      cancel()
      expect(vi.getTimerCount()).toBe(0)
      vi.advanceTimersByTime(60_000)
      expect(server.openedCount()).toBe(1)
      expect(statuses).toHaveLength(before)
    })

    test('depois de cancelar, nada mais chega', () => {
      const { server, cancel, notices, statuses } = start()
      cancel()
      cancel()
      server.ready()
      server.drop()
      expect(notices).toEqual([])
      expect(statuses).toEqual([{ kind: 'connecting' }])
    })
  })
}
