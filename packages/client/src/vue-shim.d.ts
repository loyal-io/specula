// Só para o ESLint: o TypeScript puro não lê `.vue`. O `vue-tsc` (type-check) resolve o arquivo
// de verdade e ignora esta declaração.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent
  export default component
}
