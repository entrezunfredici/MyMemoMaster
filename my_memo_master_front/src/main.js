// Police auto-hébergée (remplace le CDN Google Fonts : pas d'appel externe — RGPD, offline PWA)
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/700.css'
// Titres : Inter avec l'axe de taille optique (opsz) : le navigateur passe seul
// sur la coupe Display aux grandes tailles (font-optical-sizing: auto).
import '@fontsource-variable/inter/opsz.css'
// Code (interpréteur, palette de carte mentale)
import '@fontsource/fira-code/400.css'

import './assets/base.css'
import './assets/main.css'
import './assets/modal-form.css'
import './assets/item-list.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Toast from 'vue-toastification'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'

import 'vue-toastification/dist/index.css'
import './tailwind.css'

import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { listenForOAuthReturn } from './helpers/nativeOAuth'

const app = createApp(App)

const pinia = createPinia()
pinia.use(piniaPluginPersistedstate)

app.use(pinia)
app.use(router)
app.use(Toast)

app.mount('#app')

// Contrôle de session en arrière-plan : ne bloque pas l'affichage
useAuthStore().checkSession()

// Application Android : retour de la connexion Google, GitHub ou Microsoft (App Link)
listenForOAuthReturn(router).catch((error) => console.error('Écoute des retours de connexion impossible', error))