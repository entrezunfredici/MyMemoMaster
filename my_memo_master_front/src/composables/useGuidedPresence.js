// Présence de l'étudiant dans un parcours de révision adaptative : ce qui permet de le mettre en pause quand il part.
//  - tant qu'un écran du parcours est ouvert ET visible, un signe de vie part toutes les 2 minutes (le serveur met en
//    pause un parcours sans signe de vie depuis 10 minutes, en comptant le temps jusqu'au dernier signe) ;
//  - quand la page se ferme, une pause est envoyée de façon « keepalive » (elle survit à la fermeture de l'onglet).
// La pause à la fermeture est au mieux (plantage, téléphone verrouillé : rien n'est envoyé) : le serveur reste le filet.
// Un rechargement de page compte aussi comme une fermeture : le parcours est alors repris depuis le bandeau ou l'accueil.
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { useAuthStore } from '@/stores/auth'
import { VITE_API_URL } from '@/config'
import { parseGuidedQuery } from '@/helpers/adaptiveRevisionRoutes'

export const HEARTBEAT_INTERVAL_MS = 2 * 60 * 1000
const TOOL_ROUTES = ['flashcardssession', 'mindmaps', 'exercise-detail']

export function useGuidedPresence() {
  const route = useRoute()
  const store = useGuidedRevisionStore()
  const authStore = useAuthStore()
  let timer = null

  // Un écran du parcours est-il affiché ? (accueil du parcours, ou outil ouvert avec ?run=&step=)
  const onGuidedScreen = computed(
    () => route?.name === 'guided-revision' || (TOOL_ROUTES.includes(route?.name) && parseGuidedQuery(route.query) !== null)
  )
  const shouldBeat = computed(() => onGuidedScreen.value && store.run?.status === 'active')

  const beat = () => {
    if (document.visibilityState === 'visible') store.heartbeat()
  }
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = null
  }
  const start = () => {
    if (timer) return
    beat()
    timer = setInterval(beat, HEARTBEAT_INTERVAL_MS)
  }
  watch(shouldBeat, (on) => (on ? start() : stop()), { immediate: true })

  const pauseOnLeave = () => {
    const run = store.run
    if (!run || run.status !== 'active' || !authStore.authenticated) return
    const token = authStore.token || authStore.user?.connectionToken
    if (!token || typeof fetch !== 'function') return
    try {
      fetch(`${String(VITE_API_URL).replace(/\/+$/, '')}/adaptive-revisions/${run.runId}/pause`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ expectedVersion: run.version }),
      }).catch(() => {})
    } catch {
      // volontairement silencieux : le serveur mettra le parcours en pause pour inactivité
    }
  }

  onMounted(() => window.addEventListener('pagehide', pauseOnLeave))
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', pauseOnLeave)
    stop()
  })
}
