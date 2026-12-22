// A casca (Rust) mostra o estado pela própria URL desta página:
//   ?error=CODIGO&message=TEXTO   server não abriu ou passou do teto de religações
//   ?reconnecting=N&max=M         server caiu e o app está religando
// Sempre texto puro: nada daqui vira HTML.
const waiting = document.getElementById('waiting')
const failure = document.getElementById('failure')

function show(section) {
  waiting.hidden = section !== waiting
  failure.hidden = section !== failure
}

function showError(code, message) {
  document.getElementById('failure-message').textContent = message
  document.body.dataset.error = code
  show(failure)
  document.getElementById('retry').focus()
}

function showReconnecting(attempt, max) {
  document.getElementById('title').textContent = 'Reconectando…'
  document.getElementById('detail').textContent = `Tentativa ${attempt} de ${max}`
  show(waiting)
}

const params = new URLSearchParams(window.location.search)
if (params.has('error')) {
  showError(params.get('error') ?? '', params.get('message') ?? '')
} else if (params.has('reconnecting')) {
  showReconnecting(params.get('reconnecting') ?? '?', params.get('max') ?? '?')
}
