// A casca (Rust) mostra o estado pela própria URL desta página:
//   ?error=CODIGO&title=TITULO&message=TEXTO&retry=1|0
//                                 não abriu ou passou do teto de religações
//   ?reconnecting=N&max=M         server caiu e o app está religando
// Sempre texto puro: nada daqui vira HTML.
const waiting = document.getElementById('waiting')
const failure = document.getElementById('failure')

function show(section) {
  waiting.hidden = section !== waiting
  failure.hidden = section !== failure
}

function showError(code, title, message, canRetry) {
  const retry = document.getElementById('retry')
  document.getElementById('failure-title').textContent = title
  document.getElementById('failure-message').textContent = message
  document.body.dataset.error = code
  show(failure)
  retry.hidden = !canRetry
  document.getElementById(canRetry ? 'retry' : 'close').focus()
}

function showReconnecting(attempt, max) {
  document.getElementById('title').textContent = 'Reconectando…'
  document.getElementById('detail').textContent = `Tentativa ${attempt} de ${max}`
  show(waiting)
}

const params = new URLSearchParams(window.location.search)
if (params.has('error')) {
  showError(
    params.get('error') ?? '',
    params.get('title') ?? 'Não foi possível abrir',
    params.get('message') ?? '',
    params.get('retry') !== '0',
  )
} else if (params.has('reconnecting')) {
  showReconnecting(params.get('reconnecting') ?? '?', params.get('max') ?? '?')
}
