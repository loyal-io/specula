import { AppError } from '@specula/shared'
import { afterEach, describe, expect, test } from 'vitest'
import { effectScope, ref, shallowRef, type EffectScope } from 'vue'
import type { LiveStatus } from '#data/live-feed.ts'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import type { FrameScheduler } from './frame-scheduler.ts'
import { useWatchedFolders } from './use-watched-folders.ts'

// Spec 005, "Tela": ao abrir ou fechar uma pasta, a tela atualiza `PUT /api/events/folders` (junta
// pedidos em sequência: no máximo um por quadro). O server esquece o conjunto quando a conexão cai,
// então a cada `ready` o conjunto é enviado de novo.

const LIVE: LiveStatus = { kind: 'live' }
const OFFLINE: LiveStatus = { kind: 'offline', attempt: 1, retryInMs: 1000 }
const UNAVAILABLE: LiveStatus = {
  kind: 'unavailable',
  attempt: 1,
  retryInMs: 1000,
  error: new AppError('watch_failed'),
}

/** Agendador falso: cada tarefa espera o teste rodar o "próximo quadro". */
function fakeFrames() {
  const queue: (() => void)[] = []
  const schedule: FrameScheduler = (task) => {
    queue.push(task)
    return () => {
      const index = queue.indexOf(task)
      if (index !== -1) queue.splice(index, 1)
    }
  }
  return {
    schedule,
    pending: () => queue.length,
    async run() {
      queue.shift()?.()
      await settle()
    },
    async runAll() {
      while (queue.length > 0) await this.run()
    },
  }
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 30; turn++) await Promise.resolve()
}

/** A API de mentira, anotando cada `watchFolders` e deixando o teste segurar ou derrubar o envio. */
function recordingApi() {
  const calls: string[][] = []
  const control: {
    /** Enquanto houver portão, o envio espera por ele. */
    gate: Promise<void> | null
    failWith: AppError | null
    inFlight: number
    maxInFlight: number
  } = { gate: null, failWith: null, inFlight: 0, maxInFlight: 0 }
  const base = createMemorySpeculaApi(SAMPLE_FOLDER)
  const api: SpeculaApi = {
    ...base,
    async watchFolders(paths) {
      calls.push([...paths])
      control.inFlight += 1
      control.maxInFlight = Math.max(control.maxInFlight, control.inFlight)
      try {
        if (control.gate !== null) await control.gate
        if (control.failWith !== null) throw control.failWith
      } finally {
        control.inFlight -= 1
      }
    },
  }
  return { api, calls, control }
}

/** Um portão que o teste abre quando quiser. */
function gate() {
  let open: () => void = () => undefined
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open }
}

const scopes: EffectScope[] = []

afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
})

async function setup(
  initial: { expanded?: string[]; openFile?: string | null; status?: LiveStatus } = {},
) {
  const expanded = ref<string[]>(initial.expanded ?? [])
  const openFile = ref<string | null>(initial.openFile ?? null)
  const status = shallowRef<LiveStatus>(initial.status ?? { kind: 'connecting' })
  const recorder = recordingApi()
  const frames = fakeFrames()
  const watching: string[][] = []
  const scope = effectScope()
  scopes.push(scope)
  const handle = scope.run(() =>
    useWatchedFolders(
      recorder.api,
      { expanded, openFile, status },
      {
        scheduleFrame: frames.schedule,
        onWatching: (folders) => {
          watching.push([...folders])
        },
      },
    ),
  )
  // Deixa o 1º envio (se já estiver ao vivo) terminar antes de o teste mexer em alguma coisa.
  await settle()
  return { expanded, openFile, status, frames, scope, handle, watching, ...recorder }
}

describe('useWatchedFolders: quando envia', () => {
  // Pegaria: pasta aberta nunca chegando ao server (sem ao vivo nela) ou enviada só no quadro
  // seguinte (a janela em que a mudança se perde fica maior).
  test('ao ficar ao vivo, envia na hora o conjunto, sem esperar o quadro', async () => {
    const { expanded, status, frames, calls } = await setup({ expanded: ['src'] })
    expanded.value = ['src', 'docs']
    status.value = LIVE
    await settle()
    expect(calls).toEqual([['src', 'docs']])
    expect(frames.pending()).toBe(0)
  })

  // Pegaria: a tela já ao vivo na criação (hot reload, volta de outra tela) sem mandar o conjunto.
  test('criada já ao vivo: envia ao criar', async () => {
    const { calls } = await setup({ expanded: ['src'], status: LIVE })
    expect(calls).toEqual([['src']])
  })

  // Pegaria: envio sem conexão (o server ignora o pedido, mas a tela acharia que ele valeu e não
  // reenviaria na reconexão).
  test.each([
    ['conectando', { kind: 'connecting' } as const],
    ['offline', OFFLINE],
    ['indisponível', UNAVAILABLE],
  ])('%s: não envia nada, nem no quadro seguinte', async (_name, status) => {
    const { expanded, frames, calls } = await setup({ status })
    expanded.value = ['src']
    await settle()
    await frames.runAll()
    expect(calls).toEqual([])
  })

  // Pegaria: pasta aberta depois de ao vivo sem avisar o server (o ao vivo dela nunca liga).
  test('abrir uma pasta ao vivo: envia no quadro seguinte, o conjunto completo', async () => {
    const { expanded, frames, calls } = await setup({ expanded: ['src'], status: LIVE })
    expanded.value = ['src', 'docs']
    await settle()
    expect(calls).toEqual([['src']])
    expect(frames.pending()).toBe(1)
    await frames.run()
    expect(calls).toEqual([['src'], ['src', 'docs']])
  })

  // Pegaria: pasta fechada continuando observada (custo sem a tela mostrar nada).
  test('fechar a última pasta aberta envia o conjunto vazio', async () => {
    const { expanded, frames, calls } = await setup({ expanded: ['src'], status: LIVE })
    expanded.value = []
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], []])
  })

  // Spec: "no máximo um por quadro". Pegaria: um pedido por clique (abrir/fechar rápido gera
  // dezenas de PUTs).
  test('várias mudanças no mesmo quadro viram um pedido só, com o último conjunto', async () => {
    const { expanded, frames, calls } = await setup({ status: LIVE })
    calls.length = 0
    expanded.value = ['a']
    await settle()
    expanded.value = ['a', 'b']
    await settle()
    expanded.value = ['a', 'b', 'c']
    await settle()
    expect(frames.pending()).toBe(1)
    await frames.runAll()
    expect(calls).toEqual([['a', 'b', 'c']])
  })

  // Pegaria: pedido repetido com o mesmo conjunto (abrir e fechar no mesmo quadro, ou abrir
  // arquivo na mesma pasta já aberta).
  test('conjunto igual ao que o server já tem: não envia', async () => {
    const { expanded, openFile, frames, calls } = await setup({ expanded: ['src'], status: LIVE })
    expanded.value = ['src', 'docs']
    await settle()
    expanded.value = ['src']
    await settle()
    await frames.runAll()
    openFile.value = 'src/app.ts'
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src']])
  })

  // Pegaria: o arquivo aberto numa pasta fechada ficando sem ao vivo (spec: "a pasta do arquivo
  // aberto", mesmo que a pessoa a feche).
  test('abrir um arquivo cuja pasta está fechada põe a pasta dele no conjunto', async () => {
    const { openFile, frames, calls } = await setup({ expanded: ['src'], status: LIVE })
    openFile.value = 'docs/guia.md'
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], ['docs', 'src']])
  })

  // Pegaria: timer ou quadro agendado com tudo parado (orçamento: parado, 0 timers).
  test('parado, nenhum quadro fica agendado', async () => {
    const { expanded, frames } = await setup({ status: LIVE })
    expect(frames.pending()).toBe(0)
    expanded.value = ['src']
    await settle()
    expect(frames.pending()).toBe(1)
    await frames.runAll()
    expect(frames.pending()).toBe(0)
  })
})

describe('useWatchedFolders: reconexão (o server começa vazio a cada conexão)', () => {
  // RISCO 1 (reconexão). Pegaria: conexão nova sem reenviar o conjunto (o server esqueceu: as
  // pastas abertas ficariam sem ao vivo até a pessoa abrir ou fechar outra).
  test('cair e voltar: reenvia o mesmo conjunto, na hora', async () => {
    const { status, frames, calls } = await setup({ expanded: ['src', 'docs'], status: LIVE })
    expect(calls).toEqual([['src', 'docs']])
    status.value = OFFLINE
    await settle()
    expect(calls).toHaveLength(1)
    status.value = LIVE
    await settle()
    expect(calls).toEqual([
      ['src', 'docs'],
      ['src', 'docs'],
    ])
    expect(frames.pending()).toBe(0)
  })

  // Pegaria: `failure` do watcher (unavailable → live) tratado como conexão que continua.
  test('indisponível e voltando: reenvia', async () => {
    const { status, calls } = await setup({ expanded: ['src'], status: LIVE })
    status.value = UNAVAILABLE
    await settle()
    status.value = LIVE
    await settle()
    expect(calls).toEqual([['src'], ['src']])
  })

  // Pegaria: quedas seguidas deixando um quadro agendado da conexão antiga disparar um envio a mais.
  test('mudança pendente no quadro e a conexão volta: um envio só, com o conjunto novo', async () => {
    const { expanded, status, frames, calls } = await setup({ expanded: ['src'], status: LIVE })
    status.value = OFFLINE
    await settle()
    expanded.value = ['src', 'docs']
    await settle()
    status.value = LIVE
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], ['src', 'docs']])
  })

  // Pegaria: a resposta de um envio da conexão antiga marcar o conjunto como entregue na nova
  // (a tela acharia que o server tem o conjunto e nunca o reenviaria).
  test('queda no meio de um envio: depois da resposta velha, a conexão nova recebe o conjunto', async () => {
    const hold = gate()
    const { status, control, calls } = await setup({ expanded: ['src'] })
    control.gate = hold.promise
    status.value = LIVE
    await settle()
    expect(calls).toEqual([['src']])
    status.value = OFFLINE
    await settle()
    status.value = LIVE
    await settle()
    // O envio velho ainda não respondeu: a tela espera a vez (um pedido por vez).
    expect(calls).toEqual([['src']])
    control.gate = null
    hold.open()
    await settle()
    expect(calls).toEqual([['src'], ['src']])
    expect(control.maxInFlight).toBe(1)
  })
})

describe('useWatchedFolders: avisa o que passou a ser observado (onWatching)', () => {
  // Pegaria: aviso antes da resposta (a releitura seria cedo demais) ou de pasta que já era observada
  // (releitura à toa de todas a cada clique).
  test('abrir uma pasta: avisa só dela, e só depois da resposta do server', async () => {
    const hold = gate()
    const { expanded, frames, control, watching } = await setup({
      expanded: ['src'],
      status: LIVE,
    })
    expect(watching).toEqual([['src']])
    control.gate = hold.promise
    expanded.value = ['src', 'docs']
    await settle()
    await frames.runAll()
    expect(watching).toHaveLength(1)
    hold.open()
    await settle()
    expect(watching).toEqual([['src'], ['docs']])
  })

  // Pegaria: a reconexão relendo antes de os watchers novos abrirem e nada mais relendo depois.
  test('reconexão: avisa de todas de novo; fechar pasta e falha no envio não avisam', async () => {
    const { expanded, status, frames, control, watching } = await setup({
      expanded: ['src', 'docs'],
      status: LIVE,
    })
    expanded.value = ['src']
    await settle()
    await frames.runAll()
    expect(watching).toEqual([['src', 'docs']])
    status.value = OFFLINE
    await settle()
    control.failWith = new AppError('connection_lost')
    status.value = LIVE
    await settle()
    expect(watching).toHaveLength(1)
    status.value = OFFLINE
    await settle()
    control.failWith = null
    status.value = LIVE
    await settle()
    expect(watching).toEqual([['src', 'docs'], ['src']])
  })
})

describe('useWatchedFolders: um pedido por vez, na ordem', () => {
  // Pegaria: dois PUTs em voo ao mesmo tempo (o que chega por último ao server pode ser o antigo,
  // e o conjunto final fica trocado).
  test('mudança durante o envio espera a resposta; só o último conjunto segue', async () => {
    const hold = gate()
    const { expanded, status, frames, control, calls } = await setup({ expanded: ['a'] })
    control.gate = hold.promise
    status.value = LIVE
    await settle()
    expect(calls).toEqual([['a']])

    expanded.value = ['a', 'b']
    await settle()
    await frames.runAll()
    expanded.value = ['a', 'b', 'c']
    await settle()
    await frames.runAll()
    // Nada sai enquanto o 1º envio não respondeu.
    expect(calls).toEqual([['a']])

    control.gate = null
    hold.open()
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['a'], ['a', 'b', 'c']])
    expect(control.maxInFlight).toBe(1)
  })
})

describe('useWatchedFolders: falha no envio', () => {
  // RISCO 3. Pegaria: a rejeição do PUT virando erro não tratado (a tela quebra ou a aba acusa
  // "Uncaught (in promise)") ou travando os envios seguintes (`sending` preso).
  test('falha não lança, não trava e o próximo envio sai na próxima mudança', async () => {
    const { expanded, frames, control, calls } = await setup({ expanded: ['src'], status: LIVE })
    control.failWith = new AppError('connection_lost')
    expanded.value = ['src', 'docs']
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], ['src', 'docs']])

    control.failWith = null
    expanded.value = ['src', 'docs', 'api']
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], ['src', 'docs'], ['src', 'docs', 'api']])
  })

  // Pegaria: depois de um envio que falhou o server pode ter processado o pedido (a resposta se
  // perdeu); voltar ao conjunto anterior não pode ser tratado como "já enviado".
  test('depois de falhar, voltar ao conjunto anterior também é enviado', async () => {
    const { expanded, frames, control, calls } = await setup({ expanded: ['src'], status: LIVE })
    control.failWith = new AppError('connection_lost')
    expanded.value = ['src', 'docs']
    await settle()
    await frames.runAll()
    control.failWith = null
    expanded.value = ['src']
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src'], ['src', 'docs'], ['src']])
  })

  // RISCO 3 (lado do que a pessoa vê). Documenta o que existe hoje: a falha do PUT não aparece em
  // lugar nenhum e nada tenta de novo sozinho; as pastas abertas ficam sem ao vivo, em silêncio,
  // até a pessoa abrir/fechar uma pasta ou a conexão cair e voltar. Achado 3 no relatório.
  test('falha permanente do PUT: nenhuma nova tentativa sozinha (limitação conhecida)', async () => {
    const { frames, control, calls, status } = await setup({ expanded: ['src'] })
    control.failWith = new AppError('path_outside_root')
    status.value = LIVE
    await settle()
    for (let turn = 0; turn < 5; turn++) await frames.runAll()
    expect(calls).toEqual([['src']])
  })
})

describe('useWatchedFolders: teto de pastas', () => {
  const MANY = Array.from({ length: 501 }, (_, index) => `p${String(index)}`)

  // RISCO 2. Documenta o teto de 500: a 501ª pasta aberta NÃO é enviada e, por isso, não tem ao
  // vivo; nada avisa a pessoa. Achado 4 no relatório (falta decisão de produto/UX).
  test('mais de 500 pastas abertas: só 500 vão ao server (a 501ª fica sem ao vivo)', async () => {
    const { calls } = await setup({ expanded: MANY, status: LIVE })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toHaveLength(500)
    expect(calls[0]).not.toContain('p500')
  })

  // Pegaria: pedido de 501 pastas chegando ao server (ele recusaria o pedido INTEIRO e nenhuma
  // pasta ficaria ao vivo).
  test('nunca envia mais do que o server aceita', async () => {
    const { expanded, frames, calls } = await setup({ status: LIVE })
    expanded.value = MANY
    await settle()
    await frames.runAll()
    for (const sent of calls) expect(sent.length).toBeLessThanOrEqual(500)
  })
})

describe('useWatchedFolders: encerrar', () => {
  // Pegaria: quadro agendado ou envio depois de a tela sair (vazamento, pedido para o server sem
  // janela).
  test('parar o escopo cancela o quadro pendente e nada mais é enviado', async () => {
    const { expanded, status, frames, scope, calls } = await setup({
      expanded: ['src'],
      status: LIVE,
    })
    expanded.value = ['src', 'docs']
    await settle()
    expect(frames.pending()).toBe(1)
    scope.stop()
    expect(frames.pending()).toBe(0)
    await frames.runAll()
    expanded.value = ['x']
    status.value = OFFLINE
    await settle()
    status.value = LIVE
    await settle()
    await frames.runAll()
    expect(calls).toEqual([['src']])
  })

  test('dispose() duas vezes não quebra', async () => {
    const { handle } = await setup({ status: LIVE })
    handle?.dispose()
    expect(() => handle?.dispose()).not.toThrow()
  })
})
