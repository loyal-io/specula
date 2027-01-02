import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// Config das bases: hoje só os testes usam (o `client` compila o `ui` pelo próprio Vite).
export default defineConfig({
  plugins: [vue()],
})
