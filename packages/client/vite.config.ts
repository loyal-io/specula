import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// Config da tela. Em desenvolvimento, o server liga o Vite embutido com este arquivo
// (`packages/server/src/http/dev-ui.ts`); no passo 9, o `vite build` também usa.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // A saída do Specula no terminal é do server: o Vite não limpa a tela.
  clearScreen: false,
})
