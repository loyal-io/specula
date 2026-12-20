// Chamado pela casca quando o server não abre. Sempre como texto puro.
window.speculaShowError = function (code, message) {
  document.getElementById('title').textContent = 'Não foi possível abrir'
  document.getElementById('detail').textContent = message
  document.body.dataset.error = code
}
