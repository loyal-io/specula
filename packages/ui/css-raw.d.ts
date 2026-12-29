// O Vitest entrega o texto de um `.css` importado com `?raw`; o `ui` não depende do Vite, então o
// tipo fica declarado aqui (usado só em teste).
declare module '*.css?raw' {
  const css: string
  export default css
}
