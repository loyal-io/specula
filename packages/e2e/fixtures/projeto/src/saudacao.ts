export function saudacao(nome: string): string {
  const texto = `Olá, ${nome}!`
  return texto
}

export const padrao = saudacao('mundo')
