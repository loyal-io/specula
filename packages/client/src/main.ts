// Ponto de entrada da tela.
import { createApp } from 'vue'
import App from '#components/App.vue'
import { createHttpLiveFeed } from '#data/http-live-feed.ts'
import { createHttpSpeculaApi } from '#data/http-specula-api.ts'
import './main.css'

// Tela e API na mesma porta: o server é o endereço da própria página.
const api = createHttpSpeculaApi({ baseUrl: window.location.origin })
const feed = createHttpLiveFeed({ baseUrl: window.location.origin })

createApp(App, { api, feed }).mount('#app')
