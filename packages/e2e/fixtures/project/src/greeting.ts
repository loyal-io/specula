export function greeting(nome: string): string {
  const texto = `Olá, ${nome}!`
  return texto
}

export const padrao = greeting('mundo')
